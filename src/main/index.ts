// SPDX-License-Identifier: GPL-3.0-or-later
import { app, BrowserWindow, ipcMain, dialog, protocol, screen, shell, Tray, Menu, nativeImage, Notification } from 'electron'
import { join, extname } from 'path'
import { readFile, writeFile, mkdir, stat, unlink, rename, readdir } from 'fs/promises'
import { writeFileSync, renameSync, readFileSync, mkdirSync } from 'fs'
import { scanLibrary, cachedTracks, watchFolders, classifyPaths } from './library'
import { readM3u, writeM3u } from './m3u'
import type { M3uItem } from '../shared/types'
import { serveFile } from './files'
import { translateLines, TARGET_LANGUAGES } from './translate'
import { artColors } from './colors'
import { sendFeedback, checkUpdate, openExternalSafe, PRIVACY_URL, type FeedbackCategory } from './web'
import { keyStatus, setKey, transcribeGemini, transcribeGroq, transcribeHybrid, type Provider } from './ai'
import { onlineTrackId, onlineUri } from './online'
import { cancelResolves, searchOnline, proxyStream, downloadTrack, maybeUpdateYtDlp, prefetchStream, warmup, topCharts, setCacheLimitMb, cacheStats, clearCache, resolveMusicVideo, importPlaylistFromUrl } from './online'

protocol.registerSchemesAsPrivileged([
  { scheme: 'nota-file', privileges: { stream: true, supportFetchAPI: true, bypassCSP: true, corsEnabled: true } },
  { scheme: 'nota-online', privileges: { stream: true, supportFetchAPI: true, bypassCSP: true, corsEnabled: true } }
])

// Smoke/QA runs use an isolated profile (seeded from the real store) so they never clash with a running instance.
if (process.env['NOTA_SMOKE']) app.setPath('userData', join(process.env['NOTA_SMOKE'], 'profile'))
// Occluded windows stop painting, which makes screenshots stale; QA runs must keep rendering.
if (process.env['NOTA_SMOKE']) {
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
  app.commandLine.appendSwitch('disable-renderer-backgrounding')
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
}

const MIME: Record<string, string> = {
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.flac': 'audio/flac', '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg', '.wav': 'audio/wav', '.wma': 'audio/x-ms-wma', '.jpg': 'image/jpeg', '.png': 'image/png'
}

/** nota-online:///<encoded id> (new) or nota-online://<videoId> (older saved tracks). */
function onlineIdFrom(url: string): string {
  const u = new URL(url)
  const path = decodeURIComponent(u.pathname.replace(/^\//, ''))
  return path || u.hostname
}

// One instance only: two instances would play twice and race on store.json.
if (!process.env['NOTA_SMOKE'] && !app.requestSingleInstanceLock()) app.quit()
app.on('second-instance', () => { if (win) { if (!win.isVisible()) win.show(); if (win.isMinimized()) win.restore(); win.focus() } })

let win: BrowserWindow | null = null
let lyricsWin: BrowserWindow | null = null
let tray: Tray | null = null
let quitting = false
let closeToTray = false
let trayNotified = false
let miniPrev: { bounds: Electron.Rectangle; maximized: boolean } | null = null
const trayState = { title: '', artist: '', playing: false }
const iconPath = (): string => (app.isPackaged ? join(process.resourcesPath, 'icon.png') : join(app.getAppPath(), 'build', 'icon.png'))
const toRenderer = (cmd: string): void => { win?.webContents.send('media', cmd) }
const showWindow = (): void => {
  if (!win) return
  if (miniPrev) { setMini(false); toRenderer('mini-off') } // "Show Nota" always brings back the full window
  if (!win.isVisible()) win.show()
  if (win.isMinimized()) win.restore()
  win.focus()
}

function updateTray(): void {
  if (!tray) return
  tray.setToolTip(trayState.title ? `${trayState.title} — ${trayState.artist}` : 'Nota')
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: trayState.title ? `${trayState.title} — ${trayState.artist}`.slice(0, 60) : 'Nota', enabled: false },
    { type: 'separator' },
    { label: trayState.playing ? 'Pause' : 'Play', click: () => toRenderer('toggle') },
    { label: 'Next', click: () => toRenderer('next') },
    { label: 'Previous', click: () => toRenderer('prev') },
    { type: 'separator' },
    { label: 'Show Nota', click: showWindow },
    { label: 'Mini player', click: () => { if (!win) return; if (!win.isVisible()) win.show(); win.webContents.send('media', 'mini') } },
    { type: 'separator' },
    { label: 'Quit', click: () => { quitting = true; app.quit() } }
  ]))
}
function createTray(): void {
  if (tray || process.env['NOTA_SMOKE']) return
  try {
    tray = new Tray(nativeImage.createFromPath(iconPath()).resize({ width: 16, height: 16 }))
    tray.on('click', () => { if (win?.isVisible() && win.isFocused()) win.hide(); else showWindow() })
    updateTray()
  } catch { tray = null }
}

