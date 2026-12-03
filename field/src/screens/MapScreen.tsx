import { useEffect, useState } from 'react'
import { Crosshair, Store, Route, Radar } from 'lucide-react'
import { api, STATUS, colorFor, type MapVisit, type TeamPin, type Live } from '../lib/api'
import { useApp } from '../lib/store'
import { useGeo, useRoute } from '../lib/geo'
import { cn, TopBar, Spinner, when, initials } from '../components/ui'
import MapView, { type RouteLine } from '../components/Map'

const RANGES: [number, string][] = [[0, 'Live today'], [7, '7 days'], [30, '30 days'], [365, 'Year']]

export default function MapScreen() {
  const { session, go, bump } = useApp()
  const admin = session!.agent.role === 'admin'
  const me = useGeo((s) => s.fix)
  const myRoute = useRoute((s) => s.pts)
  const [days, setDays] = useState(0)
  const [layer, setLayer] = useState<'both' | 'team' | 'visits'>('both')
  const [d, setD] = useState<{ visits: MapVisit[]; team: TeamPin[] } | null>(null)
  const [live, setLive] = useState<Live | null>(null)
  const [focus, setFocus] = useState<string | null>(null)
  const [fit, setFit] = useState('init')
  const isLive = days === 0
  useEffect(() => {
    if (isLive) return
    setD(null)
    void api<{ visits: MapVisit[]; team: TeamPin[] }>('GET', `/map?days=${days}&scope=${admin ? 'all' : 'mine'}`).then(setD).catch(() => setD({ visits: [], team: [] }))
  }, [days, admin, bump, isLive])
  useEffect(() => {
    if (!isLive) return
    let stop = false
    const load = () => api<Live>('GET', `/live?scope=${admin ? 'all' : 'mine'}`).then((r) => !stop && setLive(r)).catch(() => {})
    void load()
    // Positions and route outlines refresh every 8 seconds while the map is open.
    const t = setInterval(load, 8000)
    return () => ((stop = true), clearInterval(t))
  }, [isLive, admin, bump])
  useEffect(() => setFit(`${days}-${layer}-${focus}`), [days, layer, focus])

  const members = live?.members ?? []
  const shown = focus ? members.filter((m) => m.id === focus) : members
  const routes: RouteLine[] = isLive && layer !== 'visits'
    ? shown.map((m) => ({
        id: m.id,
        label: `${m.name} · ${m.km} km`,
        // Your own route: the phone's copy is the most complete (it keeps points even when offline).
        points: m.id === session!.agent.id && myRoute.length > (m.route?.length ?? 0) ? myRoute.map((p) => [p[0], p[1]] as [number, number]) : m.route ?? []
      }))
    : []
  const team: TeamPin[] = isLive
    ? layer === 'visits' ? [] : shown.filter((m) => m.pos && m.id !== session!.agent.id).map((m) => ({ id: m.id, name: m.name, mobile: m.mobile, role: m.role, lat: m.pos!.lat, lng: m.pos!.lng, acc: m.pos!.acc, at: m.pos!.at, today: m.today }))
    : layer === 'visits' ? [] : d?.team ?? []
  const visits = layer === 'team' ? [] : isLive ? (live?.visits ?? []).filter((v) => !focus || v.agentId === focus) : d?.visits ?? []
  const loading = isLive ? !live : !d
  return (
    <div className="fixed inset-0 bottom-[calc(64px+env(safe-area-inset-bottom))]">
      {loading && <div className="absolute inset-0 z-10 grid place-items-center bg-white/60"><Spinner /></div>}
      <MapView visits={visits} team={team} routes={routes} me={me} fitKey={fit} onVisit={(id) => go({ name: 'visit', id })} onPerson={(p) => go({ name: 'member', id: p.id, title: p.name })} />
      <div className="pt-safe pointer-events-none absolute inset-x-0 top-0 z-[500] p-3">
        <div className="no-scrollbar pointer-events-auto flex gap-2 overflow-x-auto">
          {RANGES.map(([n, l]) => (
            <button key={n} onClick={() => setDays(n)} className={cn('flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-extrabold', days === n ? 'bg-ink-900 text-white shadow-(--shadow-lift)' : 'glass text-ink-700')}>
              {n === 0 && <span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-brand-400 opacity-75" /><span className="relative inline-flex size-2 rounded-full bg-brand-500" /></span>}{l}
            </button>
          ))}
        </div>
        {admin && (
          <div className="glass pointer-events-auto mt-2 inline-flex rounded-full p-1">
            {([['both', 'All'], ['team', 'Routes'], ['visits', 'Visits']] as const).map(([k, l]) => (
              <button key={k} onClick={() => setLayer(k)} className={cn('flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-extrabold', layer === k ? 'bg-brand-500 text-white' : 'text-ink-600')}>
                {k === 'team' ? <Route size={13} /> : k === 'visits' ? <Store size={13} /> : null}{l}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="absolute right-3 bottom-3 z-[500] flex flex-col gap-2">
        <button onClick={() => go({ name: 'nearby' })} className="glass grid size-11 place-items-center rounded-2xl text-brand-700" aria-label="Visits near me"><Radar size={20} /></button>
        {me && <button onClick={() => { setFocus(null); setFit(`me-${Date.now()}`) }} className="glass grid size-11 place-items-center rounded-2xl text-blue-600" aria-label="Fit all"><Crosshair size={20} /></button>}
      </div>
      {isLive ? (
        <div className="absolute bottom-3 left-3 right-17 z-[500]">
          <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
            {members.length === 0 && live && <div className="glass rounded-2xl px-3 py-2 text-xs font-bold text-ink-600">No one has shared a location today yet.</div>}
            {members.map((m) => (
              <button key={m.id} onClick={() => setFocus(focus === m.id ? null : m.id)} className={cn('glass flex shrink-0 items-center gap-2 rounded-2xl py-2 pr-3 pl-2 text-left', focus === m.id && 'ring-2 ring-brand-500')}>
                <span className="relative grid size-8 place-items-center rounded-full text-[11px] font-extrabold text-white" style={{ background: colorFor(m.id) }}>
                  {initials(m.name)}
                  <span className={cn('absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-white', m.pos?.online ? 'bg-brand-500' : 'bg-ink-300')} />
                </span>
                <span>
                  <span className="block max-w-28 truncate text-xs font-extrabold">{m.id === session!.agent.id ? 'You' : m.name}</span>
                  <span className="block text-[10px] font-bold text-ink-500">{m.km} km · {m.today} visit{m.today === 1 ? '' : 's'}{m.pos?.battery != null ? ` · ${m.pos.battery}%` : ''}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="glass absolute bottom-3 left-3 z-[500] rounded-2xl px-3 py-2 text-[11px] font-bold">
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {Object.values(STATUS).map((s) => <span key={s.label} className="flex items-center gap-1"><span className="size-2 rounded-full" style={{ background: s.dot }} />{s.label}</span>)}
          </div>
          <div className="mt-1 text-ink-500">{visits.length} visits{admin ? ` · ${team.length} team` : ''}</div>
        </div>
      )}
    </div>
  )
}

/** One team member's route for a day, with the visits they made. */
export function MemberMap({ id, title }: { id: string; title: string }) {
  const go = useApp((s) => s.go)
  const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10)
  const [date, setDate] = useState(today)
  const [d, setD] = useState<{ points: { lat: number; lng: number; at: string }[]; visits: (MapVisit & { status: MapVisit['status'] })[]; km?: number; kept?: boolean } | null>(null)
  useEffect(() => {
    setD(null)
    void api(`GET`, `/team/${id}/trail?date=${date}`).then(setD).catch(() => setD({ points: [], visits: [] }))
  }, [id, date])
  return (
    <div className="flex h-dvh flex-col">
      <TopBar title={title} right={<input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value || today)} className="mr-2 h-10 rounded-xl bg-ink-50 px-2 text-sm font-bold ring-1 ring-ink-200" />} />
      <div className="relative flex-1">
        {!d ? <Spinner /> : <MapView routes={[{ id, points: d.points.map((p) => [p.lat, p.lng] as [number, number]), label: title }]} visits={d.visits} fitKey={date} onVisit={(vid) => go({ name: 'visit', id: vid })} />}
      </div>
      {d && (
        <div className="pb-safe max-h-[38dvh] overflow-y-auto border-t border-ink-100 bg-white px-4 py-3">
          {d.kept === false && <div className="mb-2 rounded-xl bg-ink-50 p-2.5 text-xs text-ink-500">Routes are kept for today and yesterday only. Visits are kept forever.</div>}
          <div className="text-xs font-bold text-ink-400">{d.visits.length} visit{d.visits.length === 1 ? '' : 's'}{d.km != null ? ` · ${d.km} km` : ''}{d.points.length ? ` · ${when(d.points[0].at).split(', ').pop()} to ${when(d.points.at(-1)!.at).split(', ').pop()}` : ''}</div>
          {d.visits.map((v, i) => (
            <button key={v.id} onClick={() => go({ name: 'visit', id: v.id })} className="mt-2 flex w-full items-center gap-3 rounded-xl p-2 text-left active:bg-ink-50">
              <span className="grid size-7 place-items-center rounded-full text-xs font-extrabold text-white" style={{ background: STATUS[v.status].dot }}>{i + 1}</span>
              <span className="min-w-0 flex-1 truncate text-sm font-bold">{v.restoName}</span>
              <span className="text-xs text-ink-400">{new Date(v.visitedAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</span>
            </button>
          ))}
          {d.points.length === 0 && d.visits.length === 0 && <div className="py-3 text-sm text-ink-500">Nothing recorded on this day.</div>}
        </div>
      )}
    </div>
  )
}
