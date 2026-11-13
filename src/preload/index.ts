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
  qr: {
    onEvent: (cb: (e: unknown) => void) => ipcRenderer.on('qr:event', (_e, data) => cb(data)),
    pushMenu: (json: string) => ipcRenderer.send('qr:menu', json),
    pushStatus: (json: string) => ipcRenderer.send('qr:status', json),
    lanUrl: () => ipcRenderer.invoke('qr:lan-url')
  }
})
