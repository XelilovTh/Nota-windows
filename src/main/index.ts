import { app, BrowserWindow, ipcMain, dialog, protocol, net, shell, globalShortcut } from 'electron'
import { join } from 'path'
import { pathToFileURL } from 'url'
import { readFile, writeFile, mkdir } from 'fs/promises'
import { scanFolders } from './library'

protocol.registerSchemesAsPrivileged([
  { scheme: 'nota-file', privileges: { stream: true, supportFetchAPI: true, bypassCSP: true } }
])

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
    backgroundColor: '#00000000',
    backgroundMaterial: 'acrylic',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#ffffff', height: 40 },
    webPreferences: { preload: join(__dirname, '../preload/index.js'), sandbox: false }
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })
  if (process.env['ELECTRON_RENDERER_URL']) win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  else win.loadFile(join(__dirname, '../renderer/index.html'))
}

app.whenReady().then(() => {
  // nota-file://<encoded absolute path> -> local file with Range support (seeking)
  protocol.handle('nota-file', (req) => {
    const p = decodeURIComponent(new URL(req.url).pathname.slice(1))
    return net.fetch(pathToFileURL(p).toString(), { headers: req.headers })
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

  const send = (cmd: string) => () => win?.webContents.send('media', cmd)
  globalShortcut.register('MediaPlayPause', send('toggle'))
  globalShortcut.register('MediaNextTrack', send('next'))
  globalShortcut.register('MediaPreviousTrack', send('prev'))
})

app.on('will-quit', () => globalShortcut.unregisterAll())
app.on('window-all-closed', () => app.quit())