function setMini(on: boolean): void {
  if (!win) return
  if (on && !miniPrev) {
    miniPrev = { bounds: win.getBounds(), maximized: win.isMaximized() }
    if (miniPrev.maximized) win.unmaximize()
    win.setMinimumSize(380, 150)
    win.setMaximizable(false) // a stretched mini layout is a dead end; keep it a mini window
    win.setBounds({ width: 460, height: 160, x: Math.max(0, miniPrev.bounds.x + miniPrev.bounds.width - 480), y: miniPrev.bounds.y + 20 })
    win.setAlwaysOnTop(true, 'floating')
  } else if (!on && miniPrev) {
    win.setAlwaysOnTop(false)
    win.setMaximizable(true)
    win.setMinimumSize(900, 600)
    win.setBounds(miniPrev.bounds)
    if (miniPrev.maximized) win.maximize()
    miniPrev = null
  }
}

const sendLyricsState = (open: boolean): void => {
  if (win && !win.isDestroyed()) win.webContents.send('lyrics:window:state', open)
}

function toggleDesktopLyrics(): boolean {
  if (lyricsWin && !lyricsWin.isDestroyed()) {
    lyricsWin.close()
    return false
  }
  const wa = screen.getPrimaryDisplay().workArea
  const width = 680, height = 140
  lyricsWin = new BrowserWindow({
    width,
    height,
    x: Math.round(wa.x + (wa.width - width) / 2),
    y: Math.round(wa.y + wa.height - height - 30),
    minWidth: 360,
    minHeight: 90,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    backgroundMaterial: 'acrylic',
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: true,
    icon: iconPath(),
    webPreferences: { preload: join(__dirname, '../preload/index.js'), sandbox: false, backgroundThrottling: !process.env['NOTA_SMOKE'] }
  })
  lyricsWin.setAlwaysOnTop(true, 'floating')
  lyricsWin.on('closed', () => { lyricsWin = null; sendLyricsState(false) })
  if (process.env['ELECTRON_RENDERER_URL']) {
    const u = new URL(process.env['ELECTRON_RENDERER_URL'])
    u.searchParams.set('desktopLyrics', '1')
    lyricsWin.loadURL(u.toString())
  } else {
    lyricsWin.loadFile(join(__dirname, '../renderer/index.html'), { query: { desktopLyrics: '1' } })
  }
  sendLyricsState(true)
  return true
}

const winStatePath = (): string => join(app.getPath('userData'), 'window.json')

/** Atomic write (tmp + rename) so a crash mid-write can't leave a truncated store. */
let writeChain: Promise<unknown> = Promise.resolve()
/** Atomic write (tmp + rename), serialized: concurrent saves can no longer fight over one temp file. */
function writeAtomic(file: string, data: string): Promise<void> {
  const job = writeChain.then(async () => {
    await mkdir(app.getPath('userData'), { recursive: true })
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
    await writeFile(tmp, data)
    await rename(tmp, file)
  })
  writeChain = job.catch(() => {})
  return job
}

