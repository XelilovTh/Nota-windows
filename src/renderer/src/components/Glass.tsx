// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

interface Props { children: ReactNode; elevated?: boolean; subtle?: boolean; className?: string; style?: CSSProperties; onClick?: (e: React.MouseEvent) => void }

export function GlassSurface({ children, elevated, subtle, className = '', style, onClick }: Props) {
  const cls = `glass ${elevated ? 'glass-elevated' : ''} ${subtle ? 'glass-subtle' : ''} ${onClick ? 'clickable' : ''} ${className}`
  return <div className={cls} style={style} onClick={onClick}>{children}</div>
}

export function GlassDialog({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  // Esc closes the dialog first (capture phase) and never reaches the global handler that would also close Now Playing.
  useEffect(() => {
    const h = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); onClose() } }
    document.addEventListener('keydown', h, true)
    return () => document.removeEventListener('keydown', h, true)
  }, [onClose])
  return createPortal(
    <div className="scrim" onClick={onClose} role="dialog" aria-modal="true">
      <GlassSurface elevated className="dialog"><div onClick={(e) => e.stopPropagation()}>{children}</div></GlassSurface>
    </div>,
    document.body
  )
}
