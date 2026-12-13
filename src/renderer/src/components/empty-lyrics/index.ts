// SPDX-License-Identifier: GPL-3.0-or-later
import type { EmptyLyricsScene } from './types'
import { SonarScan } from './SonarScan'
import { VinylIdle } from './VinylIdle'
import { SleepyWave } from './SleepyWave'
import { DriftingStave } from './DriftingStave'
import { CassetteIdle } from './CassetteIdle'
import { MoonlitPulse } from './MoonlitPulse'

export type { EmptyLyricsScene } from './types'
export { EmptyLyricsArt } from './EmptyLyricsArt'

export const EMPTY_LYRICS_SCENES: EmptyLyricsScene[] = [
  { id: 'sonar', label: 'Sonar lyric scan', Component: SonarScan },
  { id: 'vinyl', label: 'Spinning vinyl', Component: VinylIdle },
  { id: 'wave', label: 'Breathing waveform', Component: SleepyWave },
  { id: 'stave', label: 'Drifting notes', Component: DriftingStave },
  { id: 'cassette', label: 'Cassette reels', Component: CassetteIdle },
  { id: 'moonlit', label: 'Moonlit pulse', Component: MoonlitPulse }
]
