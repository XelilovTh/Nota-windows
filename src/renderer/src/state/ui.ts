// SPDX-License-Identifier: GPL-3.0-or-later
import { flushSync } from 'react-dom'
import { useStore } from './store'

type VT = (cb: () => void) => unknown
const startVT = (): VT | null => {
  const d = document as unknown as { startViewTransition?: VT }
  return d.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches ? d.startViewTransition.bind(document) : null
}
/** True when the cover can morph between the player bar and the full player (Chromium View Transitions). */
export const canMorph = (): boolean => startVT() !== null

function run(fn: () => void): void {
  const vt = startVT()
  if (vt) vt(() => flushSync(fn)); else fn()
}

export const openPlayer = (): void => run(() => useStore.getState().set({ np: 'open' }))
/** With morphing the state flips at once (the browser animates it); otherwise the CSS exit animation plays first. */
export const closePlayer = (): void => { if (canMorph()) run(() => useStore.getState().set({ np: 'closed' })); else useStore.getState().set({ np: 'closing' }) }
