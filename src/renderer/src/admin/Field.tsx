import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { MapPin, Users, Store, Settings as Cog, Download, RotateCcw, QrCode, Unlink, Send, Check, Ban, Shield, ShieldOff, Sheet, Flame, CalendarClock, Trophy, Radio, Trash2, ExternalLink } from 'lucide-react'
import { Button, Modal, Field as FormField, inputCls, Badge, Toggle as Switch } from '@/components/ui'
import { cn } from '@/lib/format'
import { api, ApiError } from '@/lib/api'
import { useAdmin, can, act, date, rel, Status, Select, Pager, Loading, ErrorBox, PageHead, DataTable, SearchBox, useDebounced, qs } from './kit'

// Super-admin view of BiteChez Field (the sales team's Android app): team map, visits, team, WhatsApp and Google Sheet.
// It calls the same /api/field routes as the app, with the admin token.

async function fapi<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  const s = useAdmin.getState().session
  try {
    return await api<T>(method, `/api/field${path}`, { token: s?.token, body, timeoutMs: 60_000 })
  } catch (e) {
    if (e instanceof ApiError && e.status === 401 && s) useAdmin.getState().setSession(null)
    throw e
  }
}
function useF<T>(path: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const [n, setN] = useState(0)
  useEffect(() => {
    if (!path) return
    let alive = true
    fapi<T>('GET', path).then((d) => alive && (setData(d), setError('')), (e) => alive && setError(e instanceof Error ? e.message : 'Failed to load'))
    return () => void (alive = false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, n, ...deps])
  return { data, error, reload: () => setN((x) => x + 1) }
}

type St = 'new' | 'follow_up' | 'demo' | 'won' | 'lost'
const STATUS: Record<St, { label: string; dot: string; tone: 'blue' | 'amber' | 'violet' | 'green' | 'gray' }> = {
  new: { label: 'New lead', dot: '#0ea5e9', tone: 'blue' },
  follow_up: { label: 'Follow up', dot: '#f99307', tone: 'amber' },
  demo: { label: 'Demo', dot: '#8b5cf6', tone: 'violet' },
  won: { label: 'Won', dot: '#0fb866', tone: 'green' },
  lost: { label: 'Lost', dot: '#8a9893', tone: 'gray' }
}
type Visit = {
  id: string; agentId: string; agentName: string; agentMobile: string | null; restoName: string; businessType: string | null; ownerName: string | null; ownerMobile: string | null
  contactName: string | null; contactMobile: string | null; contactRole: string | null; extraNumbers: string[]; email: string | null; city: string | null; address: string | null; outlets: number | null
  billingSoftware: string | null; hasSubscription: boolean | null; subscriptionPlan: string | null; subscriptionCost: number | null; subscriptionRenewal: string | null
  interest: 'hot' | 'warm' | 'cold' | null; status: St; followUpAt: string | null; notes: string | null; lat: number | null; lng: number | null; accuracy: number | null; waRequested: boolean; visitedAt: string
}
type Pin = { id: string; restoName: string; ownerName: string | null; status: St; lat: number; lng: number; visitedAt: string; agentName: string }
type Person = { id: string; name: string; mobile: string | null; lat: number; lng: number; acc: number | null; at: string; today: number }
type Member = { id: string; name: string; email: string; mobile: string | null; role: 'agent' | 'admin'; status: 'pending' | 'active' | 'blocked'; superAdmin: boolean; lastSeen: string | null; locAt: string | null; visits: number; today: number; won: number; createdAt: string }

// ---------------------------------------------------------------- map
const esc = (s: string | null | undefined) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const COLORS = ['#0fb866', '#f99307', '#2563eb', '#db2777', '#7c3aed', '#0891b2', '#ca8a04', '#dc2626']
const colorFor = (id: string) => COLORS[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length]
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('')

function FieldMap({ pins = [], people = [], trail, onPin, onPerson, fitKey, className }: { pins?: Pin[]; people?: Person[]; trail?: { lat: number; lng: number }[]; onPin?: (id: string) => void; onPerson?: (p: Person) => void; fitKey?: string; className?: string }) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const layer = useRef<L.LayerGroup | null>(null)
  const fitted = useRef<string | undefined>('x')
  const cb = useRef({ onPin, onPerson })
  cb.current = { onPin, onPerson }
  useEffect(() => {
    const m = L.map(el.current!, { zoomControl: true }).setView([22.5, 79], 5)
    // CARTO's free OpenStreetMap basemap: the OSM servers refuse map apps (and pages that send no referrer).
    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', { maxZoom: 20, subdomains: 'abcd', attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>' }).addTo(m)
    layer.current = L.layerGroup().addTo(m)
    map.current = m
    const ro = new ResizeObserver(() => m.invalidateSize())
    ro.observe(el.current!)
    return () => {
      ro.disconnect()
      m.remove()
    }
  }, [])
  useEffect(() => {
    const m = map.current!, g = layer.current!
    g.clearLayers()
    const pts: L.LatLngTuple[] = []
    if (trail && trail.length > 1) {
      L.polyline(trail.map((p) => [p.lat, p.lng] as L.LatLngTuple), { color: '#0fb866', weight: 4, opacity: 0.8, dashArray: '1 8', lineCap: 'round' }).addTo(g)
      trail.forEach((p) => pts.push([p.lat, p.lng]))
    }
    for (const v of pins) {
      const icon = L.divIcon({ className: '', html: `<div style="width:22px;height:22px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:${STATUS[v.status]?.dot};border:3px solid #fff;box-shadow:0 3px 8px rgb(0 0 0/.25)"></div>`, iconSize: [22, 22], iconAnchor: [11, 26], popupAnchor: [0, -24] })
      const mk = L.marker([v.lat, v.lng], { icon }).addTo(g)
      mk.bindPopup(`<b>${esc(v.restoName)}</b>${v.ownerName ? `<br>${esc(v.ownerName)}` : ''}<br><span style="color:#66746f">${esc(STATUS[v.status]?.label)} · ${esc(v.agentName)} · ${esc(date(v.visitedAt))}</span><br><a href="#" data-pin style="color:#059652;font-weight:700">Open visit ›</a>`)
      mk.on('popupopen', (e) => (e.popup.getElement() as HTMLElement | undefined)?.querySelector('[data-pin]')?.addEventListener('click', (ev) => (ev.preventDefault(), cb.current.onPin?.(v.id))))
      pts.push([v.lat, v.lng])
    }
    for (const p of people) {
      const stale = Date.now() - new Date(p.at).getTime() > 30 * 60_000
      const icon = L.divIcon({ className: '', html: `<div style="display:grid;place-items:center;width:36px;height:36px;border-radius:50%;background:${colorFor(p.id)};color:#fff;font:800 12px sans-serif;border:3px solid #fff;box-shadow:0 6px 14px rgb(0 0 0/.25);${stale ? 'filter:grayscale(1);opacity:.8' : ''}">${esc(initials(p.name))}</div>`, iconSize: [36, 36], iconAnchor: [18, 18], popupAnchor: [0, -16] })
      const mk = L.marker([p.lat, p.lng], { icon, zIndexOffset: 1000 }).addTo(g)
      mk.bindPopup(`<b>${esc(p.name)}</b><br><span style="color:#66746f">Seen ${esc(rel(p.at))}${p.acc ? ` · ±${Math.round(p.acc)} m` : ''}<br>${p.today} visit${p.today === 1 ? '' : 's'} today</span><br><a href="#" data-person style="color:#059652;font-weight:700">Route today ›</a>`)
      mk.on('popupopen', (e) => (e.popup.getElement() as HTMLElement | undefined)?.querySelector('[data-person]')?.addEventListener('click', (ev) => (ev.preventDefault(), cb.current.onPerson?.(p))))
      pts.push([p.lat, p.lng])
    }
    if (fitted.current !== fitKey) {
      fitted.current = fitKey
      if (pts.length === 1) m.setView(pts[0], 16)
      else if (pts.length) m.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 16 })
    }
  }, [pins, people, trail, fitKey])
  return <div ref={el} className={cn('z-0 h-full w-full', className)} />
}

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm font-semibold">{label}</span>
      <Switch on={on} onChange={onChange} label={label} />
    </div>
  )
}

