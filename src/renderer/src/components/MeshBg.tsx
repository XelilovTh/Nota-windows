// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useRef } from 'react'

type Rgb = [number, number, number]

const DEFAULT_PALETTE: Rgb[] = [
  [120, 110, 235],
  [175, 115, 245],
  [85, 155, 225],
  [145, 95, 200]
]
const FADE_MS = 350
const SAMPLE_SIZE = 8
const CANVAS_SIZE = 64
const paletteCache = new Map<string, Rgb[]>()

function parseCssColor(raw: string): Rgb | null {
  const s = raw.trim()
  if (s.startsWith('#')) {
    const h = s.slice(1)
    if (h.length === 3) return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)]
    if (h.length >= 6) return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
  }
  const m = s.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i)
  return m ? [+m[1], +m[2], +m[3]] : null
}

function fallbackPalette(): Rgb[] {
  const cs = getComputedStyle(document.documentElement)
  const a1 = parseCssColor(cs.getPropertyValue('--accent')) ?? DEFAULT_PALETTE[0]
  const a2 = parseCssColor(cs.getPropertyValue('--accent2')) ?? DEFAULT_PALETTE[1]
  const mix = (c1: Rgb, c2: Rgb, t: number): Rgb => [
    Math.round(c1[0] + (c2[0] - c1[0]) * t),
    Math.round(c1[1] + (c2[1] - c1[1]) * t),
    Math.round(c1[2] + (c2[2] - c1[2]) * t)
  ]
  return [a1, a2, mix(a1, [40, 90, 180], 0.45), mix(a2, [190, 80, 140], 0.35)]
}

function colorDist(a: Rgb, b: Rgb): number {
  const dr = a[0] - b[0], dg = a[1] - b[1], db = a[2] - b[2]
  return dr * dr + dg * dg + db * db
}

/** Pulls a colour toward a deep, saturated tone (lightness 0.20-0.46, saturation >= 0.62) so bright or pastel covers
 *  give rich colour instead of a milky wash over the dark veil. Hue is untouched. */
function richen([r, g, b]: Rgb): Rgb {
  const R = r / 255, G = g / 255, B = b / 255
  const max = Math.max(R, G, B), min = Math.min(R, G, B), d = max - min
  let h = 0
  if (d) h = max === R ? ((G - B) / d) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4
  h = (h * 60 + 360) % 360
  const l0 = (max + min) / 2
  const s0 = d === 0 ? 0 : d / (1 - Math.abs(2 * l0 - 1))
  const l = Math.min(0.46, Math.max(0.2, l0))
  const sat = d === 0 ? 0 : Math.max(0.62, s0)
  const c = (1 - Math.abs(2 * l - 1)) * sat, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2
  const [r1, g1, b1] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]
  return [Math.round((r1 + m) * 255), Math.round((g1 + m) * 255), Math.round((b1 + m) * 255)]
}

/** Picks up to 4 distinct, vibrant colors from an 8x8 RGBA buffer. */
function pickPalette(data: Uint8ClampedArray): Rgb[] {
  const candidates: { rgb: Rgb; score: number }[] = []
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 64) continue
    const r = data[i], g = data[i + 1], b = data[i + 2]
    const max = Math.max(r, g, b), min = Math.min(r, g, b)
    const lum = (max + min) / 510
    const sat = max === min ? 0 : (max - min) / (lum > 0.5 ? 510 - max - min : max + min)
    // Prefer rich mid-tone colors over near-black or near-white.
    const lumScore = 1 - Math.abs(lum - 0.5) * 1.4
    candidates.push({ rgb: [r, g, b], score: sat * 2 + Math.max(0, lumScore) })
  }
  candidates.sort((a, b) => b.score - a.score)
  const picked: Rgb[] = []
  for (const c of candidates) {
    if (picked.every((p) => colorDist(p, c.rgb) > 2200)) picked.push(c.rgb)
    if (picked.length === 4) break
  }
  while (picked.length < 4) picked.push(candidates[picked.length]?.rgb ?? DEFAULT_PALETTE[picked.length])
  return picked
}

