// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useRef } from 'react'
import lottie from 'lottie-web/build/player/lottie_light'

/** Loads and plays a Lottie JSON animation inside a responsive SVG container. */
export function LottieScene({ load }: { load: () => Promise<{ default: unknown }> }) {
  const hostRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = hostRef.current
    if (!el) return
    let cancelled = false
    let anim: ReturnType<typeof lottie.loadAnimation> | null = null
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    load().then((mod) => {
      if (cancelled || !el) return
      // Clone so lottie-web's in-place mutations don't corrupt cached ES module JSON on re-cycle.
      const data = JSON.parse(JSON.stringify(mod.default))
      anim = lottie.loadAnimation({
        container: el,
        renderer: 'svg',
        loop: true,
        autoplay: !reduced,
        animationData: data,
        rendererSettings: { preserveAspectRatio: 'xMidYMid meet' }
      })
      if (reduced) anim.goToAndStop(0, true)
    }).catch(() => { /* ignore malformed scene */ })

    return () => {
      cancelled = true
      anim?.destroy()
    }
  }, [load])

  return <div ref={hostRef} className="empty-lyrics-lottie" aria-hidden="true" />
}
