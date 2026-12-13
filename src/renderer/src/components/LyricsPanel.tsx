import { useEffect, useRef, useState } from 'react'
import type { Track } from '@shared/types'
import { useStore } from '../state/store'
import { seek } from '../state/player'
import { activeLine, fetchLyrics, importLrc, saveLyrics, type Lyrics } from '../state/lyrics'

export function LyricsPanel({ track }: { track: Track }) {
  const pos = useStore((s) => s.positionMs)
  const [lyrics, setLyrics] = useState<Lyrics | null>(null)
  const [loading, setLoading] = useState(true)
  const [offset, setOffset] = useState(0)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let alive = true
    setLoading(true); setLyrics(null); setOffset(0)
    fetchLyrics(track).then((l) => { if (alive) { setLyrics(l); setLoading(false) } })
    return () => { alive = false }
  }, [track.id])

  const idx = lyrics ? activeLine(lyrics, pos + offset) : -1
  useEffect(() => { box.current?.querySelector('.ly.on')?.scrollIntoView({ block: 'center', behavior: 'smooth' }) }, [idx])

  const pickFile = () => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = '.lrc,.txt'
    i.onchange = async () => { const f = i.files?.[0]; if (f) setLyrics(await importLrc(track, await f.text())) }
    i.click()
  }

  return (
    <div className="lyrics">
      <div className="ly-tools small">
        {lyrics?.synced && <><button onClick={() => setOffset(offset - 500)}>−0.5s</button><span className="tnum muted">{(offset / 1000).toFixed(1)}s</span><button onClick={() => setOffset(offset + 500)}>+0.5s</button></>}
        <button onClick={pickFile}>Import .lrc</button>
        {lyrics && <button onClick={() => { saveLyrics(track.id, null); setLyrics(null) }}>Delete</button>}
        {lyrics && <span className="muted">{lyrics.source}</span>}
      </div>
      <div className="ly-body" ref={box}>
        {loading && <p className="muted">Looking for lyrics…</p>}
        {!loading && !lyrics && <p className="muted">No lyrics found. Import a .lrc file.</p>}
        {lyrics?.lines.map((l, i) => (
          <div key={i} className={`ly ${i === idx ? 'on' : ''} ${i < idx ? 'past' : ''}`} onClick={() => lyrics.synced && seek(Math.max(0, l.timeMs - offset))}>
            {l.words && i === idx
              ? l.words.map((w, j) => <span key={j} className={w.timeMs <= pos + offset ? 'wd on' : 'wd'}>{w.text} </span>)
              : l.text}
          </div>
        ))}
      </div>
    </div>
  )
}
