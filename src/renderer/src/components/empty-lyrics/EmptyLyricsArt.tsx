// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useState } from 'react'
import { EMPTY_LYRICS_SCENES } from './index'

let lastSceneId = ''

function pickSceneIndex(): number {
  if (EMPTY_LYRICS_SCENES.length <= 1) return 0
  const pool = EMPTY_LYRICS_SCENES.map((s, i) => ({ s, i })).filter(({ s }) => s.id !== lastSceneId)
  const chosen = pool[Math.floor(Math.random() * pool.length)] ?? { s: EMPTY_LYRICS_SCENES[0], i: 0 }
  lastSceneId = chosen.s.id
  return chosen.i
}

/** Displays a randomly chosen, click-to-cycle modular SVG/CSS scene when no lyrics are found. */
export function EmptyLyricsArt({ seed }: { seed?: string }) {
  const [idx, setIdx] = useState<number>(() => pickSceneIndex())

  useEffect(() => {
    setIdx(pickSceneIndex())
  }, [seed])

  if (!EMPTY_LYRICS_SCENES.length) return null
  const scene = EMPTY_LYRICS_SCENES[idx % EMPTY_LYRICS_SCENES.length]
  const SceneComponent = scene.Component

  const cycle = (): void => {
    const next = (idx + 1) % EMPTY_LYRICS_SCENES.length
    lastSceneId = EMPTY_LYRICS_SCENES[next].id
    setIdx(next)
  }

  return (
    <button
      type="button"
      className="empty-lyrics-art"
      onClick={cycle}
      title={`${scene.label} (click to switch)`}
      aria-label={`${scene.label}. Click to switch animation.`}
      style={{
        background: 'none',
        border: 'none',
        padding: 0,
        margin: '0 auto 6px',
        display: 'grid',
        placeItems: 'center',
        cursor: 'pointer',
        color: 'inherit'
      }}
    >
      <SceneComponent />
    </button>
  )
}
