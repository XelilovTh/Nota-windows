// SPDX-License-Identifier: GPL-3.0-or-later
import type { EmptyLyricsScene } from './types'

export type { EmptyLyricsScene } from './types'
export { EmptyLyricsArt } from './EmptyLyricsArt'

export const EMPTY_LYRICS_SCENES: EmptyLyricsScene[] = [
  { id: 'among-us', label: 'Among Us', load: () => import('./scenes/among-us.json') },
  { id: 'black-rainbow-cat', label: 'Rainbow cat', load: () => import('./scenes/black-rainbow-cat.json') },
  { id: 'dancing-pallbearers', label: 'Dancing pallbearers', load: () => import('./scenes/dancing-pallbearers.json') },
  { id: 'detective-search', label: 'Detective search', load: () => import('./scenes/detective-search.json') },
  { id: 'pepe-music', label: 'Pepe vibing', load: () => import('./scenes/pepe-music.json') },
  { id: 'pulp-fiction-cat', label: 'Confused cat', load: () => import('./scenes/pulp-fiction-cat.json') },
  { id: 'searching', label: 'Searching', load: () => import('./scenes/searching.json') },
  { id: 'snake-ladder', label: 'Snake ladder', load: () => import('./scenes/snake-ladder.json') },
  { id: 'dark-knight', label: 'Dark Knight', load: () => import('./scenes/dark-knight.json') },
  { id: 'morty-dance', label: 'Morty dance', load: () => import('./scenes/morty-dance.json') }
]