interface WinState { x?: number; y?: number; width: number; height: number; maximized?: boolean }
function loadWinState(): WinState {
  try {
    const s = JSON.parse(readFileSync(winStatePath(), 'utf8')) as WinState
    const visible = s.x != null && s.y != null && screen.getAllDisplays().some((d) => {
      const b = d.workArea
      return s.x! >= b.x - 50 && s.y! >= b.y - 50 && s.x! < b.x + b.width - 100 && s.y! < b.y + b.height - 100
    })
    return { width: Math.max(900, s.width), height: Math.max(600, s.height), maximized: s.maximized, ...(visible ? { x: s.x, y: s.y } : {}) }
  } catch { return { width: 1280, height: 820 } }
}
function saveWinState(): void {
  if (!win || win.isDestroyed()) return
  const b = win.isMaximized() ? (win.getNormalBounds()) : win.getBounds()
  try { mkdirSync(app.getPath('userData'), { recursive: true }); writeFileSync(winStatePath(), JSON.stringify({ ...b, maximized: win.isMaximized() })) } catch { /* best effort */ }
}

const storePath = (): string => join(app.getPath('userData'), 'store.json')

async function readStore(): Promise<Record<string, unknown>> {
  try {
    return JSON.parse(await readFile(storePath(), 'utf8'))
  } catch {
    return {}
  }
}

function createWindow(): void {
  const ws = loadWinState()
  win = new BrowserWindow({
    width: ws.width,
    height: ws.height,
    ...(ws.x != null && ws.y != null ? { x: ws.x, y: ws.y } : {}),
    minWidth: 900,
    minHeight: 600,
    icon: iconPath(),
    backgroundColor: '#00000000',
    backgroundMaterial: 'acrylic',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#ffffff', height: 40 },
    webPreferences: { preload: join(__dirname, '../preload/index.js'), sandbox: false, backgroundThrottling: !process.env['NOTA_SMOKE'] }
  })
  if (ws.maximized) win.maximize()
  win.on('close', (e) => {
    if (!miniPrev) saveWinState()
    if (!quitting && closeToTray && tray) {
      e.preventDefault(); win?.hide()
      // The window is gone, so an in-app toast would never be seen: use a Windows notification (once per session).
      if (!trayNotified && Notification.isSupported()) { trayNotified = true; new Notification({ title: 'Nota is still running', body: 'Music keeps playing from the system tray. Right-click the tray icon to quit.' }).show() }
    }
  })
  win.on('closed', () => {
    if (lyricsWin && !lyricsWin.isDestroyed()) lyricsWin.close()
    win = null
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternalSafe(url)
    return { action: 'deny' }
  })
  if (process.env['ELECTRON_RENDERER_URL']) win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  else win.loadFile(join(__dirname, '../renderer/index.html'))
}

