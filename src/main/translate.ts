// SPDX-License-Identifier: GPL-3.0-or-later
/** Free online translation chain (no Gemini quota): Google gtx -> Lingva -> MyMemory. Lines are batched and throttled. */
const LANG: Record<string, string> = { English: 'en', Russian: 'ru', Azerbaijani: 'az', Turkish: 'tr' }
export const TARGET_LANGUAGES = Object.keys(LANG)

const MAX_CHARS = 900
const MIN_INTERVAL_MS = 600
let chain: Promise<unknown> = Promise.resolve()
let last = 0

const get = async (url: string): Promise<any> => {
  const r = await fetch(url, { signal: AbortSignal.timeout(12_000), headers: { 'User-Agent': 'Mozilla/5.0 Nota' } })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return r.json()
}

const providers: ((text: string, tl: string) => Promise<string>)[] = [
  async (text, tl) => {
    const j = await get(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${tl}&dt=t&q=${encodeURIComponent(text)}`)
    return (j[0] as [string][]).map((p) => p[0]).join('')
  },
  async (text, tl) => {
    for (const host of ['lingva.ml', 'lingva.lunar.icu']) {
      try { const j = await get(`https://${host}/api/v1/auto/${tl}/${encodeURIComponent(text)}`); if (j.translation) return j.translation as string } catch { /* next mirror */ }
    }
    throw new Error('lingva unavailable')
  },
  async (text, tl) => {
    const j = await get(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=Autodetect|${tl}`)
    const t = j?.responseData?.translatedText
    if (!t || j.responseStatus !== 200) throw new Error('mymemory failed')
    return t as string
  }
]

/** Splits lines into batches of at most MAX_CHARS characters, keeping order. */
export function batch(lines: string[]): string[][] {
  const out: string[][] = []
  let cur: string[] = [], len = 0
  for (const l of lines) {
    if (cur.length && len + l.length + 1 > MAX_CHARS) { out.push(cur); cur = []; len = 0 }
    cur.push(l); len += l.length + 1
  }
  if (cur.length) out.push(cur)
  return out
}

async function tryProviders(text: string, tl: string, expected: number): Promise<string[] | null> {
  for (const p of providers) {
    try {
      const wait = last + MIN_INTERVAL_MS - Date.now()
      if (wait > 0) await new Promise((r) => setTimeout(r, wait))
      last = Date.now()
      const res = (await p(text, tl)).split('\n')
      if (res.length === expected) return res.map((x) => x.trim())
    } catch { /* try the next provider */ }
  }
  return null
}

async function translateBatch(lines: string[], tl: string): Promise<string[]> {
  const whole = await tryProviders(lines.join('\n'), tl, lines.length)
  if (whole) return whole
  // Providers merged or split lines: fall back to one request per line so alignment is guaranteed.
  const out: string[] = []
  for (const l of lines) out.push((await tryProviders(l, tl, 1))?.[0] ?? l)
  return out
}

/** Serialized: concurrent callers queue so the throttle holds. Blank lines are skipped (providers drop them). */
export function translateLines(lines: string[], language: string): Promise<string[]> {
  const tl = LANG[language]
  if (!tl) return Promise.reject(new Error(`Unsupported language: ${language}`))
  const job = chain.then(async () => {
    const idx = lines.map((l, i) => (l.trim() ? i : -1)).filter((i) => i >= 0)
    const done: string[] = []
    for (const b of batch(idx.map((i) => lines[i].replace(/\s*\n\s*/g, ' ')))) done.push(...(await translateBatch(b, tl)))
    const out = lines.map(() => '')
    idx.forEach((lineIndex, k) => { out[lineIndex] = done[k] })
    return out
  })
  chain = job.catch(() => {})
  return job
}
