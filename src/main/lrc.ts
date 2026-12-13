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