app.whenReady().then(() => {
  // nota-file://<encoded absolute path> -> local file with real HTTP Range support (needed for seeking)
  protocol.handle('nota-file', (req) => {
    const p = decodeURIComponent(new URL(req.url).pathname.slice(1))
    return serveFile(p, req.headers.get('range'), MIME[extname(p).toLowerCase()] ?? 'application/octet-stream')
  })

  protocol.handle('nota-online', (req) => proxyStream(onlineIdFrom(req.url), req.headers.get('range')).catch((e) => { console.error('[nota-online]', String(e)); return new Response('error', { status: 502 }) }))

  ipcMain.on('online:cancel', (_e, keepId: string) => cancelResolves(String(keepId)))
  ipcMain.on('online:prefetch', (_e, videoId: string) => prefetchStream(videoId))
  const chartCache = new Map<number, { at: number; tracks: unknown }>()
  ipcMain.handle('charts:get', async (_e, genreId: number, force: boolean) => {
    const hit = chartCache.get(genreId)
    if (hit && !force && Date.now() - hit.at < 3 * 3600_000) return hit.tracks
    try {
      const tracks = await topCharts(genreId)
      chartCache.set(genreId, { at: Date.now(), tracks })
      return tracks
    } catch (e) {
      if (hit) return hit.tracks // a stale chart beats an error screen
      throw e
    }
  })
  ipcMain.handle('feedback:send', (_e, c: FeedbackCategory, m: string, contact: string) => sendFeedback(c, m, contact))
  ipcMain.handle('update:check', checkUpdate)
  ipcMain.on('open:external', (_e, url: string) => openExternalSafe(url))
  ipcMain.handle('app:privacyUrl', () => PRIVACY_URL)
  // Only audio files can be trashed / revealed from the renderer.
  const AUDIO = /[.](mp3|m4a|flac|ogg|opus|wav|aac|wma)$/i
  ipcMain.handle('file:trash', async (_e, p: string) => {
    if (typeof p !== 'string' || !AUDIO.test(p)) return false
    try { await shell.trashItem(p); return true } catch { return false }
  })
  ipcMain.on('file:reveal', (_e, p: string) => { if (typeof p === 'string' && AUDIO.test(p)) shell.showItemInFolder(p) })
  ipcMain.on('settings:tray', (_e, on: boolean) => { closeToTray = !!on })
  ipcMain.on('player:state', (_e, s: { title: string; artist: string; playing: boolean }) => {
    trayState.title = String(s.title ?? '').slice(0, 80); trayState.artist = String(s.artist ?? '').slice(0, 80); trayState.playing = !!s.playing
    updateTray()
  })
  ipcMain.on('window:mini', (_e, on: boolean) => setMini(!!on))
  ipcMain.handle('lyrics:window:toggle', () => toggleDesktopLyrics())
  ipcMain.handle('cache:stats', cacheStats)
  ipcMain.handle('cache:clear', async () => { await clearCache() })
  ipcMain.on('cache:limit', (_e, mb: number) => setCacheLimitMb(Number(mb) || 0))
  // GPL text + third-party notices, shown in Settings > About (shipped next to the app in resources/).
  ipcMain.handle('legal:get', async () => {
    const dir = app.isPackaged ? process.resourcesPath : app.getAppPath()
    const read = (f: string): Promise<string> => readFile(join(dir, f), 'utf8').catch(() => `(${f} not found)`)
    return { license: await read('LICENSE'), notices: await read('THIRD_PARTY_NOTICES.txt') }
  })
  ipcMain.handle('art:colors', (_e, url: string) => artColors(url))
  ipcMain.handle('translate:lines', (_e, lines: string[], language: string) => translateLines(lines, language))
  ipcMain.handle('translate:languages', () => TARGET_LANGUAGES)
  ipcMain.handle('keys:status', keyStatus)
  ipcMain.handle('keys:set', (_e, p: Provider, key: string | null) => setKey(p, key))
  // Transcription: tries the chosen provider first, then the other one if it is configured. Returns Enhanced LRC.
  ipcMain.handle('ai:transcribe', async (_e, fileUri: string, provider: Provider | 'hybrid', title: string, artist: string) => {
    const file = decodeURIComponent(new URL(fileUri).pathname.slice(1))
    const order: (Provider | 'hybrid')[] = provider === 'hybrid' ? ['hybrid', 'gemini', 'groq'] : provider === 'gemini' ? ['gemini', 'groq'] : ['groq', 'gemini']
    const status = await keyStatus()
    let lastErr: Error | null = null
    for (const p of order) {
      if (p === 'hybrid' ? !(status.gemini && status.groq) : !status[p]) continue
      try {
        const lrc = p === 'hybrid' ? await transcribeHybrid(file, title, artist) : p === 'gemini' ? await transcribeGemini(file, title, artist) : await transcribeGroq(file)
        const dir = join(app.getPath('documents'), 'Nota', 'Lyrics')
        await mkdir(dir, { recursive: true })
        await writeFile(join(dir, `${artist} - ${title}`.replace(/[<>:"/|?*]/g, '_') + '.lrc'), lrc)
        return { lrc, provider: p }
      } catch (e) { lastErr = e as Error; if (lastErr.message === 'INSTRUMENTAL') throw lastErr }
    }
    throw lastErr ?? new Error('NO_KEY')
  })
  ipcMain.handle('online:search', (_e, q: string) => searchOnline(q))
  ipcMain.handle('online:video', (_e, title: string, artist: string, durationMs: number) => resolveMusicVideo(title, artist, durationMs))
  ipcMain.handle('playlist:importUrl', (_e, url: string) => importPlaylistFromUrl(url))
  ipcMain.handle('online:download', async (e, videoId: string, location: 'app' | 'music') => {
    const dir = location === 'music' ? join(app.getPath('music'), 'Nota') : join(app.getPath('userData'), 'offline')
    const file = await downloadTrack(videoId, dir, (pct) => e.sender.send('online:progress', videoId, pct))
    return 'nota-file:///' + encodeURIComponent(file)
  })
  ipcMain.handle('file:delete', (_e, uri: string) => {
    const p = decodeURIComponent(new URL(uri).pathname.slice(1))
    return unlink(p).then(() => true, () => false)
  })

  ipcMain.handle('store:get', readStore)
  ipcMain.handle('store:set', async (_e, data: Record<string, unknown>) => {
    await writeAtomic(storePath(), JSON.stringify(data))
  })
  // Synchronous variant used on window unload so the last seconds of progress are not lost.
  ipcMain.on('store:setSync', (e, data: Record<string, unknown>) => {
    try { mkdirSync(app.getPath('userData'), { recursive: true }); writeFileSync(storePath() + '.tmp', JSON.stringify(data)); renameSync(storePath() + '.tmp', storePath()) } catch { /* best effort */ }
    e.returnValue = true
  })
  ipcMain.on('window:material', (_e, m: string) => {
    const ok = ['acrylic', 'mica', 'tabbed', 'none'].includes(m) ? (m as 'acrylic' | 'mica' | 'tabbed' | 'none') : 'acrylic'
    try { win?.setBackgroundMaterial(ok) } catch { /* needs Windows 11 22H2+ */ }
  })
  ipcMain.on('theme:light', (_e, light: boolean) => {
    try { win?.setTitleBarOverlay({ color: '#00000000', symbolColor: light ? '#111111' : '#ffffff', height: 40 }) } catch { /* not supported */ }
  })
  ipcMain.handle('library:pick', async () => {
    const r = await dialog.showOpenDialog({ properties: ['openDirectory', 'multiSelections'] })
    return r.canceled ? [] : r.filePaths
  })
  const libCache = (): string => join(app.getPath('userData'), 'library.json')
  ipcMain.handle('library:scan', (e, folders: string[], files: string[], hideShort: boolean) =>
    scanLibrary(folders, files ?? [], join(app.getPath('userData'), 'covers'), libCache(), hideShort, (n) => { if (!e.sender.isDestroyed()) e.sender.send('library:progress', n) })
  )
  ipcMain.handle('library:cached', (_e, folders: string[], files: string[], hideShort: boolean) => cachedTracks(folders, files ?? [], libCache(), hideShort))
  // Watch folders: the renderer rescans (incrementally) a moment after files appear, change or disappear.
  ipcMain.on('library:watch', (e, folders: string[]) => watchFolders(Array.isArray(folders) ? folders : [], () => { if (!e.sender.isDestroyed()) e.sender.send('library:changed') }))
  ipcMain.handle('paths:classify', (_e, paths: string[]) => classifyPaths(Array.isArray(paths) ? paths.filter((p) => typeof p === 'string') : []))
  // Playlists as .m3u8 files (import / export).
  ipcMain.handle('playlist:export', async (_e, name: string, items: M3uItem[]) => {
    const r = await dialog.showSaveDialog(win!, {
      defaultPath: join(app.getPath('music'), `${String(name).replace(/[<>:"/\\|?*]/g, '_') || 'Playlist'}.m3u8`),
      filters: [{ name: 'Playlist', extensions: ['m3u8', 'm3u'] }]
    })
    if (r.canceled || !r.filePath) return null
    await writeM3u(r.filePath, items)
    return r.filePath
  })
  // Online track from a playlist file entry (YouTube id or Nota chart id "q:artist - title").
  ipcMain.handle('online:track', (_e, oid: string, title: string, artist: string, durationMs: number) => {
    const id = String(oid)
    const yt = /^[\w-]{11}$/.test(id)
    return {
      id: onlineTrackId(id), uri: onlineUri(id), title: String(title || id.replace(/^q:/, '')), artist: String(artist || 'Unknown artist'),
      album: 'Online', durationMs: Math.max(0, +durationMs || 0), folder: 'Online', isOnline: true, onlineId: id,
      artworkUrl: yt ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null
    }
  })
  ipcMain.handle('playlist:import', async (_e, path?: string) => {
    let file = typeof path === 'string' && /[.]m3u8?$/i.test(path) ? path : null
    if (!file) {
      const r = await dialog.showOpenDialog(win!, { properties: ['openFile'], filters: [{ name: 'Playlist', extensions: ['m3u8', 'm3u'] }] })
      if (r.canceled || !r.filePaths[0]) return null
      file = r.filePaths[0]
    }
    return readM3u(file)
  })
  // Folders that no longer exist or can't be read (unplugged drive, deleted, renamed).
  ipcMain.handle('library:missing', async (_e, folders: string[]) => {
    const out: string[] = []
    for (const f of folders) { try { await readdir(f) } catch { out.push(f) } }
    return out
  })
  ipcMain.handle('file:read', (_e, p: string) => readFile(p, 'utf8').catch(() => null))
  ipcMain.handle('app:version', () => app.getVersion())

  createWindow()
  createTray()
  if (!process.env['NOTA_SMOKE']) void maybeUpdateYtDlp()
  warmup()
  if (process.env['NOTA_SMOKE']) runSmoke()

})

app.on('before-quit', () => { quitting = true })
app.on('window-all-closed', () => app.quit())

// QA harness: NOTA_SMOKE=<outDir> runs UI steps from NOTA_STEPS (JSON [{js, wait, shot}]) and saves screenshots.
async function runSmoke(): Promise<void> {
  const out = process.env['NOTA_SMOKE'] as string
  const steps: { js?: string; wait?: number; shot?: string; move?: [number, number]; click?: [number, number]; key?: string }[] = JSON.parse(process.env['NOTA_STEPS'] || '[]')
  const logs: string[] = []
  win!.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) logs.push(`[console ${level}] ${msg}`) })
  await new Promise<void>((r) => win!.webContents.once('did-finish-load', () => r()))
  // QA: NOTA_SIZE=WxH resizes the window (e.g. 900x600 to check the smallest layout).
  const sz = /^(\d+)x(\d+)$/.exec(process.env['NOTA_SIZE'] ?? '')
  if (sz) { win!.setMinimumSize(300, 200); win!.setSize(+sz[1], +sz[2]) }
  for (const s of steps) {
    // Real input events (trigger :hover / :focus-visible / click like a user; they bypass the OS drag-region hit test).
    const wc = win!.webContents
    if (s.move) wc.sendInputEvent({ type: 'mouseMove', x: s.move[0], y: s.move[1] })
    if (s.click) {
      wc.sendInputEvent({ type: 'mouseMove', x: s.click[0], y: s.click[1] })
      wc.sendInputEvent({ type: 'mouseDown', x: s.click[0], y: s.click[1], button: 'left', clickCount: 1 })
      wc.sendInputEvent({ type: 'mouseUp', x: s.click[0], y: s.click[1], button: 'left', clickCount: 1 })
    }
    if (s.key) { wc.sendInputEvent({ type: 'keyDown', keyCode: s.key }); wc.sendInputEvent({ type: 'keyUp', keyCode: s.key }) }
    if (s.js) { try { const r = await win!.webContents.executeJavaScript(s.js); if (r !== undefined) logs.push(`[js] ${JSON.stringify(r)}`) } catch (e) { logs.push(`[js error] ${e}`) } }
    await new Promise((r) => setTimeout(r, s.wait ?? 600))
    if (s.shot) await writeFile(join(out, s.shot), (await win!.webContents.capturePage()).toPNG())
  }
  await writeFile(join(out, 'log.txt'), logs.join('\n'))
  app.quit()
}