function sampleArt(src: string): Promise<Rgb[]> {
  const cached = paletteCache.get(src)
  if (cached) return Promise.resolve(cached)
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      try {
        const c = document.createElement('canvas')
        c.width = SAMPLE_SIZE
        c.height = SAMPLE_SIZE
        const ctx = c.getContext('2d', { willReadFrequently: true })
        if (!ctx) { resolve(fallbackPalette()); return }
        ctx.drawImage(img, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE)
        const pal = pickPalette(ctx.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data).map(richen)
        if (paletteCache.size > 40) paletteCache.clear()
        paletteCache.set(src, pal)
        resolve(pal)
      } catch {
        resolve(fallbackPalette())
      }
    }
    img.onerror = () => resolve(fallbackPalette())
    img.src = src
  })
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
const lerpPal = (from: Rgb[], to: Rgb[], t: number): Rgb[] =>
  to.map((c, i) => [
    Math.round(lerp(from[i]?.[0] ?? c[0], c[0], t)),
    Math.round(lerp(from[i]?.[1] ?? c[1], c[1], t)),
    Math.round(lerp(from[i]?.[2] ?? c[2], c[2], t))
  ])

const BLOBS = [
  { cx: 0.28, cy: 0.30, rx: 0.22, ry: 0.18, sx: 0.23, sy: 0.17, phase: 0.0, r: 0.62 },
  { cx: 0.72, cy: 0.34, rx: 0.20, ry: 0.22, sx: -0.19, sy: 0.21, phase: 1.7, r: 0.58 },
  { cx: 0.35, cy: 0.72, rx: 0.24, ry: 0.19, sx: 0.16, sy: -0.22, phase: 3.1, r: 0.64 },
  { cx: 0.70, cy: 0.68, rx: 0.19, ry: 0.23, sx: -0.21, sy: -0.15, phase: 4.5, r: 0.56 }
]

/** Fluid 4-blob mesh gradient sampled from album art, crossfaded over 350ms and rendered at 64x64 for 60fps. */
export function MeshBg({ art, className }: { art?: string; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const anim = useRef<{ from: Rgb[]; to: Rgb[]; start: number; cur: Rgb[] }>({
    from: fallbackPalette(),
    to: fallbackPalette(),
    start: 0,
    cur: fallbackPalette()
  })

  useEffect(() => {
    let alive = true
    const setTarget = (pal: Rgb[]): void => {
      if (!alive) return
      anim.current.from = anim.current.cur
      anim.current.to = pal
      anim.current.start = performance.now()
    }
    if (!art) setTarget(fallbackPalette())
    else void sampleArt(art).then(setTarget)
    return () => { alive = false }
  }, [art])

  useEffect(() => {
    const c = ref.current
    if (!c) return
    const ctx = c.getContext('2d')
    if (!ctx) return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    let raf = 0

    const drawFrame = (now: number, reduced: boolean): void => {
      const a = anim.current
      const raw = reduced ? 1 : Math.min(1, (now - a.start) / FADE_MS)
      const ease = raw * (2 - raw)
      const pal = raw < 1 ? lerpPal(a.from, a.to, ease) : a.to
      a.cur = pal

      const sec = reduced ? 0 : now * 0.001
      ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)
      for (let i = 0; i < BLOBS.length; i++) {
        const b = BLOBS[i]
        const [r, g, bl] = pal[i % pal.length]
        const x = (b.cx + Math.sin(sec * b.sx + b.phase) * b.rx) * CANVAS_SIZE
        const y = (b.cy + Math.cos(sec * b.sy + b.phase) * b.ry) * CANVAS_SIZE
        const rad = b.r * CANVAS_SIZE
        const grad = ctx.createRadialGradient(x, y, 0, x, y, rad)
        grad.addColorStop(0, `rgba(${r}, ${g}, ${bl}, 0.85)`)
        grad.addColorStop(1, `rgba(${r}, ${g}, ${bl}, 0)`)
        ctx.fillStyle = grad
        ctx.beginPath()
        ctx.arc(x, y, rad, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    const tick = (now: number): void => {
      const reduced = mq.matches
      drawFrame(now, reduced)
      if (!reduced) raf = requestAnimationFrame(tick)
    }

    const onMotionChange = (): void => {
      cancelAnimationFrame(raf)
      if (mq.matches) drawFrame(performance.now(), true)
      else raf = requestAnimationFrame(tick)
    }

    mq.addEventListener('change', onMotionChange)
    if (mq.matches) drawFrame(performance.now(), true)
    else raf = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(raf)
      mq.removeEventListener('change', onMotionChange)
    }
  }, [art])

  return <canvas ref={ref} className={className} width={CANVAS_SIZE} height={CANVAS_SIZE} aria-hidden />
}
