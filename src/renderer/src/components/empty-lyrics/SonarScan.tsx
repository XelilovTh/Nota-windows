// SPDX-License-Identifier: GPL-3.0-or-later

const CSS = `
.el-sonar-ring {
  fill: none;
  stroke: var(--accent);
  stroke-width: 1.5;
  transform-origin: 60px 45px;
  animation: elSonarPulse 2.8s cubic-bezier(.16, 1, .3, 1) infinite;
}
.el-sonar-ring.r2 { stroke: var(--accent2); animation-delay: 0.9s; }
.el-sonar-ring.r3 { animation-delay: 1.8s; }
.el-sonar-sweep {
  transform-origin: 60px 45px;
  animation: elSonarSpin 4.5s linear infinite;
}
@keyframes elSonarPulse {
  0% { transform: scale(0.28); opacity: 0.75; }
  100% { transform: scale(1.05); opacity: 0; }
}
@keyframes elSonarSpin {
  to { transform: rotate(360deg); }
}
@media (prefers-reduced-motion: reduce) {
  .el-sonar-ring, .el-sonar-sweep { animation: none; }
  .el-sonar-ring { opacity: 0.35; }
}
`

export function SonarScan() {
  return (
    <svg width="120" height="90" viewBox="0 0 120 90" aria-hidden>
      <style>{CSS}</style>
      <defs>
        <linearGradient id="el-sonar-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.35" />
          <stop offset="100%" stopColor="var(--accent2)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <circle cx="60" cy="45" r="34" fill="none" stroke="var(--rim-b)" strokeWidth="1" />
      <circle className="el-sonar-ring" cx="60" cy="45" r="34" />
      <circle className="el-sonar-ring r2" cx="60" cy="45" r="34" />
      <circle className="el-sonar-ring r3" cx="60" cy="45" r="34" />
      <g className="el-sonar-sweep">
        <path d="M60 45 L60 11 A34 34 0 0 1 90 29 Z" fill="url(#el-sonar-grad)" />
      </g>
      <circle cx="60" cy="45" r="5" fill="var(--accent)" opacity="0.9" />
    </svg>
  )
}
