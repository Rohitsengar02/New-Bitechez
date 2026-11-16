import { app, BrowserWindow, dialog, ipcMain, shell, screen } from 'electron'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { autoUpdater } from 'electron-updater'
import { backupTo } from './db'

// Everything that makes BiteChez behave like a counter appliance rather than a web page:
// one instance, starts with Windows, full-screen counter mode, remembers its window,
// recovers from crashes, backs itself up daily and keeps itself up to date.

export type DesktopPrefs = {
  launchAtLogin: boolean
  counterMode: boolean // full screen, no window chrome
  autoUpdate: boolean
  backupDaily: boolean
  backupKeep: number
  updateFeed?: string
  bounds?: { x: number; y: number; width: number; height: number; maximized: boolean }
}

const defaults: DesktopPrefs = { launchAtLogin: true, counterMode: false, autoUpdate: true, backupDaily: true, backupKeep: 14 }
const prefsFile = () => join(app.getPath('userData'), 'desktop.json')
let prefs: DesktopPrefs = defaults

export function loadPrefs(): DesktopPrefs {
  try {
    prefs = { ...defaults, ...JSON.parse(readFileSync(prefsFile(), 'utf8')) }
  } catch {
    prefs = { ...defaults }
  }
  return prefs
}

function savePrefs(patch: Partial<DesktopPrefs>) {
  prefs = { ...prefs, ...patch }
  try {
    writeFileSync(prefsFile(), JSON.stringify(prefs, null, 2))
  } catch {
    /* read-only profile: keep in memory */
  }
  return prefs
}

/** Returns false when another copy is already running (that copy is focused instead). */
export function claimSingleInstance(getWin: () => BrowserWindow | null): boolean {
  if (!app.requestSingleInstanceLock()) return false
  app.on('second-instance', () => {
    const w = getWin()
    if (!w) return
    if (w.isMinimized()) w.restore()
    w.show()
    w.focus()
  })
  return true
}

/** Restores the last window position if it is still on a connected screen. */
export function windowBounds() {
  const b = prefs.bounds
  if (!b) return { width: 1440, height: 900, maximized: true }
  const visible = screen.getAllDisplays().some((d) => {
    const a = d.workArea
    return b.x < a.x + a.width && b.x + b.width > a.x && b.y < a.y + a.height && b.y + b.height > a.y
  })
  return visible ? b : { width: b.width, height: b.height, maximized: b.maximized }
}

export function attachWindow(win: BrowserWindow) {
  if (prefs.counterMode) win.setFullScreen(true)

  let t: NodeJS.Timeout | undefined
  const remember = () => {
    clearTimeout(t)
    t = setTimeout(() => {
      if (win.isDestroyed() || win.isFullScreen()) return
      savePrefs({ bounds: { ...win.getNormalBounds(), maximized: win.isMaximized() } })
    }, 400)
  }
  win.on('resize', remember)
  win.on('move', remember)
  win.on('maximize', remember)
  win.on('unmaximize', remember)

  // A renderer crash should never leave a cashier staring at a blank window.
  let crashes = 0
  win.webContents.on('render-process-gone', (_e, d) => {
    if (d.reason === 'clean-exit') return
    crashes++
    if (crashes <= 3) setTimeout(() => !win.isDestroyed() && win.reload(), 800)
    else
      dialog
        .showMessageBox(win, { type: 'error', title: 'BiteChez POS', message: 'The screen stopped working several times.', detail: 'Your bills are saved. Restart BiteChez to continue.', buttons: ['Restart', 'Close'] })
        .then(({ response }) => (response === 0 ? (app.relaunch(), app.exit(0)) : app.exit(0)))
  })
  win.on('unresponsive', () => setTimeout(() => !win.isDestroyed() && win.webContents.isCrashed() && win.reload(), 5000))

  // F11 toggles full screen at any time.
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return
    if (input.key === 'F11') {
      e.preventDefault()
      win.setFullScreen(!win.isFullScreen())
    }
  })
}

function applyLaunchAtLogin() {
  if (process.platform === 'linux' || !app.isPackaged) return
  app.setLoginItemSettings({ openAtLogin: prefs.launchAtLogin, args: ['--autostart'] })
}

// ---------- backups ----------

const backupDir = () => join(app.getPath('documents'), 'BiteChez Backups')

function listBackups() {
  const dir = backupDir()
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((f) => /^bitechez-.*\.db$/.test(f))
    .map((f) => {
      const s = statSync(join(dir, f))
      return { name: f, size: s.size, at: s.mtimeMs }
    })
    .sort((a, b) => b.at - a.at)
}

export function backupNow(tag = 'manual') {
  const dir = backupDir()
  mkdirSync(dir, { recursive: true })
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')
  const file = join(dir, `bitechez-${stamp}-${tag}.db`)
  if (existsSync(file)) unlinkSync(file)
  backupTo(file)
  // keep the newest N
  for (const old of listBackups().slice(Math.max(1, prefs.backupKeep))) {
    try {
      unlinkSync(join(dir, old.name))
    } catch {
      /* in use: try next time */
    }
  }
  return { file, at: Date.now() }
}

