// SPDX-License-Identifier: GPL-3.0-or-later
import { app, safeStorage } from 'electron'
import { join, extname } from 'path'
import { readFile, writeFile, mkdir, stat } from 'fs/promises'
import { whisperToLrc, normalizeLrcOutput } from './lrc'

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

export async function transcribeGroq(file: string): Promise<string> {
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
  const lrc = whisperToLrc(j.segments ?? [], j.words ?? [])
  if (!lrc) throw new Error('INSTRUMENTAL')
  return lrc
}

const GEMINI_SYSTEM = [
  'You are an audio lyric transcriber. Output ONLY synchronized lyrics in Enhanced LRC format.',
  'Rules:',
  '- Output one short sung phrase per line (roughly 4 to 10 words, breaking at natural musical or breath pauses).',
  '- Format each line as: [mm:ss.xx]<mm:ss.xx>word <mm:ss.xx>word ...',
  '- NEVER return a prose paragraph or join multiple phrases onto one line.',
  '- If word-level timing is uncertain, output standard line-by-line LRC instead: [mm:ss.xx]phrase',
  '- No commentary, no headers, no code fences, no translations.',
  '- If the audio has no sung vocals, output exactly: INSTRUMENTAL',
  '',
  'Example:',
  '[00:12.40]<00:12.40>Walking <00:12.85>down <00:13.10>the <00:13.35>quiet <00:13.80>street',
  '[00:15.20]<00:15.20>City <00:15.65>lights <00:16.05>beneath <00:16.50>my <00:16.90>feet'
].join('\n')

const GEMINI_PROMPT = (title: string, artist: string): string =>
  `Transcribe the sung lyrics of "${title}" by ${artist} into line-by-line Enhanced LRC.`

export async function transcribeGemini(file: string, title: string, artist: string): Promise<string> {
  const key = await getKey('gemini')
  if (!key) throw new Error('NO_KEY')
  if ((await stat(file)).size > 18 * 1024 * 1024) throw new Error('File is too large for inline Gemini upload (18 MB)')
  const data = (await readFile(file)).toString('base64')
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: GEMINI_SYSTEM }] },
      contents: [{ parts: [{ inline_data: { mime_type: MIME[extname(file).toLowerCase()] ?? 'audio/mpeg', data } }, { text: GEMINI_PROMPT(title, artist) }] }],
      generationConfig: { temperature: 0.1 }
    }),
    signal: AbortSignal.timeout(180_000)
  })
  if (!r.ok) throw new Error(`Gemini HTTP ${r.status}`)
  const j: any = await r.json()
  const raw: string = (j.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? '').join('')
  const text = normalizeLrcOutput(raw)
  if (!text || /^INSTRUMENTAL$/i.test(text)) throw new Error('INSTRUMENTAL')
  return text
}
