// SPDX-License-Identifier: GPL-3.0-or-later

const CSS = `
.el-moon-glow {
  transform-origin: 60px 45px;
  animation: elMoonBreathe 3.8s ease-in-out infinite;
}
.el-moon-star {
  transform-box: fill-box;
  transform-origin: center;
  animation: elStarTwinkle 2.6s ease-in-out infinite;
}
.el-moon-star.s2 { animation-delay: 0.9s; }
.el-moon-star.s3 { animation-delay: 1.7s; }
@keyframes elMoonBreathe {
  0%, 100% { transform: scale(0.95); opacity: 0.8; }
  50% { transform: scale(1.06); opacity: 1; }
}
@keyframes elStarTwinkle {
  0%, 100% { transform: scale(0.6); opacity: 0.35; }
  50% { transform: scale(1.1); opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .el-moon-glow, .el-moon-star { animation: none; }
}
`

export function MoonlitPulse() {
  return (
    <svg width="120" height="90" viewBox="0 0 120 90" aria-hidden>
      <style>{CSS}</style>
      <g className="el-moon-glow">
        <circle cx="60" cy="45" r="24" fill="var(--fill)" stroke="var(--rim-b)" strokeWidth="1" />
        <path
          d="M64 31 A14 14 0 1 0 74 55 A11 11 0 1 1 64 31 Z"
          fill="var(--accent)"
          opacity="0.9"
        />
      </g>
      <circle className="el-moon-star" cx="30" cy="28" r="2.2" fill="var(--accent2)" />
      <circle className="el-moon-star s2" cx="89" cy="30" r="1.8" fill="var(--accent)" />
      <circle className="el-moon-star s3" cx="85" cy="64" r="2.4" fill="var(--accent2)" />
    </svg>
  )
}
