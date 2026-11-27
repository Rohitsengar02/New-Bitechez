import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { join } from 'node:path'
import { openDb, kvGet, kvSet, kvDel, outboxAdd, outboxPending, auditAppend, auditVerify } from './db'
import { startLanServer, setMenu, setStatus, lanAddress, LAN_PORT } from './lan'
import { registerPrinterIpc, registerRawIpc, registerBridgeIpc, attachDeviceChooser } from './printers'
import { registerSerialIpc, releaseAllSerial } from './serial'
import { stopRawHelper } from './winraw'
import { loadPrefs, claimSingleInstance, windowBounds, attachWindow, initDesktop } from './desktop'

let win: BrowserWindow | null = null

// Warm window: create hidden, show on ready-to-show so staff never see a white flash.
function createWindow(): void {
  const b = windowBounds()
  win = new BrowserWindow({
    ...b,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    backgroundColor: '#f4f6f5',
    icon: join(__dirname, '../../build/icon.png'),
    title: 'BiteChez POS',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  win.once('ready-to-show', () => {
    if (b.maximized) win?.maximize()
    win?.show()
  })
  attachWindow(win)
  attachDeviceChooser(win)
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })

  if (process.env['ELECTRON_RENDERER_URL']) win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  else win.loadFile(join(__dirname, '../renderer/index.html'))
}

// Only these calls cross from the UI to the database. Arguments are type-checked here.
const str = (v: unknown, max = 5_000_000) => {
  if (typeof v !== 'string' || v.length > max) throw new Error('bad argument')
  return v
}

function registerIpc() {
  ipcMain.handle('db:get', (_e, key) => kvGet(str(key, 200)))
  ipcMain.handle('db:set', (_e, key, value) => kvSet(str(key, 200), str(value)))
  ipcMain.handle('db:del', (_e, key) => kvDel(str(key, 200)))
  ipcMain.handle('outbox:add', (_e, kind, payload) => outboxAdd(str(kind, 60), payload))
  ipcMain.handle('outbox:pending', () => outboxPending())
  ipcMain.handle('audit:append', (_e, staff, action, detail) => auditAppend(str(staff, 120), str(action, 120), str(detail, 2000)))
  ipcMain.handle('audit:verify', () => auditVerify())
  ipcMain.on('qr:menu', (_e, j) => setMenu(str(j)))
  ipcMain.on('qr:status', (_e, j) => setStatus(str(j)))
  ipcMain.handle('qr:lan-url', () => {
    const ip = lanAddress()
    return ip ? `http://${ip}:${LAN_PORT}/` : null
  })
  ipcMain.handle('print:silent', async () => {
    // Prints the current page (the renderer swaps in the bill/KOT layout first) without a dialog.
    if (!win) return false
    return new Promise<boolean>((resolve) => win!.webContents.print({ silent: true, printBackground: false }, (ok) => resolve(ok)))
  })
}

app.setAppUserModelId('com.bitechez.pos')
loadPrefs()
if (!claimSingleInstance(() => win)) app.quit()
else app.whenReady().then(() => {
  openDb()
  registerIpc()
  registerPrinterIpc(() => win)
  registerSerialIpc()
  registerRawIpc()
  registerBridgeIpc(() => win)
  app.on('before-quit', () => (void releaseAllSerial(), stopRawHelper()))
  initDesktop(() => win)
  createWindow()
  startLanServer(join(__dirname, '../renderer'), (e) => win?.webContents.send('qr:event', e))
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
