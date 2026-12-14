// SPDX-License-Identifier: GPL-3.0-or-later
/** Pure helpers (no Electron imports): align an LLM transcript's text to Whisper's reliable word timings. */
import type { WhisperWord } from './lrc'

const ts = (sec: number): string => {
  const cs = Math.max(0, Math.round(sec * 100))
  return `${String(Math.floor(cs / 6000)).padStart(2, '0')}:${String(Math.floor((cs % 6000) / 100)).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`
}
const norm = (s: string): string => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, '')

function sim(a: string, b: string): number {
  if (a === b) return 1
  if (!a || !b) return 0
  const m = a.length, n = b.length
  if (Math.abs(m - n) > Math.max(m, n) * 0.5) return 0
  let prev = Array.from({ length: n + 1 }, (_, j) => j)
  for (let i = 1; i <= m; i++) {
    const cur = [i]
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return 1 - prev[n] / Math.max(m, n)
}

export interface AlignResult { lrc: string; matched: number; total: number }

/** Gives every word of `lines` (the transcript text) the start time of its best monotone match among Whisper's words;
 *  unmatched words are spread between their matched neighbours. Returns Enhanced LRC plus how much of the text matched. */
export function alignToWhisper(lines: string[][], words: WhisperWord[]): AlignResult {
  const g = lines.flat()
  const gn = g.map(norm)
  const wn = words.map((w) => norm(w.word))
  const n = gn.length, m = wn.length
  if (!n || !m) return { lrc: '', matched: 0, total: n }
  // Weighted LCS: a pair may match when similar enough; reward = similarity.
  const W = m + 1
  const dp = new Float32Array((n + 1) * W)
  const sc = (i: number, j: number): number => { const s = sim(gn[i], wn[j]); return s >= 0.62 ? s : 0 }
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const s = sc(i - 1, j - 1)
    dp[i * W + j] = Math.max(dp[(i - 1) * W + j], dp[i * W + j - 1], s ? dp[(i - 1) * W + j - 1] + s : 0)
  }
  const time: (number | null)[] = new Array(n).fill(null)
  let i = n, j = m, matched = 0
  while (i > 0 && j > 0) {
    const s = sc(i - 1, j - 1)
    if (s && Math.abs(dp[i * W + j] - (dp[(i - 1) * W + j - 1] + s)) < 1e-4) { time[i - 1] = words[j - 1].start; matched++; i--; j-- }
    else if (dp[(i - 1) * W + j] >= dp[i * W + j - 1]) i--
    else j--
  }
  // Fill gaps by interpolation between matched neighbours.
  const lastEnd = words[m - 1].end
  let k = 0
  while (k < n) {
    if (time[k] != null) { k++; continue }
    let e = k
    while (e < n && time[e] == null) e++
    const t0 = k > 0 ? (time[k - 1] as number) : null
    const t1 = e < n ? (time[e] as number) : null
    const cnt = e - k
    for (let q = 0; q < cnt; q++) {
      if (t0 != null && t1 != null) time[k + q] = t0 + ((t1 - t0) * (q + 1)) / (cnt + 1)
      else if (t0 != null) time[k + q] = Math.min(lastEnd, t0 + 0.35 * (q + 1))
      else if (t1 != null) time[k + q] = Math.max(0, t1 - 0.35 * (cnt - q))
      else time[k + q] = 0
    }
    k = e
  }
  // Monotone, then format.
  let prevT = 0
  const t = (time as number[]).map((x) => (prevT = Math.max(prevT, x)))
  let idx = 0
  const out: string[] = []
  for (const line of lines) {
    if (!line.length) continue
    const parts = line.map((w) => `<${ts(t[idx++])}>${w}`)
    out.push(`[${ts(t[idx - line.length])}]${parts.join(' ')}`)
  }
  return { lrc: out.join('\n'), matched, total: n }
}

/** Text lines of an Enhanced/plain LRC as word arrays (timings dropped). */
export function lrcWordLines(lrc: string): string[][] {
  return lrc.split('\n').map((l) => l.replace(/\[[^\]]*\]/g, '').replace(/<[^>]*>/g, ' ').trim().split(/\s+/).filter(Boolean)).filter((a) => a.length)
}
