// SPDX-License-Identifier: GPL-3.0-or-later
import { useState } from 'react'
import type { Track } from '@shared/types'
import { useStore, addToPlaylist, remember, downloadOffline, removeDownload, createPlaylist, editTrack, deleteTrack, notify, openAlbum, openArtist } from '../state/store'
import { addToQueue, playQueue } from '../state/player'
import { Popover } from './ui'
import { GlassDialog } from './Glass'
import { Icon } from './Icon'

/** Context menu for one track, anchored to its "more" button. Has a second page for choosing a playlist. */
export function TrackMenu({ track, anchor, onClose }: { track: Track; anchor: DOMRect; onClose: () => void }) {
  const playlists = useStore((s) => s.playlists)
  const offline = useStore((s) => s.offline)
  const [page, setPage] = useState<'main' | 'playlists'>('main')
  const [name, setName] = useState('')
  const [dialog, setDialog] = useState<'edit' | 'delete' | null>(null)
  const [draft, setDraft] = useState({ title: track.title, artist: track.artist, album: track.album })
  const local = !track.isOnline && !!track.path

  const addTo = (id: string): void => { remember(track); notify(addToPlaylist(id, track.id) ? 'Added to playlist.' : 'Already in this playlist.'); onClose() }
  const create = (): void => {
    if (!name.trim()) return
    remember(track)
    const id = createPlaylist(name, track.id)
    if (id) { notify(`Created “${name.trim()}”.`); onClose() }
  }

  if (dialog === 'edit') return (
    <GlassDialog onClose={onClose}><h2>Edit song info</h2>
      {(['title', 'artist', 'album'] as const).map((k) => (
        <input key={k} className="field" aria-label={k} placeholder={k[0].toUpperCase() + k.slice(1)} maxLength={200} value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />
      ))}
      <div className="muted small">Shown in Nota only; the audio file's own tags are not changed.</div>
      <div className="row-form"><button className="btn" disabled={!draft.title.trim()} onClick={() => { editTrack(track, draft); onClose() }}>Save</button><button className="btn-ghost" onClick={onClose}>Cancel</button></div>
    </GlassDialog>
  )
  if (dialog === 'delete') return (
    <GlassDialog onClose={onClose}><h2>Delete “{track.title}”?</h2>
      <p className="muted">The file is moved to the Recycle Bin and removed from your library, playlists and favorites.</p>
      <div className="row-form"><button className="btn danger-btn" onClick={() => { void deleteTrack(track); onClose() }}>Move to Recycle Bin</button><button className="btn-ghost" onClick={onClose}>Cancel</button></div>
    </GlassDialog>
  )

  return (
    <Popover anchor={anchor} onClose={onClose} align="right">
      {page === 'main' ? (
        <div className="menu">
          <button onClick={() => { playQueue([track], 0); onClose() }}><Icon name="play" size={18} />Play</button>
          <button onClick={() => { addToQueue(track, true); notify('Will play next.'); onClose() }}><Icon name="next" size={18} />Play next</button>
          <button onClick={() => { addToQueue(track); notify('Added to queue.'); onClose() }}><Icon name="queue" size={18} />Add to queue</button>
          <button onClick={() => setPage('playlists')}><Icon name="playlist" size={18} />Add to playlist<span className="mi-check"><Icon name="chevronR" size={18} /></span></button>
          {track.isOnline && <hr />}
          {track.isOnline && (offline[track.id]
            ? <button onClick={() => { void removeDownload(track); onClose() }}><Icon name="trash" size={18} />Remove download</button>
            : <button onClick={() => { void downloadOffline(track); onClose() }}><Icon name="download" size={18} />Download for offline</button>)}
          {local && <hr />}
          {local && <button onClick={() => { openArtist(track.artist); onClose() }}><Icon name="person" size={18} />Go to artist</button>}
          {local && <button onClick={() => { openAlbum(track); onClose() }}><Icon name="album" size={18} />Go to album</button>}
          {local && <button onClick={() => window.nota.revealFile(track.path!)}><Icon name="folder" size={18} />Show in folder</button>}
          {local && <button onClick={() => setDialog('edit')}><Icon name="edit" size={18} />Edit info</button>}
          {local && <button className="danger-item" onClick={() => setDialog('delete')}><Icon name="trash" size={18} />Delete from device</button>}
        </div>
      ) : (
        <div className="menu">
          <button onClick={() => setPage('main')}><Icon name="down" size={18} style={{ transform: 'rotate(90deg)' }} />Back</button>
          <hr />
          <div className="label">Playlists</div>
          {playlists.map((p) => <button key={p.id} onClick={() => addTo(p.id)}><Icon name="playlist" size={18} /><span className="title">{p.name}</span>{p.trackIds.includes(track.id) && <span className="mi-check"><Icon name="check" size={18} /></span>}</button>)}
          {!playlists.length && <div className="muted small" style={{ padding: '6px 12px' }}>No playlists yet.</div>}
          <hr />
          <div className="menu-new">
            <input className="field" style={{ marginBottom: 0 }} placeholder="New playlist" aria-label="New playlist name" maxLength={60} autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') create() }} />
            <button className="icon" aria-label="Create playlist" disabled={!name.trim()} onClick={create}><Icon name="plus" size={20} /></button>
          </div>
        </div>
      )}
    </Popover>
  )
}