function scheduleDailyBackup() {
  const run = () => {
    if (!prefs.backupDaily) return
    const today = new Date().toDateString()
    if (listBackups().some((b) => new Date(b.at).toDateString() === today)) return
    try {
      backupNow('daily')
    } catch (e) {
      console.error('[backup]', e)
    }
  }
  setTimeout(run, 60_000) // a minute after start, once the counter is busy with nothing else
  setInterval(run, 60 * 60_000)
}

// ---------- updates ----------

type UpdateState = { status: 'idle' | 'checking' | 'available' | 'none' | 'downloading' | 'ready' | 'error' | 'dev'; version?: string; percent?: number; error?: string; notes?: string }
let update: UpdateState = { status: app.isPackaged ? 'idle' : 'dev' }

function setupUpdater(send: (ch: string, d: unknown) => void) {
  const push = (u: UpdateState) => ((update = u), send('desktop:update', u))
  if (!app.isPackaged) return
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true // installs when the counter is closed for the night
  autoUpdater.on('checking-for-update', () => push({ status: 'checking' }))
  autoUpdater.on('update-available', (i) => push({ status: 'downloading', version: i.version, percent: 0, notes: typeof i.releaseNotes === 'string' ? i.releaseNotes : undefined }))
  autoUpdater.on('update-not-available', () => push({ status: 'none' }))
  autoUpdater.on('download-progress', (p) => push({ ...update, status: 'downloading', percent: Math.round(p.percent) }))
  autoUpdater.on('update-downloaded', (i) => push({ status: 'ready', version: i.version }))
  autoUpdater.on('error', (e) => push({ status: 'error', error: String(e?.message ?? e).slice(0, 200) }))
  // Releases come from the BiteChez server (Admin › App updates), which also handles rollback,
  // so an older version may be offered on purpose. electron-updater checks the SHA-512 before installing.
  autoUpdater.allowDowngrade = true
  if (prefs.updateFeed) setFeed(prefs.updateFeed)
  const check = () => prefs.autoUpdate && autoUpdater.checkForUpdates().catch(() => undefined)
  setTimeout(check, 30_000)
  setInterval(check, 4 * 60 * 60_000)
}

function setFeed(url: string) {
  autoUpdater.setFeedURL({ provider: 'generic', url, useMultipleRangeRequest: false })
}

// ---------- IPC ----------

const bool = (v: unknown) => {
  if (typeof v !== 'boolean') throw new Error('bad argument')
  return v
}

export function initDesktop(getWin: () => BrowserWindow | null) {
  const send = (ch: string, d: unknown) => getWin()?.webContents.send(ch, d)
  applyLaunchAtLogin()
  scheduleDailyBackup()
  setupUpdater(send)

  ipcMain.handle('desktop:info', () => ({
    version: app.getVersion(),
    electron: process.versions.electron,
    platform: process.platform,
    packaged: app.isPackaged,
    dataDir: app.getPath('userData'),
    backupDir: backupDir(),
    prefs: { ...prefs, bounds: undefined },
    update,
    backups: listBackups().slice(0, 5)
  }))
  ipcMain.handle('desktop:set', (_e, key: unknown, value: unknown) => {
    if (key === 'launchAtLogin') (savePrefs({ launchAtLogin: bool(value) }), applyLaunchAtLogin())
    else if (key === 'counterMode') {
      savePrefs({ counterMode: bool(value) })
      getWin()?.setFullScreen(prefs.counterMode)
    } else if (key === 'autoUpdate') savePrefs({ autoUpdate: bool(value) })
    else if (key === 'backupDaily') savePrefs({ backupDaily: bool(value) })
    else throw new Error('unknown setting')
    return { ...prefs, bounds: undefined }
  })
  ipcMain.handle('desktop:backup', () => backupNow('manual'))
  ipcMain.handle('desktop:open', (_e, which: unknown) => {
    if (which === 'backups') (mkdirSync(backupDir(), { recursive: true }), shell.openPath(backupDir()))
    else if (which === 'data') shell.openPath(app.getPath('userData'))
  })
  ipcMain.handle('desktop:check-update', async () => {
    if (!app.isPackaged) return update
    await autoUpdater.checkForUpdates().catch((e) => (update = { status: 'error', error: String(e?.message ?? e).slice(0, 200) }))
    return update
  })
  ipcMain.handle('desktop:install-update', () => {
    if (update.status !== 'ready') return false
    // A copy of the local database first, so the counter can go back if the new version misbehaves.
    try {
      backupNow('pre-update')
    } catch {
      /* the update still goes ahead; daily backups exist */
    }
    setImmediate(() => autoUpdater.quitAndInstall(false, true))
    return true
  })
  /** The BiteChez server's update feed for this outlet. Only http(s) addresses are taken. */
  ipcMain.handle('desktop:update-feed', (_e, url: unknown) => {
    if (typeof url !== 'string' || !/^https?:\/\/[^\s]+\/api\/desktop\/feed\/[\w-]+\/$/.test(url)) throw new Error('bad feed')
    if (prefs.updateFeed !== url) savePrefs({ updateFeed: url })
    if (app.isPackaged) setFeed(url)
    return true
  })
  ipcMain.handle('desktop:relaunch', () => (app.relaunch(), app.exit(0)))
}
