// Just enough browser for the stores to load under node (no Electron bridge, memory storage).
const mem = new Map<string, string>()
const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, String(v)), removeItem: (k: string) => void mem.delete(k), clear: () => mem.clear(), key: () => null, length: 0 }
const g = globalThis as Record<string, unknown>
g.window ??= globalThis
g.localStorage ??= storage
g.sessionStorage ??= storage
g.document ??= { documentElement: { style: { setProperty() {} } }, addEventListener() {}, visibilityState: 'visible' }
g.navigator ??= { onLine: true, userAgent: 'node' }
g.location ??= { hash: '', href: 'http://localhost/', origin: 'http://localhost', search: '' }
g.addEventListener ??= () => {}
