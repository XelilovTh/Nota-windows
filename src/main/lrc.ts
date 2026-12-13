// SPDX-License-Identifier: GPL-3.0-or-later
/** Pure LRC helpers (no Electron imports so they can be unit-tested). */
const ts = (sec: number): string => {
  const cs = Math.max(0, Math.round(sec * 100))
  return `${String(Math.floor(cs / 6000)).padStart(2, '0')}:${String(Math.floor((cs % 6000) / 100)).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`
}

export interface WhisperWord { word: string; start: number; end: number }
export interface WhisperSeg { start: number; end: number; text: string }

/** Whisper verbose_json -> Enhanced LRC: "[mm:ss.xx]<mm:ss.xx>word <mm:ss.xx>word". */
export function whisperToLrc(segments: WhisperSeg[], words: WhisperWord[]): string {
  const rows: string[] = []
  for (const seg of segments) {
    const text = seg.text.trim()
    if (!text) continue
    const ws = words.filter((w) => w.start >= seg.start - 0.05 && w.start < seg.end)
    rows.push(`[${ts(seg.start)}]` + (ws.length ? ws.map((w) => `<${ts(w.start)}>${w.word.trim()}`).join(' ') : text))
  }
  return rows.join('\n')
}

const LRC_LINE_TS = /\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]/
const WORD_TS = /<(\d{1,2}):(\d{2}(?:\.\d{1,3})?)>([^<]*)/g

const parseMmSs = (mm: string, ss: string): number => parseInt(mm, 10) * 60 + parseFloat(ss)

/** Splits an overlong Enhanced LRC line (all `<mm:ss.xx>word` on one line) into natural phrase lines. */
function splitWordTimedLine(line: string): string[] {
  const body = line.replace(/^\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]\s*/, '')
  const tokens: { raw: string; t: number; word: string }[] = []
  let m: RegExpExecArray | null
  WORD_TS.lastIndex = 0
  while ((m = WORD_TS.exec(body))) {
    const word = m[3].trim()
    if (!word) continue
    tokens.push({ raw: `<${m[1].padStart(2, '0')}:${m[2]}>${word}`, t: parseMmSs(m[1], m[2]), word })
  }
  if (tokens.length <= 10) return [line]

  const out: string[] = []
  let cur: typeof tokens = []
  const flush = (): void => {
    if (!cur.length) return
    out.push(`[${ts(cur[0].t)}]` + cur.map((x) => x.raw).join(' '))
    cur = []
  }
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]
    const prev = cur[cur.length - 1]
    if (prev && (tok.t - prev.t >= 1.2 || cur.length >= 8 || (cur.length >= 4 && /[.!?;,]$/.test(prev.word)))) {
      flush()
    }
    cur.push(tok)
  }
  flush()
  return out
}

/** Cleans model LRC output: strips code fences/chatter, splits inline timestamps onto separate lines, and wraps plain-text walls into lyric lines. */
export function normalizeLrcOutput(raw: string): string {
  const cleaned = raw.replace(/\r\n?/g, '\n').replace(/```[a-z]*\n?/gi, '').replace(/```/g, '').trim()
  if (!cleaned || /^INSTRUMENTAL$/i.test(cleaned)) return cleaned

  if (LRC_LINE_TS.test(cleaned)) {
    const split = cleaned.replace(/([^\n])\s*(\[\d{1,2}:\d{2}(?:\.\d{1,3})?\])/g, '$1\n$2')
    const rawLines = split.split('\n').map((l) => l.trim()).filter((l) => /^\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]/.test(l))
    if (rawLines.length) {
      const lines: string[] = []
      for (const l of rawLines) {
        if (/<(\d{1,2}):(\d{2}(?:\.\d{1,3})?)>/.test(l)) lines.push(...splitWordTimedLine(l))
        else lines.push(l)
      }
      return lines.join('\n')
    }
  }

  // Plain-text fallback: break long paragraphs on punctuation / phrase boundaries so it is never a wall of text.
  const out: string[] = []
  for (const para of cleaned.split('\n')) {
    const p = para.trim()
    if (!p) continue
    if (p.length <= 70) { out.push(p); continue }
    for (const seg of p.split(/(?<=[.!?;,])\s+/)) {
      const s = seg.trim()
      if (!s) continue
      const words = s.split(/\s+/)
      if (words.length <= 10 && s.length <= 70) { out.push(s); continue }
      for (let i = 0; i < words.length; i += 8) out.push(words.slice(i, i + 8).join(' '))
    }
  }
  return out.join('\n')
}

