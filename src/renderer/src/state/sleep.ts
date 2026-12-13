import { create } from 'zustand'

interface Sleep { endsAt: number | null; set: (m: number | null) => void }
let timer: ReturnType<typeof setTimeout> | null = null

export const useSleep = create<Sleep>((set) => ({
  endsAt: null,
  set: (minutes) => {
    if (timer) clearTimeout(timer)
    if (minutes == null) { timer = null; set({ endsAt: null }); return }
    set({ endsAt: Date.now() + minutes * 60_000 })
    timer = setTimeout(async () => { (await import('./player')).pause(); set({ endsAt: null }) }, minutes * 60_000)
  }
}))
