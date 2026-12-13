// SPDX-License-Identifier: GPL-3.0-or-later

const CSS = `
.el-stave-note-a {
  animation: elStaveDriftA 3.6s ease-in-out infinite;
}
.el-stave-note-b {
  animation: elStaveDriftB 3.6s ease-in-out infinite 1.4s;
}
@keyframes elStaveDriftA {
  0%, 100% { transform: translateY(3px); opacity: 0.65; }
  50% { transform: translateY(-5px); opacity: 1; }
}
@keyframes elStaveDriftB {
  0%, 100% { transform: translateY(-3px); opacity: 0.55; }
  50% { transform: translateY(4px); opacity: 0.95; }
}
@media (prefers-reduced-motion: reduce) {
  .el-stave-note-a, .el-stave-note-b { animation: none; }
}
`

export function DriftingStave() {
  return (
    <svg width="120" height="90" viewBox="0 0 120 90" aria-hidden>
      <style>{CSS}</style>
      <g stroke="var(--rim-b)" strokeWidth="1.2" strokeLinecap="round">
        <line x1="16" y1="33" x2="104" y2="33" />
        <line x1="16" y1="45" x2="104" y2="45" />
        <line x1="16" y1="57" x2="104" y2="57" />
      </g>
      <g className="el-stave-note-a" fill="var(--accent)">
        <ellipse cx="42" cy="54" rx="5.5" ry="4" transform="rotate(-18 42 54)" />
        <line x1="47" y1="53" x2="47" y2="27" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" />
        <path d="M47 27 Q56 29 55 37" fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" />
      </g>
      <g className="el-stave-note-b" fill="var(--accent2)">
        <ellipse cx="76" cy="43" rx="5.5" ry="4" transform="rotate(-18 76 43)" />
        <line x1="81" y1="42" x2="81" y2="18" stroke="var(--accent2)" strokeWidth="2" strokeLinecap="round" />
      </g>
    </svg>
  )
}
