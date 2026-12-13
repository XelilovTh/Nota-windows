// SPDX-License-Identifier: GPL-3.0-or-later
import { app, safeStorage } from 'electron'
import { join, extname } from 'path'
import { readFile, writeFile, mkdir, stat } from 'fs/promises'
import { whisperToLrc } from './lrc'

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

const GEMINI_PROMPT = (title: string, artist: string): string =>
  `Transcribe the sung lyrics of "${title}" by ${artist} with word-level timing. Output ONLY lines in Enhanced LRC format: ` +
  `[mm:ss.xx]<mm:ss.xx>word <mm:ss.xx>word ... (one line per sung phrase; each word prefixed by its start time). ` +
  `No commentary, no code fences, no translations. If the track has no vocals, output exactly: INSTRUMENTAL`

export async function transcribeGemini(file: string, title: string, artist: string): Promise<string> {
  const key = await getKey('gemini')
  if (!key) throw new Error('NO_KEY')
  if ((await stat(file)).size > 18 * 1024 * 1024) throw new Error('File is too large for inline Gemini upload (18 MB)')
  const data = (await readFile(file)).toString('base64')
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ contents: [{ parts: [{ inline_data: { mime_type: MIME[extname(file).toLowerCase()] ?? 'audio/mpeg', data } }, { text: GEMINI_PROMPT(title, artist) }] }] }),
    signal: AbortSignal.timeout(180_000)
  })
  if (!r.ok) throw new Error(`Gemini HTTP ${r.status}`)
  const j: any = await r.json()
  const text: string = (j.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? '').join('').replace(/```[a-z]*\n?/gi, '').trim()
  if (!text || /^INSTRUMENTAL$/i.test(text)) throw new Error('INSTRUMENTAL')
  return text
}
