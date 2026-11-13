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
  desktop: {
    info: () => ipcRenderer.invoke('desktop:info'),
    set: (key: string, value: boolean) => ipcRenderer.invoke('desktop:set', key, value),
    backup: () => ipcRenderer.invoke('desktop:backup'),
    open: (which: 'backups' | 'data') => ipcRenderer.invoke('desktop:open', which),
    checkUpdate: () => ipcRenderer.invoke('desktop:check-update'),
    installUpdate: () => ipcRenderer.invoke('desktop:install-update'),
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
