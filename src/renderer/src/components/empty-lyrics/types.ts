// SPDX-License-Identifier: GPL-3.0-or-later

export interface EmptyLyricsScene {
  id: string
  label: string
  load: () => Promise<{ default: unknown }>
}
