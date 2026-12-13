// SPDX-License-Identifier: GPL-3.0-or-later
import { useStore } from '../state/store'
import { GlassDialog } from './Glass'
import { Icon } from './Icon'

const KEYS: [string, string][] = [
  ['Space', 'Play / pause'], ['← →', 'Seek 5 seconds'], ['Ctrl + ← →', 'Previous / next song'], ['↑ ↓', 'Volume'],
  ['M', 'Mute'], ['Enter', 'Play the focused song'], ['Esc', 'Close dialog, then the full player or mini mode'], ['?', 'Show / hide this help']
]

export function Shortcuts() {
  const open = useStore((s) => s.help)
  if (!open) return null
  const close = (): void => useStore.getState().set({ help: false })
  return (
    <GlassDialog onClose={close}>
      <button className="icon dialog-x" aria-label="Close" onClick={close}><Icon name="close" size={18} /></button>
      <h2>Keyboard shortcuts</h2>
      <div className="keys">{KEYS.map(([k, d]) => <div key={k} className="keyrow"><kbd>{k}</kbd><span>{d}</span></div>)}</div>
    </GlassDialog>
  )
}
