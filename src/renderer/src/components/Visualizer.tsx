// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useRef } from 'react'
import { getAnalyser } from '../state/player'
import { useStore } from '../state/store'

/** Rounded spectrum bars drawn from the live analyser; they settle to a calm baseline when paused. */
export function Visualizer({ bars = 28, className }: { bars?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const playing = useStore((s) => s.playing)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const g = canvas.getContext('2d')!
    const dpr = window.devicePixelRatio || 1
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (w < bars * 4 || h < 8) return // hidden or too small to draw (e.g. display:none at small window sizes)
    canvas.width = w * dpr; canvas.height = h * dpr; g.scale(dpr, dpr)
    const level = new Float32Array(bars)
    let raf = 0, c1 = '#9aa4ff', c2 = '#c39bff', frame = 0
    const data = new Uint8Array(128)
    const draw = (): void => {
      if (frame++ % 20 === 0) { const cs = getComputedStyle(document.documentElement); c1 = cs.getPropertyValue('--accent').trim() || c1; c2 = cs.getPropertyValue('--accent2').trim() || c2 }
      const an = getAnalyser()
      if (an && playing) an.getByteFrequencyData(data); else data.fill(0)
      g.clearRect(0, 0, w, h)
      const gap = 3, bw = (w - gap * (bars - 1)) / bars
      const grad = g.createLinearGradient(0, h, 0, 0); grad.addColorStop(0, c1); grad.addColorStop(1, c2)
      g.fillStyle = grad
      for (let i = 0; i < bars; i++) {
        // log-ish bin mapping so bass doesn't hog the left side
        const bin = Math.min(data.length - 1, Math.floor(Math.pow(i / bars, 1.6) * 90) + 1)
        const target = (data[bin] / 255) ** 1.25
        level[i] += (target - level[i]) * (target > level[i] ? 0.5 : 0.12)
        const bh = Math.max(3, level[i] * h)
        const x = i * (bw + gap)
        g.beginPath(); g.roundRect(x, h - bh, Math.max(1, bw), bh, Math.max(0, Math.min(bw / 2, 4))); g.fill()
      }
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [bars, playing])
  return <canvas ref={ref} className={`${className ?? ''} ${playing ? '' : 'idle'}`} aria-hidden />
}
