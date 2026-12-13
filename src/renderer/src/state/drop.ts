// SPDX-License-Identifier: GPL-3.0-or-later
import { useStore, addFolders, addFiles, importPlaylist, notify } from './store'
import { playQueue } from './player'

/** Handles files dropped on the window: folders join the library, songs are added and played, playlists imported. */
export async function handleDrop(paths: string[]): Promise<void> {
  if (!paths.length) return
  let dirs: string[], audio: string[], playlists: string[]
  try { ({ dirs, audio, playlists } = await window.nota.classifyPaths(paths)) }
  catch { notify('Could not read the dropped items.'); return }
  if (!dirs.length && !audio.length && !playlists.length) { notify('Nothing to add: drop music folders, audio files or .m3u playlists.'); return }
  if (dirs.length) {
    const known = new Set(useStore.getState().settings.folders.map((f) => f.toLowerCase()))
    const fresh = dirs.filter((d) => !known.has(d.toLowerCase()))
    if (fresh.length) { notify(`Adding ${fresh.length === 1 ? 'a folder' : fresh.length + ' folders'} to your library…`); await addFolders(fresh) }
    else notify(dirs.length === 1 ? 'That folder is already in your library.' : 'Those folders are already in your library.')
  }
  if (audio.length) {
    const tracks = await addFiles(audio)
    if (tracks.length) { playQueue(tracks, 0); notify(tracks.length === 1 ? `Playing “${tracks[0].title}”.` : `Playing ${tracks.length} songs.`) }
    else notify('These files could not be read.')
  }
  for (const p of playlists) {
    const id = await importPlaylist(p)
    if (id) useStore.getState().set({ tab: 'playlists', playlistSel: id })
  }
}

// QA harness only: lets automated runs exercise the drop flow with real paths.
;(window as unknown as { __notaDrop: typeof handleDrop }).__notaDrop = handleDrop
