// SPDX-License-Identifier: GPL-3.0-or-later

export type QuickTileKind = 'fav' | 'most' | 'recent'

/** Expressive Liquid Glass micro-artwork for the Home "Your music" quick tiles. */
export function QuickTileArt({ kind }: { kind: QuickTileKind }) {
  if (kind === 'fav') {
    return (
      <span className={`ico ico-${kind}`} aria-hidden="true">
        <svg viewBox="0 0 28 28" className="qart-svg qart-heart">
          <path
            className="qart-heart-fill"
            d="M14 23.2s-8.2-5.1-9.6-10.3C3.3 8.8 6.3 5.5 9.8 5.5c2 0 3.5 1 4.2 2.4.7-1.4 2.2-2.4 4.2-2.4 3.5 0 6.5 3.3 5.4 7.4-1.4 5.2-9.6 10.3-9.6 10.3z"
          />
          <circle className="qart-spark s1" cx="22.5" cy="6.5" r="1.3" />
          <circle className="qart-spark s2" cx="5.5" cy="7.5" r="1" />
        </svg>
      </span>
    )
  }

  if (kind === 'most') {
    return (
      <span className={`ico ico-${kind}`} aria-hidden="true">
        <span className="qart-eq">
          <i /><i /><i /><i />
        </span>
      </span>
    )
  }

  return (
    <span className={`ico ico-${kind}`} aria-hidden="true">
      <svg viewBox="0 0 28 28" className="qart-svg qart-vinyl">
        <circle className="qart-disc" cx="14" cy="14" r="10.5" />
        <circle className="qart-groove" cx="14" cy="14" r="7.5" />
        <circle className="qart-groove" cx="14" cy="14" r="5.3" />
        <circle className="qart-label" cx="14" cy="14" r="3.4" />
        <circle className="qart-hole" cx="14" cy="14" r="1.1" />
      </svg>
    </span>
  )
}
