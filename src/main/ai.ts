// SPDX-License-Identifier: GPL-3.0-or-later
import { app, safeStorage } from 'electron'
import { join, extname } from 'path'
import { readFile, writeFile, mkdir, stat } from 'fs/promises'
import { whisperToLrc, normalizeLrcOutput, type WhisperWord } from './lrc'
import { alignToWhisper, lrcWordLines } from './align'

export type Provider = 'gemini' | 'groq'
const keysFile = (): string => join(app.getPath('userData'), 'keys.json')

async function readKeys(): Promise<Record<string, string>> {
  try { return JSON.parse(await readFile(keysFile(), 'utf8')) } catch { return {} }
}

/** Keys are encrypted with Windows DPAPI (safeStorage) and never leave the main process. */
export async function setKey(p: Provider, key: string | null): Promise<void> {
  if (key && !safeStorage.isEncryptionAvailable()) throw new Error('Secure storage is not available on this system')
  const keys = await readKeys()
  if (key) keys[p] = safeStorage.encryptString(key.trim()).toString('base64'); else delete keys[p]
  await mkdir(app.getPath('userData'), { recursive: true })
  await writeFile(keysFile(), JSON.stringify(keys))
}
async function getKey(p: Provider): Promise<string | null> {
  const v = (await readKeys())[p]
  try { return v ? safeStorage.decryptString(Buffer.from(v, 'base64')) : null } catch { return null }
}
export async function keyStatus(): Promise<Record<Provider, boolean>> {
  const k = await readKeys()
  return { gemini: !!k.gemini, groq: !!k.groq }
}

const MIME: Record<string, string> = { '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.flac': 'audio/flac', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.wav': 'audio/wav' }

async function groqRaw(file: string): Promise<{ segments: any[]; words: any[] }> {
  const key = await getKey('groq')
  if (!key) throw new Error('NO_KEY')
  if ((await stat(file)).size > 24 * 1024 * 1024) throw new Error('File is larger than Groq\'s 25 MB limit')
  const form = new FormData()
  form.append('file', new Blob([await readFile(file)], { type: MIME[extname(file).toLowerCase()] ?? 'audio/mpeg' }), 'audio' + extname(file))
  form.append('model', 'whisper-large-v3-turbo')
  form.append('response_format', 'verbose_json')
  form.append('timestamp_granularities[]', 'word')
  form.append('timestamp_granularities[]', 'segment')
  const r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form, signal: AbortSignal.timeout(180_000) })
  if (!r.ok) throw new Error(`Groq HTTP ${r.status}`)
  const j: any = await r.json()
  return { segments: j.segments ?? [], words: j.words ?? [] }
}

export async function transcribeGroq(file: string): Promise<string> {
  const j = await groqRaw(file)
  const lrc = whisperToLrc(j.segments, j.words)
  if (!lrc) throw new Error('INSTRUMENTAL')
  return lrc
}

/** Hybrid: Gemini writes the lyrics (better text), Groq Whisper supplies the word timings (reliable clock).
 *  The Gemini words are aligned onto Whisper's words; if too little matches the result is rejected so the caller can fall back. */
export async function transcribeHybrid(file: string, title: string, artist: string): Promise<string> {
  const [text, whisper] = await Promise.all([transcribeGemini(file, title, artist), groqRaw(file)])
  const words: WhisperWord[] = whisper.words.map((w: any) => ({ word: String(w.word ?? ''), start: +w.start, end: +w.end })).filter((w) => w.word.trim() && Number.isFinite(w.start))
  const res = alignToWhisper(lrcWordLines(text), words)
  if (!res.lrc || res.matched < res.total * 0.5) throw new Error('HYBRID_LOW')
  return res.lrc
}

/** Tried in order. 3.1 Flash-Lite is the stable, fast default; the preview models transcribe well but often answer 503 (high demand). */
const GEMINI_MODELS = ['gemini-3.1-flash-lite', 'gemini-3-flash-preview', 'gemini-3.5-flash']

