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

function onFix(p: Position) {
  const fix = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy ?? 0), at: p.timestamp || Date.now() }
  useGeo.setState({ fix, status: 'on', error: '' })
  const due = !lastPing || Date.now() - lastPing.at > 60_000 || metres(lastPing, fix) > 40
  if (due && fix.accuracy < 1000) {
    lastPing = { at: Date.now(), lat: fix.lat, lng: fix.lng }
    void api('POST', '/ping', { lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy }).catch(() => {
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
