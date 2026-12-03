import { create } from 'zustand'
import { Capacitor } from '@capacitor/core'
import { Geolocation, type Position } from '@capacitor/geolocation'
import { api } from './api'

// Live location while the app is open: the latest fix for new visits, and a ping to the server so the
// admin map shows where each team member is.

export type Fix = { lat: number; lng: number; accuracy: number; at: number }
type GeoState = { fix: Fix | null; status: 'idle' | 'asking' | 'on' | 'denied' | 'off' | 'error'; error: string }
export const useGeo = create<GeoState>(() => ({ fix: null, status: 'idle', error: '' }))

let watchId: string | null = null
let lastPing: { at: number; lat: number; lng: number } | null = null

const metres = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const r = Math.PI / 180
  const x = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2
  return 2 * 6371000 * Math.asin(Math.sqrt(x))
}

// Today's own route, kept on the phone (one day only) so the map can draw it even with no internet.
const ROUTE_KEY = 'bitechez-field-route'
const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10)
type LocalRoute = { day: string; pts: [number, number, number][] }
function readRoute(): LocalRoute {
  try {
    const r = JSON.parse(localStorage.getItem(ROUTE_KEY) ?? 'null') as LocalRoute | null
    return r && r.day === today() ? r : { day: today(), pts: [] }
  } catch {
    return { day: today(), pts: [] }
  }
}
export const useRoute = create<{ pts: [number, number, number][] }>(() => ({ pts: readRoute().pts }))
function addRoutePoint(fix: Fix) {
  const r = readRoute()
  const last = r.pts.at(-1)
  if (last && metres({ lat: last[0], lng: last[1] }, fix) < 20 && fix.at - last[2] < 120_000) return
  r.pts.push([Math.round(fix.lat * 1e6) / 1e6, Math.round(fix.lng * 1e6) / 1e6, fix.at])
  if (r.pts.length > 2000) r.pts.splice(0, r.pts.length - 2000)
  try {
    localStorage.setItem(ROUTE_KEY, JSON.stringify(r))
  } catch {
    /* storage full */
  }
  useRoute.setState({ pts: r.pts })
}

/** Battery level (0 to 100) where the phone shares it, so an admin can see who is about to go offline. */
let battery: number | null = null
const nav = navigator as Navigator & { getBattery?: () => Promise<{ level: number; addEventListener: (e: string, f: () => void) => void }> }
void nav.getBattery?.().then((b) => {
  battery = Math.round(b.level * 100)
  b.addEventListener('levelchange', () => (battery = Math.round(b.level * 100)))
}).catch(() => {})

function onFix(p: Position) {
  const fix = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy ?? 0), at: p.timestamp || Date.now() }
  useGeo.setState({ fix, status: 'on', error: '' })
  if (fix.accuracy < 100) addRoutePoint(fix)
  // Every 30 seconds, or sooner after walking 30 m: enough for a smooth route outline on the admin map.
  const due = !lastPing || Date.now() - lastPing.at > 30_000 || metres(lastPing, fix) > 30
  if (due && fix.accuracy < 1000) {
    lastPing = { at: Date.now(), lat: fix.lat, lng: fix.lng }
    const speed = p.coords.speed != null && p.coords.speed >= 0 ? Math.round(p.coords.speed * 3.6) : null
    void api('POST', '/ping', { lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy, speed, battery }).catch(() => {
      lastPing = null
    })
  }
}

const denied = (m: string) => /denied|permission/i.test(m)
// In a browser the fix is the site's location permission, not the phone's app settings.
const DENIED = Capacitor.isNativePlatform() ? 'Location permission is off.' : 'Location is blocked for this site. Tap the lock icon by the address bar and allow Location.'

export async function startTracking() {
  if (watchId) return
  useGeo.setState({ status: 'asking' })
  try {
    if (Capacitor.isNativePlatform()) {
      const p = await Geolocation.checkPermissions()
      if (p.location !== 'granted') {
        const r = await Geolocation.requestPermissions({ permissions: ['location'] })
        if (r.location !== 'granted') {
          useGeo.setState({ status: 'denied', error: 'Location permission is off. Allow it in Settings > Apps > BiteChez Field > Permissions.' })
          return
        }
      }
    }
    watchId = await Geolocation.watchPosition({ enableHighAccuracy: true, timeout: 20_000, maximumAge: 10_000 }, (pos, err) => {
      if (pos) onFix(pos)
      else if (err) {
        const m = String((err as { message?: string }).message ?? err)
        useGeo.setState({ status: denied(m) ? 'denied' : /disabled|location services/i.test(m) ? 'off' : 'error', error: denied(m) ? DENIED : 'Turn on location (GPS) on the phone.' })
      }
    })
  } catch (e) {
    const m = (e as Error).message ?? ''
    useGeo.setState({ status: denied(m) ? 'denied' : 'off', error: denied(m) ? DENIED : 'Turn on location (GPS) on the phone.' })
  }
}

export async function stopTracking() {
  if (watchId) await Geolocation.clearWatch({ id: watchId }).catch(() => {})
  watchId = null
}

/** A fresh, accurate fix for saving a visit (waits up to 15 s). */
export async function freshFix(): Promise<Fix | null> {
  try {
    const p = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 })
    onFix(p)
    return useGeo.getState().fix
  } catch {
    return useGeo.getState().fix
  }
}
