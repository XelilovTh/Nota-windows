// SPDX-License-Identifier: GPL-3.0-or-later
import { nativeImage } from 'electron'
import { readFile } from 'fs/promises'

export interface ArtColors { c1: string; c2: string }
const cache = new Map<string, ArtColors | null>()

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, s, l]
}

/**
 * Two vivid colors from a cover: pixels are bucketed by hue, weighted by saturation and mid lightness, so dark/white/grey
 * areas never win. Returns null for (near) greyscale art so the UI keeps its neutral accent. Decoded in the main process
 * so remote covers need no CORS headers.
 */
export async function artColors(url: string): Promise<ArtColors | null> {
  if (cache.has(url)) return cache.get(url) ?? null
  let result: ArtColors | null = null
  try {
    const buf = url.startsWith('nota-file:')
      ? await readFile(decodeURIComponent(new URL(url).pathname.slice(1)))
      : Buffer.from(await (await fetch(url, { signal: AbortSignal.timeout(8000) })).arrayBuffer())
    const img = nativeImage.createFromBuffer(buf)
    if (!img.isEmpty()) {
      const { width, height } = img.resize({ width: 32, height: 32, quality: 'good' }).getSize()
      const px = img.resize({ width: 32, height: 32, quality: 'good' }).toBitmap() // BGRA
      const buckets = Array.from({ length: 24 }, () => ({ w: 0, h: 0, s: 0, l: 0 }))
      for (let i = 0; i < width * height; i++) {
        const [h, s, l] = rgbToHsl(px[i * 4 + 2], px[i * 4 + 1], px[i * 4])
        if (s < 0.22 || l < 0.14 || l > 0.88) continue
        const w = s * (1 - Math.abs(2 * l - 1))
        const k = Math.floor(h / 15) % 24
        buckets[k].w += w; buckets[k].h += h * w; buckets[k].s += s * w; buckets[k].l += l * w
      }
      const ranked = buckets.map((b, k) => ({ ...b, k })).filter((b) => b.w > 0.6).sort((a, b) => b.w - a.w)
      if (ranked.length) {
        const fmt = (b: { w: number; h: number; s: number }): string => {
          const h = Math.round(b.h / b.w), s = Math.round(Math.min(0.85, Math.max(0.55, b.s / b.w)) * 100)
          return `hsl(${h} ${s}% 60%)`
        }
        const first = ranked[0]
        const second = ranked.find((b) => Math.min(Math.abs(b.k - first.k), 24 - Math.abs(b.k - first.k)) >= 3)
        const c1 = fmt(first)
        const c2 = second ? fmt(second) : `hsl(${(Math.round(first.h / first.w) + 40) % 360} 70% 62%)`
        result = { c1, c2 }
      }
    }
  } catch { /* cover unavailable: keep the neutral accent */ }
  cache.set(url, result)
  return result
}
