import { app, BrowserWindow, ipcMain, dialog, protocol, globalShortcut } from 'electron'
import { join, extname } from 'path'
import { createReadStream } from 'fs'
import { Readable } from 'stream'
import { readFile, writeFile, mkdir, stat, unlink } from 'fs/promises'
import { scanFolders } from './library'
import { translateLines, TARGET_LANGUAGES } from './translate'
import { sendFeedback, checkUpdate, openExternalSafe, PRIVACY_URL, type FeedbackCategory } from './web'
import { keyStatus, setKey, transcribeGemini, transcribeGroq, type Provider } from './ai'
import { searchOnline, proxyStream, downloadTrack, maybeUpdateYtDlp, prefetchStream, topCharts } from './online'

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

let win: BrowserWindow | null = null
const storePath = (): string => join(app.getPath('userData'), 'store.json')

async function readStore(): Promise<Record<string, unknown>> {
  try {
    return JSON.parse(await readFile(storePath(), 'utf8'))
  } catch {
    return {}
  }
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    icon: join(__dirname, '../../build/icon.png'),
    backgroundColor: '#00000000',
    backgroundMaterial: 'acrylic',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#ffffff', height: 40 },
    webPreferences: { preload: join(__dirname, '../preload/index.js'), sandbox: false, backgroundThrottling: !process.env['NOTA_SMOKE'] }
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
  protocol.handle('nota-file', async (req) => {
    const p = decodeURIComponent(new URL(req.url).pathname.slice(1))
    let size: number
    try { size = (await stat(p)).size } catch { return new Response('Not found', { status: 404 }) }
    const type = MIME[extname(p).toLowerCase()] ?? 'application/octet-stream'
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') ?? '')
    const headers: Record<string, string> = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Access-Control-Allow-Origin': '*' }
    if (!m || (m[1] === '' && m[2] === '')) {
      headers['Content-Length'] = String(size)
      return new Response(Readable.toWeb(createReadStream(p)) as ReadableStream, { status: 200, headers })
    }
    const start = m[1] === '' ? Math.max(0, size - +m[2]) : +m[1]
    const end = m[1] === '' || m[2] === '' ? size - 1 : Math.min(+m[2], size - 1)
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } })
    headers['Content-Range'] = `bytes ${start}-${end}/${size}`
    headers['Content-Length'] = String(end - start + 1)
    return new Response(Readable.toWeb(createReadStream(p, { start, end })) as ReadableStream, { status: 206, headers })
  })

  protocol.handle('nota-online', (req) => proxyStream(onlineIdFrom(req.url), req.headers.get('range')).catch(() => new Response('error', { status: 502 })))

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
  ipcMain.handle('translate:lines', (_e, lines: string[], language: string) => translateLines(lines, language))
  ipcMain.handle('translate:languages', () => TARGET_LANGUAGES)
  ipcMain.handle('keys:status', keyStatus)
  ipcMain.handle('keys:set', (_e, p: Provider, key: string | null) => setKey(p, key))
  // Transcription: tries the chosen provider first, then the other one if it is configured. Returns Enhanced LRC.
  ipcMain.handle('ai:transcribe', async (_e, fileUri: string, provider: Provider, title: string, artist: string) => {
    const file = decodeURIComponent(new URL(fileUri).pathname.slice(1))
    const order: Provider[] = provider === 'gemini' ? ['gemini', 'groq'] : ['groq', 'gemini']
    const status = await keyStatus()
    let lastErr: Error | null = null
    for (const p of order) {
      if (!status[p]) continue
      try {
        const lrc = p === 'gemini' ? await transcribeGemini(file, title, artist) : await transcribeGroq(file)
        const dir = join(app.getPath('documents'), 'Nota', 'Lyrics')
        await mkdir(dir, { recursive: true })
        await writeFile(join(dir, `${artist} - ${title}`.replace(/[<>:"/|?*]/g, '_') + '.lrc'), lrc)
        return { lrc, provider: p }
      } catch (e) { lastErr = e as Error; if (lastErr.message === 'INSTRUMENTAL') throw lastErr }
    }
    throw lastErr ?? new Error('NO_KEY')
  })
  ipcMain.handle('online:search', (_e, q: string) => searchOnline(q))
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
    await mkdir(app.getPath('userData'), { recursive: true })
    await writeFile(storePath(), JSON.stringify(data))
  })
  ipcMain.handle('library:pick', async () => {
    const r = await dialog.showOpenDialog({ properties: ['openDirectory', 'multiSelections'] })
    return r.canceled ? [] : r.filePaths
  })
  ipcMain.handle('library:scan', (_e, folders: string[], hideShort: boolean) =>
    scanFolders(folders, join(app.getPath('userData'), 'covers'), hideShort)
  )
  ipcMain.handle('file:read', (_e, p: string) => readFile(p, 'utf8').catch(() => null))
  ipcMain.handle('app:version', () => app.getVersion())

  createWindow()
  if (!process.env['NOTA_SMOKE']) void maybeUpdateYtDlp()
  if (process.env['NOTA_SMOKE']) runSmoke()

  const send = (cmd: string) => () => win?.webContents.send('media', cmd)
  globalShortcut.register('MediaPlayPause', send('toggle'))
  globalShortcut.register('MediaNextTrack', send('next'))
  globalShortcut.register('MediaPreviousTrack', send('prev'))
})

app.on('will-quit', () => globalShortcut.unregisterAll())
app.on('window-all-closed', () => app.quit())

// QA harness: NOTA_SMOKE=<outDir> runs UI steps from NOTA_STEPS (JSON [{js, wait, shot}]) and saves screenshots.
async function runSmoke(): Promise<void> {
  const out = process.env['NOTA_SMOKE'] as string
  const steps: { js?: string; wait?: number; shot?: string }[] = JSON.parse(process.env['NOTA_STEPS'] || '[]')
  const logs: string[] = []
  win!.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) logs.push(`[console ${level}] ${msg}`) })
  await new Promise<void>((r) => win!.webContents.once('did-finish-load', () => r()))
  for (const s of steps) {
    if (s.js) { try { const r = await win!.webContents.executeJavaScript(s.js); if (r !== undefined) logs.push(`[js] ${JSON.stringify(r)}`) } catch (e) { logs.push(`[js error] ${e}`) } }
    await new Promise((r) => setTimeout(r, s.wait ?? 600))
    if (s.shot) await writeFile(join(out, s.shot), (await win!.webContents.capturePage()).toPNG())
  }
  await writeFile(join(out, 'log.txt'), logs.join('\n'))
  app.quit()
}
