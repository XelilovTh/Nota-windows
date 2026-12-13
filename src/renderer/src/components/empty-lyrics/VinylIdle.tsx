// SPDX-License-Identifier: GPL-3.0-or-later

const CSS = `
.el-vinyl-disc {
  transform-origin: 54px 45px;
  animation: elVinylSpin 7s linear infinite;
}
.el-vinyl-arm {
  transform-origin: 96px 18px;
  animation: elVinylArm 4.2s ease-in-out infinite;
}
@keyframes elVinylSpin {
  to { transform: rotate(360deg); }
}
@keyframes elVinylArm {
  0%, 100% { transform: rotate(0deg); }
  50% { transform: rotate(-3deg); }
}
@media (prefers-reduced-motion: reduce) {
  .el-vinyl-disc, .el-vinyl-arm { animation: none; }
}
`

export function VinylIdle() {
  return (
    <svg width="120" height="90" viewBox="0 0 120 90" aria-hidden>
      <style>{CSS}</style>
      <g className="el-vinyl-disc">
        <circle cx="54" cy="45" r="32" fill="var(--fill)" stroke="var(--rim-b)" strokeWidth="1.5" />
        <circle cx="54" cy="45" r="24" fill="none" stroke="var(--on-surface-variant)" strokeWidth="1" strokeDasharray="18 10" opacity="0.35" />
        <circle cx="54" cy="45" r="17" fill="none" stroke="var(--on-surface-variant)" strokeWidth="1" strokeDasharray="12 14" opacity="0.28" />
        <circle cx="54" cy="45" r="9.5" fill="var(--accent)" opacity="0.85" />
        <circle cx="54" cy="45" r="2.8" fill="var(--on-surface)" />
      </g>
      <g className="el-vinyl-arm">
        <circle cx="96" cy="18" r="4" fill="var(--fill)" stroke="var(--rim-b)" strokeWidth="1.5" />
        <path d="M96 22 L89 54 L80 62" fill="none" stroke="var(--on-surface-variant)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="80" cy="62" r="2.2" fill="var(--accent2)" />
      </g>
    </svg>
  )
}
