import { contextBridge, ipcRenderer } from 'electron'

// Only whitelisted calls cross into the renderer.
contextBridge.exposeInMainWorld('bitechez', {
  platform: process.platform,
  isDesktop: true,
  db: {
    get: (key: string) => ipcRenderer.invoke('db:get', key),
    set: (key: string, value: string) => ipcRenderer.invoke('db:set', key, value),
    del: (key: string) => ipcRenderer.invoke('db:del', key)
  },
  outbox: {
    add: (kind: string, payload: unknown) => ipcRenderer.invoke('outbox:add', kind, payload),
    pending: () => ipcRenderer.invoke('outbox:pending')
  },
  audit: {
    append: (staff: string, action: string, detail: string) => ipcRenderer.invoke('audit:append', staff, action, detail),
    verify: () => ipcRenderer.invoke('audit:verify')
  },
  print: () => ipcRenderer.invoke('print:silent'),
  printers: {
    scan: (extra?: string) => ipcRenderer.invoke('printers:scan', extra),
    probe: (host: string, port: number) => ipcRenderer.invoke('printers:probe', host, port),
    raw: (host: string, port: number, b64: string) => ipcRenderer.invoke('printers:raw', host, port, b64),
    system: () => ipcRenderer.invoke('printers:system'),
    winRaw: (printer: string, b64: string, doc?: string) => ipcRenderer.invoke('printers:winraw', printer, b64, doc),
    winRawStatus: (printer: string) => ipcRenderer.invoke('printers:winraw-status', printer),
    html: (device: string, html: string, width: number, height?: number) => ipcRenderer.invoke('printers:html', device, html, width, height),
    serialList: () => ipcRenderer.invoke('printers:serial-list'),
    serialWrite: (path: string, opts: unknown, b64: string) => ipcRenderer.invoke('printers:serial-write', path, opts, b64),
    serialStatus: (path: string, opts: unknown) => ipcRenderer.invoke('printers:serial-status', path, opts),
    serialDetect: (paths: string[]) => ipcRenderer.invoke('printers:serial-detect', paths),
    serialRelease: (path: string) => ipcRenderer.invoke('printers:serial-release', path),
    serialDiagnose: () => ipcRenderer.invoke('printers:serial-diagnose'),
    bridge: {
      info: () => ipcRenderer.invoke('bridge:info'),
      set: (on: boolean) => ipcRenderer.invoke('bridge:set', on),
      code: () => ipcRenderer.invoke('bridge:code'),
      forget: (id?: string) => ipcRenderer.invoke('bridge:forget', id),
      onChange: (cb: () => void) => {
        const h = () => cb()
        ipcRenderer.on('bridge:changed', h)
        return () => ipcRenderer.removeListener('bridge:changed', h)
      }
    },
    pick: (id: string) => ipcRenderer.invoke('printers:pick', id),
    onDevices: (cb: (d: unknown) => void) => {
      const h = (_e: unknown, d: unknown) => cb(d)
      ipcRenderer.on('printers:devices', h)
      return () => ipcRenderer.removeListener('printers:devices', h)
    }
  },
  desktop: {
    info: () => ipcRenderer.invoke('desktop:info'),
    set: (key: string, value: boolean) => ipcRenderer.invoke('desktop:set', key, value),
    backup: () => ipcRenderer.invoke('desktop:backup'),
    open: (which: 'backups' | 'data') => ipcRenderer.invoke('desktop:open', which),
    checkUpdate: () => ipcRenderer.invoke('desktop:check-update'),
    installUpdate: () => ipcRenderer.invoke('desktop:install-update'),
    setUpdateFeed: (url: string) => ipcRenderer.invoke('desktop:update-feed', url),
    relaunch: () => ipcRenderer.invoke('desktop:relaunch'),
    onUpdate: (cb: (u: unknown) => void) => {
      const h = (_e: unknown, u: unknown) => cb(u)
      ipcRenderer.on('desktop:update', h)
      return () => ipcRenderer.removeListener('desktop:update', h)
    }
  },
  qr: {
    onEvent: (cb: (e: unknown) => void) => ipcRenderer.on('qr:event', (_e, data) => cb(data)),
    pushMenu: (json: string) => ipcRenderer.send('qr:menu', json),
    pushStatus: (json: string) => ipcRenderer.send('qr:status', json),
    lanUrl: () => ipcRenderer.invoke('qr:lan-url')
  }
})
