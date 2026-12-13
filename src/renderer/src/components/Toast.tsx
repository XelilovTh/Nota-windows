import { useStore } from '../state/store'
import { GlassSurface } from './Glass'

export function Toast() {
  const msg = useStore((s) => s.toast)
  if (!msg) return null
  return <GlassSurface elevated className="toast">{msg}</GlassSurface>
}
