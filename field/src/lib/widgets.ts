import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { api, API_BASE } from './api'
import { useApp, type Route } from './store'

// The ten Android home-screen widgets. The app hands them a small JSON snapshot (and the sign-in token, so
// they can refresh on their own about every half hour). A tap on a widget opens the app on the right screen.

type WidgetsPlugin = {
  save(o: { data: string; token: string; base: string }): Promise<void>
  clear(): Promise<void>
  consumeRoute(): Promise<{ route: string | null }>
  pinWidget(o: { kind: string }): Promise<{ ok: boolean }>
  addListener(e: 'route', f: (d: { route: string }) => void): Promise<PluginListenerHandle>
}
const Native = registerPlugin<WidgetsPlugin>('FieldWidgets')
export const widgetsAvailable = () => Capacitor.getPlatform() === 'android'

let last = 0
/** Refreshes the widgets' data (at most once a minute unless forced). */
export async function syncWidgets(force = false) {
  if (!widgetsAvailable()) return
  const s = useApp.getState().session
  if (!s || s.agent.status !== 'active') return
  if (!force && Date.now() - last < 60_000) return
  last = Date.now()
  try {
    const data = await api('GET', '/widget')
    await Native.save({ data: JSON.stringify(data), token: s.token, base: API_BASE })
  } catch {
    last = 0
  }
}

export async function clearWidgets() {
  if (widgetsAvailable()) await Native.clear().catch(() => {})
}

/** Asks the launcher to place a widget (Android 8+ launchers that support it). */
export async function pinWidget(kind: string) {
  if (!widgetsAvailable()) return false
  return (await Native.pinWidget({ kind }).catch(() => ({ ok: false }))).ok
}

const ROUTES: Record<string, Route> = {
  'add-visit': { name: 'new' },
  home: { name: 'home' },
  visits: { name: 'visits' },
  due: { name: 'visits', filter: 'due' },
  hot: { name: 'visits', filter: 'hot' },
  map: { name: 'map' },
  team: { name: 'team' },
  leaderboard: { name: 'leaderboard' },
  nearby: { name: 'nearby' }
}

function open(route: string | null) {
  if (!route) return
  const app = useApp.getState()
  if (!app.session) return
  if (route.startsWith('visit:')) {
    app.tab({ name: 'home' })
    app.go({ name: 'visit', id: route.slice(6) })
    return
  }
  const r = ROUTES[route]
  if (!r) return
  if (['home', 'visits', 'map', 'team'].includes(r.name) && !('filter' in r && r.filter)) app.tab(r)
  else {
    app.tab({ name: 'home' })
    app.go(r)
  }
}

/** Opens the screen a widget asked for, now (cold start) and whenever another widget is tapped. */
export function listenWidgetTaps() {
  if (!widgetsAvailable()) return () => {}
  void Native.consumeRoute().then((r) => open(r.route)).catch(() => {})
  const sub = Native.addListener('route', (d) => open(d.route))
  return () => void sub.then((s) => s.remove())
}