const mapsLink = (lat: number, lng: number) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`

// ---------------------------------------------------------------- page
type Tab = 'map' | 'visits' | 'team' | 'settings'
export default function FieldPage() {
  const [tab, setTab] = useState<Tab>('map')
  const [visit, setVisit] = useState<string | null>(null)
  const [member, setMember] = useState<{ id: string; name: string } | null>(null)
  const stats = useF<{ today: number; week: number; month: number; total: number; hot: number; won: number; due: number; team: { active: number; pending: number; live: number } | null }>('/stats', [tab])
  const s = stats.data
  const tiles = [
    { l: 'Visits today', v: s?.today, i: MapPin, c: 'text-brand-600' },
    { l: 'This month', v: s?.month, i: Store, c: 'text-ink-500' },
    { l: 'Hot leads', v: s?.hot, i: Flame, c: 'text-rose-500' },
    { l: 'Follow-ups due', v: s?.due, i: CalendarClock, c: 'text-saffron-500' },
    { l: 'Won', v: s?.won, i: Trophy, c: 'text-brand-600' },
    { l: 'Team live now', v: s?.team ? `${s.team.live}/${s.team.active}` : undefined, i: Radio, c: 'text-blue-600' }
  ]
  return (
    <>
      <PageHead title="Field sales" sub="Restaurant visits from the BiteChez Field Android app, live team locations, WhatsApp intros and the Google Sheet." />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {tiles.map((t) => (
          <div key={t.l} className="card p-4">
            <t.i size={17} className={t.c} />
            <div className="mt-2 text-2xl font-extrabold tabular-nums">{t.v ?? '–'}</div>
            <div className="text-xs font-semibold text-ink-400">{t.l}</div>
          </div>
        ))}
      </div>
      {s?.team?.pending ? <button onClick={() => setTab('team')} className="mt-3 w-full rounded-2xl bg-saffron-50 px-4 py-3 text-left text-sm font-semibold text-saffron-800 ring-1 ring-saffron-100">{s.team.pending} new team account{s.team.pending > 1 ? 's are' : ' is'} waiting for approval ›</button> : null}
      <div className="mt-5 flex gap-1 overflow-x-auto rounded-xl bg-white p-1 ring-1 ring-ink-100">
        {([['map', 'Live map', MapPin], ['visits', 'Visits', Store], ['team', 'Team', Users], ['settings', 'WhatsApp & Sheet', Cog]] as const).map(([k, l, I]) => (
          <button key={k} onClick={() => setTab(k)} className={cn('flex flex-1 shrink-0 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-bold whitespace-nowrap', tab === k ? 'bg-brand-50 text-brand-700' : 'text-ink-500')}><I size={15} />{l}</button>
        ))}
      </div>
      <div className="mt-4">
        {tab === 'map' && <MapTab onVisit={setVisit} onPerson={(p) => setMember({ id: p.id, name: p.name })} />}
        {tab === 'visits' && <VisitsTab onVisit={setVisit} />}
        {tab === 'team' && <TeamTab onMember={(m) => setMember({ id: m.id, name: m.name })} onChange={stats.reload} />}
        {tab === 'settings' && <SettingsTab />}
      </div>
      {visit && <VisitModal id={visit} onClose={() => setVisit(null)} />}
      {member && <RouteModal id={member.id} name={member.name} onClose={() => setMember(null)} onVisit={setVisit} />}
    </>
  )
}

function MapTab({ onVisit, onPerson }: { onVisit: (id: string) => void; onPerson: (p: Person) => void }) {
  const [days, setDays] = useState('30')
  const [layer, setLayer] = useState('both')
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 30_000)
    return () => clearInterval(t)
  }, [])
  const { data, error } = useF<{ visits: Pin[]; team: Person[] }>(`/map?days=${days}`, [tick])
  const pins = layer === 'team' ? [] : data?.visits ?? []
  const people = layer === 'visits' ? [] : data?.team ?? []
  return (
    <>
      <div className="mb-3 flex flex-wrap gap-2">
        <Select label="Period" value={days} onChange={setDays} options={[['1', 'Today'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['365', 'Last year']]} />
        <Select label="Show" value={layer} onChange={setLayer} options={[['both', 'Team and visits'], ['team', 'Team only'], ['visits', 'Visits only']]} />
        <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-ink-500">
          {Object.values(STATUS).map((s) => <span key={s.label} className="flex items-center gap-1"><span className="size-2.5 rounded-full" style={{ background: s.dot }} />{s.label}</span>)}
        </div>
      </div>
      {error && <ErrorBox msg={error} />}
      <div className="card h-[62vh] min-h-96 overflow-hidden">
        <FieldMap pins={pins} people={people} fitKey={`${days}-${layer}`} onPin={onVisit} onPerson={onPerson} />
      </div>
      <p className="mt-2 text-xs text-ink-400">Team pins show the last place each person had the app open (refreshes every 30 s). Grey pins are older than 30 minutes. Click a person for their route.</p>
    </>
  )
}

const csvCell = (v: unknown) => {
  const s = v == null ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function VisitsTab({ onVisit }: { onVisit: (id: string) => void }) {
  const [q, setQ] = useState('')
  const dq = useDebounced(q)
  const [status, setStatus] = useState('')
  const [interest, setInterest] = useState('')
  const [agent, setAgent] = useState('')
  const [page, setPage] = useState(1)
  const team = useF<{ rows: Member[] }>('/team')
  useEffect(() => setPage(1), [dq, status, interest, agent])
  const filters = { q: dq, status: status === 'due' ? undefined : status, due: status === 'due' ? 'true' : undefined, interest, agent }
  const { data, error, reload } = useF<{ total: number; rows: Visit[] }>(`/visits${qs({ ...filters, page, pageSize: 30 })}`)
  const exportCsv = async () => {
    const r = await fapi<{ rows: Visit[] }>('GET', `/visits${qs({ ...filters, pageSize: 2000 })}`)
    const head = ['Date', 'Team member', 'Restaurant', 'Type', 'Owner', 'Owner mobile', 'Contact', 'Contact mobile', 'Other numbers', 'City', 'Address', 'Billing software', 'Had subscription', 'Plan', 'Cost', 'Interest', 'Status', 'Follow-up', 'Notes', 'Latitude', 'Longitude', 'Map']
    const lines = r.rows.map((v) => [new Date(v.visitedAt).toLocaleString('en-IN'), v.agentName, v.restoName, v.businessType, v.ownerName, v.ownerMobile, v.contactName, v.contactMobile, v.extraNumbers.join(' '), v.city, v.address, v.billingSoftware, v.hasSubscription == null ? '' : v.hasSubscription ? 'Yes' : 'No', v.subscriptionPlan, v.subscriptionCost, v.interest, STATUS[v.status].label, v.followUpAt, v.notes, v.lat, v.lng, v.lat != null ? mapsLink(v.lat, v.lng!) : ''].map(csvCell).join(','))
    const blob = new Blob(['﻿' + [head.join(','), ...lines].join('\n')], { type: 'text/csv' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `bitechez-field-visits-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <SearchBox value={q} onChange={setQ} placeholder="Restaurant, owner, number, city" />
        <Select label="Status" value={status} onChange={setStatus} options={[['', 'All statuses'], ['due', 'Follow-ups due'], ...Object.entries(STATUS).map(([k, s]) => [k, s.label] as [string, string])]} />
        <Select label="Interest" value={interest} onChange={setInterest} options={[['', 'Any interest'], ['hot', 'Hot'], ['warm', 'Warm'], ['cold', 'Cold']]} />
        <Select label="Team member" value={agent} onChange={setAgent} options={[['', 'Whole team'], ...(team.data?.rows ?? []).map((m) => [m.id, m.name] as [string, string])]} />
        <Button size="md" onClick={reload}><RotateCcw size={14} /> Refresh</Button>
        <Button size="md" onClick={() => void act(exportCsv, 'Downloaded')}><Download size={14} /> CSV</Button>
      </div>
      {error && <div className="mt-2"><ErrorBox msg={error} retry={reload} /></div>}
      <div className="card mt-3 overflow-hidden">
        {!data ? <Loading /> : (
          <DataTable rows={data.rows} keyOf={(v) => v.id} onRow={(v) => onVisit(v.id)} empty="No visits yet. They appear here as soon as the team saves them in the Field app." cols={[
            { h: 'Restaurant', cell: (v) => <div><div className="font-bold">{v.restoName}</div><div className="text-xs text-ink-400">{[v.businessType, v.city].filter(Boolean).join(' · ')}</div></div> },
            { h: 'Owner', cell: (v) => <div><div className="font-semibold">{v.ownerName ?? '—'}</div><div className="text-xs text-ink-500">{v.ownerMobile ? `+91 ${v.ownerMobile}` : v.contactMobile ? `+91 ${v.contactMobile}` : ''}</div></div> },
            { h: 'Billing today', cell: (v) => <div className="text-xs"><div className="font-semibold">{v.billingSoftware ?? '—'}</div>{v.hasSubscription && <div className="text-ink-400">{v.subscriptionCost ? `₹${v.subscriptionCost.toLocaleString('en-IN')}/yr` : 'Paid'}</div>}</div>, mobile: false },
            { h: 'Lead', cell: (v) => <div className="flex flex-wrap gap-1"><Badge tone={STATUS[v.status].tone as never} dot>{STATUS[v.status].label}</Badge>{v.interest && <Badge tone={v.interest === 'hot' ? 'red' : v.interest === 'warm' ? 'amber' : 'gray'}>{v.interest}</Badge>}</div> },
            { h: 'By', cell: (v) => v.agentName },
            { h: 'When', cell: (v) => <span title={date(v.visitedAt, true)}>{rel(v.visitedAt)}</span> },
            { h: 'Map', cell: (v) => v.lat != null && <a onClick={(e) => e.stopPropagation()} href={mapsLink(v.lat, v.lng!)} target="_blank" rel="noreferrer" className="text-brand-600"><MapPin size={16} /></a>, mobile: false }
          ]} />
        )}
        {data && <Pager page={page} pageSize={30} total={data.total} onPage={setPage} />}
      </div>
    </>
  )
}

