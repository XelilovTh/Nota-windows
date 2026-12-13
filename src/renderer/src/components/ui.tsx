// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './Icon'

/* ---------- Checkbox / Switch ---------- */
export function Checkbox({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; disabled?: boolean }) {
  return (
    <label className="cbx">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="cbx-box"><svg viewBox="0 0 24 24" aria-hidden><path d="M5 12.5l4.5 4.5L19 7" /></svg></span>
      {label != null && <span>{label}</span>}
    </label>
  )
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <label className="switch">
      <input type="checkbox" role="switch" aria-label={label} checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="sw-track"><span className="sw-knob" /></span>
    </label>
  )
}

/** A settings row: title + description on the left, control on the right. */
export function Setting({ title, desc, children }: { title: string; desc?: string; children: ReactNode }) {
  return <div className="setting"><div><div>{title}</div>{desc && <div className="desc">{desc}</div>}</div>{children}</div>
}

/* ---------- Range (fills the track with the accent up to the value) ---------- */
export function Range({ value, min = 0, max = 100, step = 1, onChange, label, style, className }: { value: number; min?: number; max?: number; step?: number; onChange: (v: number) => void; label: string; style?: CSSProperties; className?: string }) {
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0
  return <input type="range" className={className} aria-label={label} min={min} max={max} step={step} value={value} style={{ ...style, ['--pct' as string]: `${pct}%` }} onChange={(e) => onChange(+e.target.value)} />
}

/* ---------- Segmented tabs with a sliding pill ---------- */
export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const [pill, setPill] = useState({ x: 0, w: 0 })
  const idx = Math.max(0, options.findIndex(([v]) => v === value))
  useLayoutEffect(() => { const b = refs.current[idx]; if (b) setPill({ x: b.offsetLeft - 4, w: b.offsetWidth }) }, [idx, options.length, value])
  return (
    <div className="tabs" role="tablist">
      <span className="pill" style={{ transform: `translateX(${pill.x}px)`, width: pill.w }} />
      {options.map(([v, label], i) => (
        <button key={v} ref={(el) => { refs.current[i] = el }} role="tab" aria-selected={v === value} className={v === value ? 'sel' : ''} onClick={() => onChange(v)}>{label}</button>
      ))}
    </div>
  )
}

/* ---------- Popover (anchored, portal, closes on outside click / Esc) ---------- */
export function Popover({ anchor, onClose, children, align = 'left' }: { anchor: DOMRect; onClose: () => void; children: ReactNode; align?: 'left' | 'right' }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number; origin: string }>({ left: anchor.left, top: anchor.bottom + 6, origin: 'top left' })
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return
    const w = el.offsetWidth, h = el.offsetHeight
    let left = align === 'right' ? anchor.right - w : anchor.left
    let top = anchor.bottom + 6
    let oy = 'top'
    if (top + h > window.innerHeight - 8) { top = Math.max(8, anchor.top - h - 6); oy = 'bottom' }
    left = Math.min(Math.max(8, left), window.innerWidth - w - 8)
    setPos({ left, top, origin: `${oy} ${align}` })
  }, [anchor, align, children])
  useEffect(() => {
    const down = (e: PointerEvent): void => { if (ref.current && !ref.current.contains(e.target as Node)) onClose() }
    const key = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.stopImmediatePropagation(); e.preventDefault(); onClose() } }
    document.addEventListener('pointerdown', down, true)
    document.addEventListener('keydown', key, true)
    window.addEventListener('blur', onClose); window.addEventListener('resize', onClose)
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('keydown', key, true); window.removeEventListener('blur', onClose); window.removeEventListener('resize', onClose) }
  }, [onClose])
  return createPortal(
    <div ref={ref} className="popover glass glass-elevated" style={{ left: pos.left, top: pos.top, transformOrigin: pos.origin }} role="menu">{children}</div>,
    document.body
  )
}

/* ---------- Select (replaces the OS dropdown) ---------- */
export function Select<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  const btn = useRef<HTMLButtonElement>(null)
  const [anchor, setAnchor] = useState<DOMRect | null>(null)
  const current = options.find(([v]) => v === value)?.[1] ?? ''
  return (
    <>
      <button ref={btn} className="sel-btn" aria-label={label} aria-haspopup="listbox" aria-expanded={!!anchor} onClick={() => setAnchor(btn.current!.getBoundingClientRect())}>
        <span>{current}</span><Icon name="down" size={18} />
      </button>
      {anchor && (
        <Popover anchor={anchor} onClose={() => setAnchor(null)}>
          <div className="menu" role="listbox" style={{ minWidth: Math.max(anchor.width, 160) }}>
            {options.map(([v, text]) => (
              <button key={v} role="option" aria-selected={v === value} onClick={() => { onChange(v); setAnchor(null) }}>
                {text}{v === value && <span className="mi-check"><Icon name="check" size={18} /></span>}
              </button>
            ))}
          </div>
        </Popover>
      )}
    </>
  )
}

/* ---------- Equalizer bars shown on the playing track ---------- */
export function EqBars({ paused }: { paused?: boolean }) {
  return <span className={`eq ${paused ? 'paused' : ''}`} aria-hidden><b /><b /><b /></span>
}

/** Refraction filter used by the sidebar lens (Chromium supports SVG filters inside backdrop-filter). */
export function LensDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden focusable="false">
      <filter id="lens-refract" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.011 0.03" numOctaves={2} seed={4} result="noise" />
        <feGaussianBlur in="noise" stdDeviation="3" result="soft" />
        <feDisplacementMap in="SourceGraphic" in2="soft" scale="18" xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
  )
}

/* ---------- Empty state: a glowing icon disc, a title, a hint and an optional action ---------- */
export function EmptyState({ icon, title, hint, action }: { icon: string; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="empty2">
      <div className="empty2-disc"><Icon name={icon} size={30} /></div>
      <div className="empty2-title">{title}</div>
      {hint && <div className="muted empty2-hint">{hint}</div>}
      {action && <div className="row-form" style={{ justifyContent: 'center' }}>{action}</div>}
    </div>
  )
}

/** Placeholder rows with the same geometry as TrackList rows, so nothing jumps when results arrive. */
export function SkeletonRows({ n = 6 }: { n?: number }) {
  return (
    <div aria-hidden>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="skel-row" style={{ opacity: 1 - i * 0.13 }}>
          <span className="skel-art" /><span className="skel-lines"><i style={{ width: `${55 - (i % 3) * 8}%` }} /><i style={{ width: `${30 + (i % 2) * 10}%` }} /></span>
        </div>
      ))}
    </div>
  )
}