const GEMINI_SYSTEM = [
  'You are a professional lyric transcriber and timing editor for a music player with karaoke-style synced lyrics.',
  'You will receive one audio file. Listen to the WHOLE track carefully, from the first to the last second, and return its sung lyrics as Enhanced LRC.',
  '',
  'OUTPUT FORMAT (strict):',
  '- Output ONLY lyric lines. No commentary, headers, titles, metadata tags, markdown, code fences, notes or translations.',
  '- One short sung phrase per line (about 3 to 10 words), broken at natural breath pauses or musical phrase boundaries. NEVER merge several phrases into one long line and NEVER return a paragraph.',
  '- Each line: [mm:ss.xx]<mm:ss.xx>word <mm:ss.xx>word ... where [mm:ss.xx] is the exact moment the first word is sung and each <mm:ss.xx> is the moment that word starts. Times are absolute from the start of the file, two-digit minutes and centiseconds (e.g. 03:07.45), never relative to the previous line.',
  '- Timestamps must be strictly increasing. Do not invent timing for silence: leave instrumental gaps empty (no filler lines, no "..." or music symbols).',
  '- If you cannot time individual words reliably, fall back to line-level LRC for that line: [mm:ss.xx]phrase. Never output a line without a timestamp.',
  '',
  'TRANSCRIPTION ACCURACY (most important):',
  '- Transcribe exactly what is SUNG, in the language it is sung. Never translate, never transliterate to another script, never "correct" slang, dialect or grammar. Keep the original script (Latin, Cyrillic, Arabic, Hanzi, Hangul, etc.). For songs that mix languages, keep each part in its own language.',
  '- Do not guess or paraphrase. If a word is genuinely inaudible, choose the most plausible word that fits the melody, rhyme and meaning; never replace it with placeholders like [inaudible].',
  '- Do NOT write lyrics from memory or from what you think the song says. Use only what you actually hear in this audio. The title and artist are given only to help with spelling of names and ambiguous words.',
  '- Include every sung line, including repeated choruses, hooks, refrains and echoes: write each repetition out in full at its own timestamp, never shorten with "(x2)" or "repeat".',
  '- Include sung ad-libs and backing vocals only when they are clearly audible as part of the performance; put them in parentheses on their own line or after the phrase, e.g. (oh yeah).',
  '- Do not transcribe spoken intros, sound effects, crowd noise or instruments.',
  '- Use natural capitalization at the start of each phrase and minimal punctuation (no trailing periods). Do not number lines or label sections like [Chorus].',
  '',
  'SELF-CHECK before answering: the final line should be near the end of the sung part of the track; the lines are in chronological order; no line contains more than one phrase; every line starts with a [mm:ss.xx] stamp.',
  '',
  'If the track has no sung vocals at all (purely instrumental), output exactly the single word: INSTRUMENTAL',
  '',
  'Example of the exact format:',
  '[00:12.40]<00:12.40>Walking <00:12.85>down <00:13.10>the <00:13.35>quiet <00:13.80>street',
  '[00:15.20]<00:15.20>City <00:15.65>lights <00:16.05>beneath <00:16.50>my <00:16.90>feet'
].join('\n')

const GEMINI_PROMPT = (title: string, artist: string): string =>
  `Track: "${title}" by ${artist}. Transcribe the sung lyrics of the attached audio into line-by-line Enhanced LRC following the system rules exactly. Output only the LRC lines (or INSTRUMENTAL).`

export async function transcribeGemini(file: string, title: string, artist: string): Promise<string> {
  const key = await getKey('gemini')
  if (!key) throw new Error('NO_KEY')
  if ((await stat(file)).size > 18 * 1024 * 1024) throw new Error('File is too large for inline Gemini upload (18 MB)')
  const data = (await readFile(file)).toString('base64')
  const body = JSON.stringify({
    system_instruction: { parts: [{ text: GEMINI_SYSTEM }] },
    contents: [{ parts: [{ inline_data: { mime_type: MIME[extname(file).toLowerCase()] ?? 'audio/mpeg', data } }, { text: GEMINI_PROMPT(title, artist) }] }],
    generationConfig: { thinkingConfig: { thinkingLevel: 'low' } }
  })
  let lastErr = 'Gemini failed'
  for (const model of GEMINI_MODELS) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body, signal: AbortSignal.timeout(120_000)
        })
        if (r.status === 503 || r.status === 429 || r.status === 500) { lastErr = `Gemini HTTP ${r.status}`; if (attempt === 0) await new Promise((res) => setTimeout(res, 4000)); continue }
        if (r.status === 404) { lastErr = `Gemini HTTP 404 (${model})`; break } // model retired: next one
        if (!r.ok) throw new Error(`Gemini HTTP ${r.status}`) // 400/401/403: the key or request is wrong, another model will not help
        const j: any = await r.json()
        const raw: string = (j.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? '').join('')
        const text = normalizeLrcOutput(raw)
        if (!text || /^INSTRUMENTAL$/i.test(text)) throw new Error('INSTRUMENTAL')
        return text
      } catch (e) {
        const m = String(e)
        if (/INSTRUMENTAL|HTTP 40[01]|HTTP 403|HTTP 400/.test(m)) throw e
        lastErr = m.replace(/^Error: /, '') // timeout / network: try the next attempt or model
      }
    }
  }
  throw new Error(lastErr)
}