function VisitModal({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, error, reload } = useF<{ visit: Visit; whatsapp: { to_phone: string; status: string; error: string | null; created_at: string }[] }>(`/visits/${id}`)
  const v = data?.visit
  const mgr = can('manager')
  return (
    <Modal open onClose={onClose} wide title={v?.restoName ?? 'Visit'}>
      {error ? <ErrorBox msg={error} /> : !v ? <Loading /> : (
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            {v.lat != null && v.lng != null ? (
              <div className="h-64 overflow-hidden rounded-2xl ring-1 ring-ink-100"><FieldMap pins={[{ id: v.id, restoName: v.restoName, ownerName: v.ownerName, status: v.status, lat: v.lat, lng: v.lng, visitedAt: v.visitedAt, agentName: v.agentName }]} fitKey={v.id} /></div>
            ) : <div className="grid h-40 place-items-center rounded-2xl bg-ink-50 text-sm text-ink-400">No location saved</div>}
            {v.lat != null && <a href={mapsLink(v.lat, v.lng!)} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm font-bold text-brand-600">{v.lat.toFixed(5)}, {v.lng!.toFixed(5)}{v.accuracy ? ` (±${Math.round(v.accuracy)} m)` : ''} <ExternalLink size={13} /></a>}
            <div className="mt-4 text-xs font-bold text-ink-400 uppercase">WhatsApp</div>
            {data!.whatsapp.length === 0 ? <div className="text-sm text-ink-500">No message sent.</div> : data!.whatsapp.map((m, i) => (
              <div key={i} className="mt-1 flex items-center gap-2 text-sm"><Status s={m.status} /><b>+{m.to_phone}</b><span className="truncate text-xs text-ink-400">{m.error ?? rel(m.created_at)}</span></div>
            ))}
            {mgr && <Button size="sm" className="mt-2" onClick={async () => (await act(() => fapi('POST', `/visits/${id}/whatsapp`, {}), 'WhatsApp queued')) && reload()}><Send size={13} /> Send intro again</Button>}
          </div>
          <div className="space-y-2 text-sm">
            <div className="flex flex-wrap gap-1"><Badge tone={STATUS[v.status].tone as never} dot>{STATUS[v.status].label}</Badge>{v.interest && <Badge>{v.interest} lead</Badge>}</div>
            {([
              ['Visited', `${date(v.visitedAt, true)} by ${v.agentName}${v.agentMobile ? ` (+91 ${v.agentMobile})` : ''}`],
              ['Type', [v.businessType, v.outlets ? `${v.outlets} outlets` : null].filter(Boolean).join(' · ')],
              ['Owner', [v.ownerName, v.ownerMobile && `+91 ${v.ownerMobile}`].filter(Boolean).join(' · ')],
              ['Contact', [v.contactName, v.contactRole, v.contactMobile && `+91 ${v.contactMobile}`].filter(Boolean).join(' · ')],
              ['Other numbers', v.extraNumbers.map((n) => `+91 ${n}`).join(', ')],
              ['Email', v.email],
              ['Address', [v.address, v.city].filter(Boolean).join(', ')],
              ['Billing software', v.billingSoftware],
              ['Subscription', v.hasSubscription == null ? '' : v.hasSubscription ? [v.subscriptionPlan, v.subscriptionCost && `₹${v.subscriptionCost.toLocaleString('en-IN')}/yr`, v.subscriptionRenewal && `renews ${v.subscriptionRenewal}`].filter(Boolean).join(' · ') || 'Yes' : 'None'],
              ['Follow-up', v.followUpAt],
              ['Notes', v.notes]
            ] as [string, string | null][]).filter(([, x]) => x).map(([k, x]) => (
              <div key={k}><div className="text-[11px] font-bold text-ink-400 uppercase">{k}</div><div className="whitespace-pre-wrap">{x}</div></div>
            ))}
            {mgr && (
              <div className="flex flex-wrap gap-2 pt-2">
                <select aria-label="Status" value={v.status} onChange={async (e) => (await act(() => fapi('PATCH', `/visits/${id}`, { status: e.target.value }), 'Status updated')) && reload()} className="h-9 rounded-xl bg-white px-2 text-sm font-semibold ring-1 ring-ink-200">
                  {Object.entries(STATUS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
                </select>
                <Button size="sm" tone="danger" onClick={async () => { if (confirm(`Delete the visit to ${v.restoName}?`) && (await act(() => fapi('DELETE', `/visits/${id}`), 'Deleted'))) onClose() }}><Trash2 size={13} /> Delete</Button>
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  )
}

function RouteModal({ id, name, onClose, onVisit }: { id: string; name: string; onClose: () => void; onVisit: (id: string) => void }) {
  const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10)
  const [day, setDay] = useState(today)
  const { data } = useF<{ points: { lat: number; lng: number; at: string }[]; visits: Pin[] }>(`/team/${id}/trail?date=${day}`)
  const pins = useMemo(() => (data?.visits ?? []).map((v) => ({ ...v, agentName: name })), [data, name])
  return (
    <Modal open onClose={onClose} wide title={`${name} · route`}>
      <div className="mb-3 flex items-center gap-3">
        <input type="date" value={day} max={today} onChange={(e) => setDay(e.target.value || today)} className={cn(inputCls, 'w-44')} />
        <span className="text-sm text-ink-500">{data ? `${data.visits.length} visits · ${data.points.length} location points` : ''}</span>
      </div>
      <div className="h-[55vh] overflow-hidden rounded-2xl ring-1 ring-ink-100">
        {data ? <FieldMap trail={data.points} pins={pins} fitKey={day} onPin={(v) => (onClose(), onVisit(v))} /> : <Loading />}
      </div>
    </Modal>
  )
}

function TeamTab({ onMember, onChange }: { onMember: (m: Member) => void; onChange: () => void }) {
  const { data, error, reload } = useF<{ rows: Member[] }>('/team')
  const mgr = can('manager')
  const patch = async (m: Member, body: Record<string, string>, ok: string) => {
    if (await act(() => fapi('PATCH', `/team/${m.id}`, body), ok)) (reload(), onChange())
  }
  if (error) return <ErrorBox msg={error} retry={reload} />
  if (!data) return <Loading />
  return (
    <div className="card overflow-hidden">
      <DataTable rows={data.rows} keyOf={(m) => m.id} onRow={onMember} empty="No one has signed up yet. Share the Field APK with your team; they create an account in the app." cols={[
        { h: 'Name', cell: (m) => <div><div className="flex items-center gap-1.5 font-bold">{m.name}{m.role === 'admin' && <Badge tone="gray">Admin</Badge>}</div><div className="text-xs text-ink-400">{m.email}{m.mobile ? ` · +91 ${m.mobile}` : ''}</div></div> },
        { h: 'Access', cell: (m) => <Status s={m.status === 'blocked' ? 'blocked' : m.status === 'pending' ? 'pending' : 'active'} /> },
        { h: 'Last location', cell: (m) => (m.locAt ? rel(m.locAt) : 'never') },
        { h: 'Today', cell: (m) => m.today },
        { h: 'Visits', cell: (m) => m.visits },
        { h: 'Won', cell: (m) => m.won, mobile: false },
        { h: '', cell: (m) => mgr && !m.superAdmin && (
          <div onClick={(e) => e.stopPropagation()} className="flex justify-end gap-1">
            {m.status !== 'active' && <Button size="sm" tone="primary" onClick={() => patch(m, { status: 'active' }, `${m.name} approved`)}><Check size={13} /> {m.status === 'pending' ? 'Approve' : 'Unblock'}</Button>}
            {m.status !== 'blocked' && <Button size="sm" tone="danger" onClick={() => patch(m, { status: 'blocked' }, `${m.name} blocked`)}><Ban size={13} /></Button>}
            {m.status === 'active' && (m.role === 'admin'
              ? <Button size="sm" onClick={() => patch(m, { role: 'agent' }, 'Admin removed')} title="Remove admin"><ShieldOff size={13} /></Button>
              : <Button size="sm" onClick={() => patch(m, { role: 'admin' }, `${m.name} is a Field admin`)} title="Make Field admin"><Shield size={13} /></Button>)}
          </div>
        ) }
      ]} />
    </div>
  )
}

type Cfg = {
  wa: { enabled: boolean; toOwner: boolean; toContact: boolean; toExtra: boolean; template: string; notifyNumbers: string[]; notifyEnabled: boolean }
  sheet: { enabled: boolean; spreadsheetId: string; tab: string; title?: string; clientEmail?: string; lastSyncAt?: string; lastError?: string | null }
  team: { approveSignups: boolean }
  hasKey: boolean
  defaultTemplate: string
  sync?: { synced: number; error?: string }
}

function SettingsTab() {
  const mgr = can('manager')
  const cfg = useF<Cfg>('/config')
  const wa = useF<{ configured: boolean; status: string; phone: string | null; name: string | null; sent_month: number; failed_month: number; queued: number; messages: { id: number; to_phone: string; body: string; kind: string; status: string; error: string | null; created_at: string }[] }>('/wa')
  const [c, setC] = useState<Cfg | null>(null)
  const [key, setKey] = useState('')
  const [sheetUrl, setSheetUrl] = useState('')
  const [link, setLink] = useState(false)
  const [notify, setNotify] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (cfg.data) (setC(cfg.data), setSheetUrl(cfg.data.sheet.spreadsheetId ? `https://docs.google.com/spreadsheets/d/${cfg.data.sheet.spreadsheetId}/edit` : ''))
  }, [cfg.data])
  if (cfg.error) return <ErrorBox msg={cfg.error} retry={cfg.reload} />
  if (!c || !wa.data) return <Loading />
  const w = (k: keyof Cfg['wa'], v: unknown) => setC({ ...c, wa: { ...c.wa, [k]: v } })
  const save = async (sheet = false) => {
    setBusy(true)
    try {
      const body: Record<string, unknown> = sheet
        ? { sheet: { enabled: c.sheet.enabled, spreadsheet: sheetUrl, tab: c.sheet.tab || 'Visits' }, ...(key.trim() ? { serviceAccountJson: key.trim() } : {}) }
        : { wa: c.wa, team: c.team }
      const r = await fapi<Cfg>('PUT', '/config', body)
      setC(r)
      setKey('')
      if (r.sync?.error) (await act(() => Promise.reject(new Error(r.sync!.error)), ''))
      else await act(async () => {}, r.sync ? `Saved. ${r.sync.synced} visits written to the sheet.` : 'Saved')
    } catch (e) {
      await act(() => Promise.reject(e), '')
    } finally {
      setBusy(false)
    }
  }
  const ready = wa.data.status === 'ready'
  const preview = c.wa.template.replace(/\{owner\}/g, 'Mr Sharma').replace(/\{restaurant\}/g, 'Spice Garden').replace(/\{agent\}/g, 'Ravi').replace(/\{agent_mobile\}/g, '+91 98765 43210').replace(/\{city\}/g, 'Delhi')
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <div className="space-y-4">
        <div className="card p-5">
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-lg font-extrabold">Field WhatsApp number <Status s={wa.data.status} /></div>
              <div className="text-sm text-ink-500">{ready ? <>Linked to <b>+{wa.data.phone}</b>. Sends the intro after each visit.</> : 'Separate from the BiteChez OTP number. Link a business number for sales intros.'}</div>
              <div className="mt-1 text-xs text-ink-400">{wa.data.sent_month} sent this month · {wa.data.queued} queued{wa.data.failed_month ? ` · ${wa.data.failed_month} failed` : ''}</div>
            </div>
            {mgr && (ready
              ? <Button size="sm" tone="danger" onClick={async () => (await act(() => fapi('POST', '/wa/disconnect', {}), 'Unlinked')) && wa.reload()}><Unlink size={14} /> Unlink</Button>
              : <Button tone="primary" disabled={!wa.data.configured} onClick={() => setLink(true)}><QrCode size={16} /> Link with QR</Button>)}
          </div>
        </div>
        <div className="card space-y-3 p-5">
          <div className="font-extrabold">Intro message after a visit</div>
          <Toggle on={c.wa.enabled} onChange={(v) => w('enabled', v)} label="Send automatically when a visit is saved" />
          <div className="flex flex-wrap gap-4 text-sm">
            {([['toOwner', 'Owner'], ['toContact', 'Contact person'], ['toExtra', 'Other numbers']] as const).map(([k, l]) => (
              <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={c.wa[k]} onChange={(e) => w(k, e.target.checked)} className="size-4 accent-brand-600" />{l}</label>
            ))}
          </div>
          <textarea value={c.wa.template} onChange={(e) => w('template', e.target.value)} rows={8} className={cn(inputCls, 'h-auto py-2 text-sm')} />
          <div className="text-xs text-ink-400">Placeholders: {'{owner} {restaurant} {agent} {agent_mobile} {city}'} · <button onClick={() => w('template', c.defaultTemplate)} className="font-bold text-brand-600">Reset text</button></div>
          <div className="rounded-2xl rounded-tl-sm bg-[#e7ffdb] p-3 text-sm whitespace-pre-wrap">{preview}</div>
          <Toggle on={c.wa.notifyEnabled} onChange={(v) => w('notifyEnabled', v)} label="Alert admin numbers on every visit (summary with map link)" />
          <div className="flex gap-2">
            <input value={notify} onChange={(e) => setNotify(e.target.value)} placeholder="Add a number" className={inputCls} />
            <Button onClick={() => { if (notify.replace(/\D/g, '').length >= 10) (w('notifyNumbers', [...c.wa.notifyNumbers, notify.replace(/\D/g, '').slice(-10)]), setNotify('')) }}>Add</Button>
          </div>
          <div className="flex flex-wrap gap-2">{c.wa.notifyNumbers.map((n) => <button key={n} onClick={() => w('notifyNumbers', c.wa.notifyNumbers.filter((x) => x !== n))} className="rounded-full bg-ink-100 px-3 py-1 text-xs font-bold">+91 {n} ✕</button>)}</div>
          <div className="h-px bg-ink-100" />
          <Toggle on={c.team.approveSignups} onChange={(v) => setC({ ...c, team: { approveSignups: v } })} label="New Field accounts need approval" />
          {mgr && <Button tone="primary" disabled={busy} onClick={() => save(false)}>Save message settings</Button>}
        </div>
      </div>
      <div className="space-y-4">
        <div className="card space-y-3 p-5">
          <div className="flex items-center gap-2 font-extrabold"><Sheet size={18} className="text-brand-600" /> Google Sheet (real time)</div>
          {c.sheet.enabled && c.sheet.spreadsheetId && (
            <div className="rounded-xl bg-brand-50 p-3 text-sm text-brand-800">Writing to <b>{c.sheet.title ?? 'the sheet'}</b> › {c.sheet.tab}. {c.sheet.lastSyncAt ? `Last sync ${rel(c.sheet.lastSyncAt)}.` : ''} <a className="font-bold underline" href={`https://docs.google.com/spreadsheets/d/${c.sheet.spreadsheetId}/edit`} target="_blank" rel="noreferrer">Open sheet</a></div>
          )}
          {c.sheet.lastError && <ErrorBox msg={c.sheet.lastError} />}
          <ol className="list-decimal space-y-1 pl-5 text-sm text-ink-600">
            <li>In Google Cloud Console, enable the <b>Google Sheets API</b>, create a <b>service account</b> and download its <b>JSON key</b>.</li>
            <li>Create a Google Sheet and <b>Share</b> it as <b>Editor</b> with the service account email{c.sheet.clientEmail ? <> (<b className="break-all">{c.sheet.clientEmail}</b>)</> : ''}.</li>
            <li>Paste the sheet link and the key below, then Save. Every visit is added as a row and updated when it changes.</li>
          </ol>
          <FormField label="Google Sheet link"><input value={sheetUrl} onChange={(e) => setSheetUrl(e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/…" className={inputCls} /></FormField>
          <FormField label="Tab name"><input value={c.sheet.tab} onChange={(e) => setC({ ...c, sheet: { ...c.sheet, tab: e.target.value } })} className={inputCls} /></FormField>
          <FormField label={c.hasKey ? 'Service account key (saved; paste a new one to replace)' : 'Service account key (.json file contents)'}>
            <textarea value={key} onChange={(e) => setKey(e.target.value)} rows={4} placeholder='{"type": "service_account", "client_email": "…", "private_key": "…"}' className={cn(inputCls, 'h-auto py-2 font-mono text-xs')} />
          </FormField>
          <Toggle on={c.sheet.enabled} onChange={(v) => setC({ ...c, sheet: { ...c.sheet, enabled: v } })} label="Sync visits to this sheet" />
          {mgr && (
            <div className="flex flex-wrap gap-2">
              <Button tone="primary" disabled={busy || (!c.hasKey && !key.trim())} onClick={() => save(true)}>Save and sync</Button>
              {c.hasKey && c.sheet.enabled && <Button disabled={busy} onClick={async () => { setBusy(true); const r = await fapi<{ synced: number; error?: string; config: Cfg }>('POST', '/sheet/sync', { all: true }).catch((e) => ({ synced: 0, error: (e as Error).message, config: c })); setBusy(false); setC({ ...c, sheet: r.config.sheet }); await act(() => (r.error ? Promise.reject(new Error(r.error)) : Promise.resolve()), `${r.synced} rows synced`) }}><RotateCcw size={14} /> Resync all</Button>}
              {c.hasKey && <Button tone="danger" disabled={busy} onClick={async () => { const r = await fapi<Cfg>('PUT', '/config', { serviceAccountJson: null }).catch(() => null); if (r) setC(r) }}>Remove key</Button>}
            </div>
          )}
        </div>
        <div className="card overflow-hidden">
          <div className="border-b border-ink-100 px-4 py-3 font-extrabold">Recent Field messages</div>
          <DataTable rows={wa.data.messages} keyOf={(m) => String(m.id)} empty="Nothing sent yet." cols={[
            { h: 'To', cell: (m) => <b>+{m.to_phone}</b> },
            { h: 'Message', cell: (m) => <div className="max-w-xs truncate text-xs text-ink-600" title={m.body}>{m.body}</div> },
            { h: 'Status', cell: (m) => <div><Status s={m.status} />{m.error && <div className="max-w-40 truncate text-[11px] text-rose-600" title={m.error}>{m.error}</div>}</div> },
            { h: 'When', cell: (m) => rel(m.created_at) }
          ]} />
        </div>
      </div>
      {link && <LinkModal onClose={() => (setLink(false), wa.reload())} />}
    </div>
  )
}

function LinkModal({ onClose }: { onClose: () => void }) {
  const [qr, setQr] = useState<string | null>(null)
  const [status, setStatus] = useState('initializing')
  const [err, setErr] = useState('')
  useEffect(() => {
    let alive = true
    let t: ReturnType<typeof setTimeout>
    const poll = async () => {
      try {
        const r = await fapi<{ qr: string | null; status: string }>('GET', '/wa/qr')
        if (!alive) return
        setQr(r.qr)
        setStatus(r.status)
        if (r.status === 'ready') return
      } catch (e) {
        if (alive) setErr(e instanceof Error ? e.message : 'Could not load the QR code')
      }
      t = setTimeout(poll, 3000)
    }
    fapi('POST', '/wa/connect', {}).then(poll, (e) => alive && setErr(e instanceof Error ? e.message : 'Could not start'))
    return () => void (alive = false, clearTimeout(t))
  }, [])
  return (
    <Modal open onClose={onClose} title="Link the Field WhatsApp number">
      {status === 'ready' ? (
        <div className="py-6 text-center"><Check size={44} className="mx-auto text-brand-500" /><div className="mt-2 text-lg font-extrabold">Linked</div><Button tone="primary" className="mt-4" onClick={onClose}>Done</Button></div>
      ) : (
        <>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-ink-600">
            <li>Open WhatsApp on the phone with the sales number.</li>
            <li>Settings › <b>Linked devices</b> › <b>Link a device</b>, and scan this code.</li>
          </ol>
          <div className="mx-auto mt-4 grid aspect-square w-64 place-items-center rounded-2xl bg-white ring-1 ring-ink-100">
            {qr ? <img src={qr} alt="WhatsApp QR code" className="size-full rounded-2xl p-2" /> : <div className="text-xs text-ink-400">Preparing code…</div>}
          </div>
          <div className="mt-3 text-center"><Status s={status} /></div>
          {err && <div className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{err}</div>}
        </>
      )}
    </Modal>
  )
}
