// SPDX-License-Identifier: GPL-3.0-or-later
import { app, shell } from 'electron'
import os from 'os'

const SITE = 'https://nota-web-xi.vercel.app'
export const PRIVACY_URL = `${SITE}/privacy`
const RELEASES = 'https://github.com/XelilovTh/Nota-windows/releases/'

export type FeedbackCategory = 'idea' | 'complaint' | 'bug' | 'other'
export type FeedbackResult = 'sent' | 'rate_limited' | 'failed'

/** Posts to the website's feedback endpoint (forwarded to the developer's Telegram; the bot token stays server-side). */
export async function sendFeedback(category: FeedbackCategory, message: string, contact: string): Promise<FeedbackResult> {
  try {
    const r = await fetch(`${SITE}/api/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': `Nota-Windows/${app.getVersion()}` },
      body: JSON.stringify({
        category, message: message.trim().slice(0, 2000), contact: contact.trim().slice(0, 120), source: 'app',
        // The server prints "Nota <version> · <device>"; the Android-only field is left out.
        app: { version: app.getVersion(), device: `Windows ${os.release()} ${os.arch()}` }
      }),
      signal: AbortSignal.timeout(15_000)
    })
    return r.ok ? 'sent' : r.status === 429 ? 'rate_limited' : 'failed'
  } catch { return 'failed' }
}

export const isNewer = (a: string, b: string): boolean => {
  const p = (v: string): number[] => v.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0)
  const x = p(a), y = p(b)
  for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0) }
  return false
}

export type UpdateResult = { status: 'available'; version: string; url: string } | { status: 'latest' } | { status: 'error' }

/** Update check straight from GitHub Releases: no identifiers sent. "error" means we could not tell (offline etc.). */
export async function checkUpdate(): Promise<UpdateResult> {
  // QA only (never set for real users): pretend a newer release exists.
  if (process.env['NOTA_SMOKE'] && process.env['NOTA_FAKE_UPDATE']) return { status: 'available', version: process.env['NOTA_FAKE_UPDATE'], url: RELEASES + 'tag/v' + process.env['NOTA_FAKE_UPDATE'] }
  try {
    const r = await fetch('https://api.github.com/repos/XelilovTh/Nota-windows/releases/latest', {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Nota-Windows' }, signal: AbortSignal.timeout(10_000)
    })
    if (r.status === 404) return { status: 'latest' } // no published release yet (or repo not public)
    if (!r.ok) return { status: 'error' }
    const j: any = await r.json()
    const version = String(j.tag_name ?? '').replace(/^v/i, '')
    const url = String(j.html_url ?? '')
    return version && url.startsWith(RELEASES) && isNewer(version, app.getVersion()) ? { status: 'available', version, url } : { status: 'latest' }
  } catch { return { status: 'error' } }
}

/** Only our own pages and release downloads may be opened in the system browser. */
export function openExternalSafe(url: string): void {
  if (url.startsWith(SITE + '/') || url.startsWith(RELEASES) || url.startsWith('https://github.com/XelilovTh/')) void shell.openExternal(url)
}
