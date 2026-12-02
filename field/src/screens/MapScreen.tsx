import { useEffect, useState } from 'react'
import { Crosshair, Users, Store } from 'lucide-react'
import { api, STATUS, type MapVisit, type TeamPin } from '../lib/api'
import { useApp } from '../lib/store'
import { useGeo } from '../lib/geo'
import { cn, TopBar, Spinner, when } from '../components/ui'
import MapView from '../components/Map'

const RANGES: [number, string][] = [[1, 'Today'], [7, '7 days'], [30, '30 days'], [365, 'Year']]

export default function MapScreen() {
  const { session, go, bump } = useApp()
  const admin = session!.agent.role === 'admin'
  const me = useGeo((s) => s.fix)
  const [days, setDays] = useState(30)
  const [layer, setLayer] = useState<'both' | 'team' | 'visits'>('both')
  const [d, setD] = useState<{ visits: MapVisit[]; team: TeamPin[] } | null>(null)
  const [fit, setFit] = useState('init')
  useEffect(() => {
    const load = () => api<{ visits: MapVisit[]; team: TeamPin[] }>('GET', `/map?days=${days}&scope=${admin ? 'all' : 'mine'}`).then(setD).catch(() => {})
    void load()
    // Team positions refresh every 30 seconds while the map is open.
    const t = admin ? setInterval(load, 30_000) : undefined
    return () => clearInterval(t)
  }, [days, admin, bump])
  useEffect(() => setFit(`${days}-${layer}`), [days, layer])
  const visits = layer === 'team' ? [] : d?.visits ?? []
  const team = layer === 'visits' ? [] : d?.team ?? []
  return (
    <div className="fixed inset-0 bottom-[calc(64px+env(safe-area-inset-bottom))]">
      {!d && <div className="absolute inset-0 z-10 grid place-items-center bg-white/60"><Spinner /></div>}
      <MapView visits={visits} team={team} me={me} fitKey={fit} onVisit={(id) => go({ name: 'visit', id })} onPerson={(p) => go({ name: 'member', id: p.id, title: p.name })} />
      <div className="pt-safe pointer-events-none absolute inset-x-0 top-0 z-[500] p-3">
        <div className="no-scrollbar pointer-events-auto flex gap-2 overflow-x-auto">
          {RANGES.map(([n, l]) => (
            <button key={n} onClick={() => setDays(n)} className={cn('shrink-0 rounded-full px-3.5 py-2 text-xs font-extrabold shadow-(--shadow-lift)', days === n ? 'bg-ink-900 text-white' : 'bg-white text-ink-700')}>{l}</button>
          ))}
        </div>
        {admin && (
          <div className="pointer-events-auto mt-2 inline-flex rounded-full bg-white p-1 shadow-(--shadow-lift)">
            {([['both', 'All'], ['team', 'Team'], ['visits', 'Visits']] as const).map(([k, l]) => (
              <button key={k} onClick={() => setLayer(k)} className={cn('flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-extrabold', layer === k ? 'bg-brand-500 text-white' : 'text-ink-500')}>
                {k === 'team' ? <Users size={13} /> : k === 'visits' ? <Store size={13} /> : null}{l}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="absolute bottom-3 left-3 z-[500] rounded-2xl bg-white/95 px-3 py-2 text-[11px] font-bold shadow-(--shadow-lift)">
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          {Object.values(STATUS).map((s) => <span key={s.label} className="flex items-center gap-1"><span className="size-2 rounded-full" style={{ background: s.dot }} />{s.label}</span>)}
        </div>
        <div className="mt-1 text-ink-400">{visits.length} visits{admin ? ` · ${team.length} team` : ''}</div>
      </div>
      {me && (
        <button onClick={() => setFit(`me-${Date.now()}`)} className="absolute right-3 bottom-28 z-[500] grid size-11 place-items-center rounded-xl bg-white text-blue-600 shadow-(--shadow-lift)" aria-label="Fit all"><Crosshair size={20} /></button>
      )}
    </div>
  )
}

/** One team member's route for a day, with the visits they made. */
export function MemberMap({ id, title }: { id: string; title: string }) {
  const go = useApp((s) => s.go)
  const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10)
  const [date, setDate] = useState(today)
  const [d, setD] = useState<{ points: { lat: number; lng: number; at: string }[]; visits: (MapVisit & { status: MapVisit['status'] })[] } | null>(null)
  useEffect(() => {
    setD(null)
    void api(`GET`, `/team/${id}/trail?date=${date}`).then(setD).catch(() => setD({ points: [], visits: [] }))
  }, [id, date])
  return (
    <div className="flex h-dvh flex-col">
      <TopBar title={title} right={<input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value || today)} className="mr-2 h-10 rounded-xl bg-ink-50 px-2 text-sm font-bold ring-1 ring-ink-200" />} />
      <div className="relative flex-1">
        {!d ? <Spinner /> : <MapView trail={d.points} visits={d.visits} fitKey={date} onVisit={(vid) => go({ name: 'visit', id: vid })} />}
      </div>
      {d && (
        <div className="pb-safe max-h-[38dvh] overflow-y-auto border-t border-ink-100 bg-white px-4 py-3">
          <div className="text-xs font-bold text-ink-400">{d.visits.length} visit{d.visits.length === 1 ? '' : 's'} · {d.points.length} location points{d.points.length ? ` · ${when(d.points[0].at).split(', ').pop()} to ${when(d.points.at(-1)!.at).split(', ').pop()}` : ''}</div>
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
