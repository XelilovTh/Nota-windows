// SPDX-License-Identifier: GPL-3.0-or-later
import { useStore } from '../state/store'
import { GlassSurface } from './Glass'
import { Icon } from './Icon'

export function Toast() {
  const msg = useStore((s) => s.toast)
  if (!msg) return null
  return <GlassSurface elevated className="toast" key={msg}><Icon name="info" size={20} />{msg}</GlassSurface>
}
