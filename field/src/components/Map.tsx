import { useEffect, useRef } from 'react'
import L from 'leaflet'
import { STATUS, colorFor, type MapVisit, type TeamPin } from '../lib/api'
import { cn, initials, ago } from './ui'

// Free map: Leaflet with Google Maps tiles (no key). No API key, no billing. Pinch to zoom.

// Google Maps tiles: no API key. 'm' is the road map, 'y' is satellite with labels.
const TILE = (lyrs: string) => `https://mt{s}.google.com/vt/lyrs=${lyrs}&hl=en&gl=IN&x={x}&y={y}&z={z}`
const ATTR = 'Map data &copy; Google'
const INDIA: L.LatLngTuple = [22.5, 79]

const esc = (s: string | null | undefined) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const pin = (color: string) => L.divIcon({ className: 'bz-pin', html: `<span style="background:${color}"></span><i></i>`, iconSize: [26, 26], iconAnchor: [13, 30], popupAnchor: [0, -28] })
const person = (p: TeamPin) => {
  const stale = Date.now() - new Date(p.at).getTime() > 10 * 60_000
  return L.divIcon({ className: '', html: `<div class="bz-person ${stale ? 'stale' : 'live'}" style="background:${colorFor(p.id)};--c:${colorFor(p.id)}">${esc(initials(p.name))}</div>`, iconSize: [38, 38], iconAnchor: [19, 19], popupAnchor: [0, -18] })
}

/** A route outline: a white casing under the coloured line, so it reads on both the road map and satellite. */
export type RouteLine = { id: string; points: [number, number][]; color?: string; label?: string }

export type MapProps = {
  visits?: (Pick<MapVisit, 'id' | 'restoName' | 'lat' | 'lng' | 'status'> & Partial<MapVisit>)[]
  team?: TeamPin[]
  me?: { lat: number; lng: number; accuracy?: number } | null
  trail?: { lat: number; lng: number }[]
  routes?: RouteLine[]
  onVisit?: (id: string) => void
  onPerson?: (p: TeamPin) => void
  className?: string
  /** Re-fit the view when this changes (not on every live update). */
  fitKey?: string
  zoom?: number
}

export default function MapView({ visits = [], team = [], me, trail, routes = [], onVisit, onPerson, className, fitKey, zoom }: MapProps) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const layer = useRef<L.LayerGroup | null>(null)
  const meLayer = useRef<L.LayerGroup | null>(null)
  const fitted = useRef<string | undefined>(undefined)
  const cb = useRef({ onVisit, onPerson })
  cb.current = { onVisit, onPerson }

  useEffect(() => {
    if (!el.current) return
    const m = L.map(el.current, { zoomControl: false, attributionControl: true }).setView(INDIA, 5)
    const road = L.tileLayer(TILE('m'), { maxZoom: 21, subdomains: '0123', attribution: ATTR }).addTo(m)
    L.control.layers({ Map: road, Satellite: L.tileLayer(TILE('y'), { maxZoom: 21, subdomains: '0123', attribution: ATTR }) }, undefined, { position: 'bottomright' }).addTo(m)
    layer.current = L.layerGroup().addTo(m)
    meLayer.current = L.layerGroup().addTo(m)
    map.current = m
    // Container size can settle after an animation: re-measure.
    const ro = new ResizeObserver(() => m.invalidateSize())
    ro.observe(el.current)
    return () => {
      ro.disconnect()
      m.remove()
      map.current = null
    }
  }, [])

  useEffect(() => {
    const m = map.current, g = layer.current
    if (!m || !g) return
    g.clearLayers()
    const pts: L.LatLngTuple[] = []
    if (trail && trail.length > 1) {
      L.polyline(trail.map((p) => [p.lat, p.lng] as L.LatLngTuple), { color: '#0fb866', weight: 4, opacity: 0.75, dashArray: '1 8', lineCap: 'round' }).addTo(g)
      trail.forEach((p) => pts.push([p.lat, p.lng]))
    }
    for (const r of routes) {
      if (r.points.length < 2) continue
      const c = r.color ?? colorFor(r.id)
      L.polyline(r.points, { color: '#ffffff', weight: 10, opacity: 0.92, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(g)
      L.polyline(r.points, { color: c, weight: 5, opacity: 0.95, lineCap: 'round', lineJoin: 'round' }).bindTooltip(esc(r.label ?? ''), { sticky: true }).addTo(g)
      L.circleMarker(r.points[0], { radius: 5, color: '#ffffff', weight: 2, fillColor: c, fillOpacity: 1, interactive: false }).addTo(g)
      r.points.forEach((p) => pts.push(p))
    }
    for (const v of visits) {
      if (v.lat == null || v.lng == null) continue
      const mk = L.marker([v.lat, v.lng], { icon: pin(STATUS[v.status]?.dot ?? '#0fb866') }).addTo(g)
      const html = `<b>${esc(v.restoName)}</b>${v.ownerName ? `<br>${esc(v.ownerName)}` : ''}<br><span style="color:#66746f">${esc(STATUS[v.status]?.label)}${v.agentName ? ` · ${esc(v.agentName)}` : ''}</span>${cb.current.onVisit ? `<br><a href="#" data-visit="${v.id}" style="color:#059652;font-weight:700">Open visit ›</a>` : ''}`
      mk.bindPopup(html)
      mk.on('popupopen', (e) => {
        const a = (e.popup.getElement() as HTMLElement | undefined)?.querySelector('[data-visit]')
        a?.addEventListener('click', (ev) => (ev.preventDefault(), cb.current.onVisit?.(v.id)))
      })
      pts.push([v.lat, v.lng])
    }
    for (const p of team) {
      const mk = L.marker([p.lat, p.lng], { icon: person(p), zIndexOffset: 1000 }).addTo(g)
      mk.bindPopup(`<b>${esc(p.name)}</b><br><span style="color:#66746f">Seen ${esc(ago(p.at))}${p.acc ? ` · ±${Math.round(p.acc)} m` : ''}<br>${p.today} visit${p.today === 1 ? '' : 's'} today</span>${cb.current.onPerson ? `<br><a href="#" data-person style="color:#059652;font-weight:700">Today's route ›</a>` : ''}`)
      mk.on('popupopen', (e) => {
        const a = (e.popup.getElement() as HTMLElement | undefined)?.querySelector('[data-person]')
        a?.addEventListener('click', (ev) => (ev.preventDefault(), cb.current.onPerson?.(p)))
      })
      pts.push([p.lat, p.lng])
    }
    if (fitted.current !== fitKey || fitKey === undefined) {
      fitted.current = fitKey
      if (pts.length === 1) m.setView(pts[0], zoom ?? 16)
      else if (pts.length > 1) m.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: zoom ?? 16 })
      else if (me) m.setView([me.lat, me.lng], 15)
    }
  }, [visits, team, trail, routes, fitKey, zoom, me == null])

  useEffect(() => {
    const g = meLayer.current
    if (!g) return
    g.clearLayers()
    if (!me) return
    if (me.accuracy && me.accuracy < 2000) L.circle([me.lat, me.lng], { radius: me.accuracy, color: '#2563eb', weight: 1, fillOpacity: 0.08 }).addTo(g)
    L.marker([me.lat, me.lng], { icon: L.divIcon({ className: '', html: '<div class="bz-me"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }), interactive: false }).addTo(g)
  }, [me?.lat, me?.lng, me?.accuracy])

  return <div ref={el} className={cn('z-0 h-full w-full', className)} />
}

export const mapsLink = (lat: number, lng: number) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`
