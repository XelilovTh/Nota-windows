// SPDX-License-Identifier: GPL-3.0-or-later

const CSS = `
.el-wave-bar {
  transform-box: fill-box;
  transform-origin: center;
  animation: elWaveBreathe 2.2s ease-in-out infinite;
}
@keyframes elWaveBreathe {
  0%, 100% { transform: scaleY(0.45); opacity: 0.45; }
  50% { transform: scaleY(1); opacity: 0.95; }
}
@media (prefers-reduced-motion: reduce) {
  .el-wave-bar { animation: none; opacity: 0.7; }
}
`

const BARS = [
  { x: 24, h: 18, d: 0.0 },
  { x: 34, h: 32, d: 0.2 },
  { x: 44, h: 46, d: 0.4 },
  { x: 54, h: 56, d: 0.6 },
  { x: 64, h: 44, d: 0.8 },
  { x: 74, h: 52, d: 1.0 },
  { x: 84, h: 30, d: 1.2 },
  { x: 94, h: 18, d: 1.4 }
]

export function SleepyWave() {
  return (
    <svg width="120" height="90" viewBox="0 0 120 90" aria-hidden>
      <style>{CSS}</style>
      <defs>
        <linearGradient id="el-wave-grad" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="var(--accent)" />
          <stop offset="100%" stopColor="var(--accent2)" />
        </linearGradient>
      </defs>
      {BARS.map((b) => (
        <rect
          key={b.x}
          className="el-wave-bar"
          x={b.x - 2.5}
          y={45 - b.h / 2}
          width="5"
          height={b.h}
          rx="2.5"
          fill="url(#el-wave-grad)"
          style={{ animationDelay: `${b.d}s` }}
        />
      ))}
    </svg>
  )
}
