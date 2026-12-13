// SPDX-License-Identifier: GPL-3.0-or-later

const CSS = `
.el-cass-reel {
  transform-box: fill-box;
  transform-origin: center;
  animation: elCassSpin 4.5s linear infinite;
}
.el-cass-body {
  animation: elCassFloat 4s ease-in-out infinite;
}
@keyframes elCassSpin {
  to { transform: rotate(360deg); }
}
@keyframes elCassFloat {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-2.5px); }
}
@media (prefers-reduced-motion: reduce) {
  .el-cass-reel, .el-cass-body { animation: none; }
}
`

export function CassetteIdle() {
  return (
    <svg width="120" height="90" viewBox="0 0 120 90" aria-hidden>
      <style>{CSS}</style>
      <g className="el-cass-body">
        <rect x="20" y="21" width="80" height="48" rx="8" fill="var(--fill)" stroke="var(--rim-b)" strokeWidth="1.5" />
        <rect x="30" y="30" width="60" height="22" rx="4" fill="none" stroke="var(--on-surface-variant)" strokeWidth="1" opacity="0.35" />
        <g className="el-cass-reel" stroke="var(--accent)" strokeWidth="1.5" fill="none">
          <circle cx="43" cy="41" r="6.5" />
          <line x1="43" y1="34.5" x2="43" y2="47.5" />
          <line x1="36.5" y1="41" x2="49.5" y2="41" />
        </g>
        <g className="el-cass-reel" stroke="var(--accent2)" strokeWidth="1.5" fill="none">
          <circle cx="77" cy="41" r="6.5" />
          <line x1="77" y1="34.5" x2="77" y2="47.5" />
          <line x1="70.5" y1="41" x2="83.5" y2="41" />
        </g>
        <line x1="49.5" y1="41" x2="70.5" y2="41" stroke="var(--on-surface-variant)" strokeWidth="1.2" opacity="0.5" />
        <path d="M35 69 L39 59 L81 59 L85 69" fill="none" stroke="var(--rim-b)" strokeWidth="1.2" />
      </g>
    </svg>
  )
}
