import type { CSSProperties, ReactNode } from 'react'

interface Props { children: ReactNode; elevated?: boolean; subtle?: boolean; className?: string; style?: CSSProperties; onClick?: () => void }

export function GlassSurface({ children, elevated, subtle, className = '', style, onClick }: Props) {
  const cls = `glass ${elevated ? 'glass-elevated' : ''} ${subtle ? 'glass-subtle' : ''} ${onClick ? 'clickable' : ''} ${className}`
  return <div className={cls} style={style} onClick={onClick}>{children}</div>
}

export function GlassDialog({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <div className="scrim" onClick={onClose}>
      <GlassSurface elevated className="dialog"><div onClick={(e) => e.stopPropagation()}>{children}</div></GlassSurface>
    </div>
  )
}
