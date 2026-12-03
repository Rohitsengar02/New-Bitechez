import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { Phone, Navigation, Trophy, Flame, Medal, Radar, MessageCircle } from 'lucide-react'
import { api, STATUS, INTEREST, distance, colorFor, type Leader, type Nearby } from '../lib/api'
import { useApp } from '../lib/store'
import { useGeo } from '../lib/geo'
import { TopBar, Spinner, Pill, cn, initials, Empty, when } from '../components/ui'
import { mapsLink } from '../components/Map'

const RADII = [500, 1000, 2000, 5000]

/** Restaurants already visited close to where you stand: useful before walking into a lane. */
export function NearbyScreen() {
  const go = useApp((s) => s.go)
  const fix = useGeo((s) => s.fix)
  const [radius, setRadius] = useState(1000)
  const [rows, setRows] = useState<Nearby[] | null>(null)
  const lat = fix ? Math.round(fix.lat * 1e4) / 1e4 : null
  const lng = fix ? Math.round(fix.lng * 1e4) / 1e4 : null
  useEffect(() => {
    if (lat == null || lng == null) return
    setRows(null)
    void api<{ rows: Nearby[] }>('GET', `/nearby?lat=${lat}&lng=${lng}&radius=${radius}`).then((r) => setRows(r.rows)).catch(() => setRows([]))
  }, [lat, lng, radius])
  return (
    <div className="pb-10">
      <TopBar title="Near me" />
      <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 pt-3">
        {RADII.map((r) => <button key={r} onClick={() => setRadius(r)} className={cn('shrink-0 rounded-full px-3.5 py-2 text-xs font-extrabold ring-1', radius === r ? 'bg-ink-900 text-white ring-ink-900' : 'bg-white text-ink-600 ring-ink-200')}>{distance(r)}</button>)}
      </div>
      <div className="space-y-2.5 p-4">
        {!fix ? <Empty icon={<Radar size={26} />} title="Finding your location…" body="Turn on GPS to see visited places around you." /> : rows === null ? <Spinner className="py-10" /> : rows.length === 0 ? (
          <Empty icon={<Radar size={26} />} title="Nothing visited here yet" body={`No visits within ${distance(radius)}. Every restaurant here is a fresh lead.`} />
        ) : rows.map((v, i) => (
          <motion.div key={v.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 10) * 0.03 }} className="card p-3.5">
            <button onClick={() => go({ name: 'visit', id: v.id })} className="flex w-full items-start gap-3 text-left">
              <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-center text-[11px] leading-tight font-extrabold whitespace-pre-line text-brand-700">{distance(v.metres).replace(' ', '\n')}</div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-extrabold">{v.restoName}</div>
                <div className="truncate text-xs text-ink-500">{v.ownerName ?? 'Owner not noted'} · visited {when(v.visitedAt, false)}{v.agentName ? ` by ${v.agentName}` : ''}</div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <Pill className={STATUS[v.status].cls}>{STATUS[v.status].label}</Pill>
                  {v.interest && <Pill className={INTEREST[v.interest].cls}>{INTEREST[v.interest].label}</Pill>}
                  {v.followUpAt && <Pill className="bg-saffron-50 text-saffron-700 ring-saffron-100">Follow up {when(v.followUpAt, false)}</Pill>}
                </div>
              </div>
            </button>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <a href={mapsLink(v.lat, v.lng)} target="_blank" rel="noreferrer" className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-ink-50 text-xs font-extrabold text-ink-700"><Navigation size={14} /> Go</a>
              {v.ownerMobile ? <a href={`tel:+91${v.ownerMobile}`} className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-ink-50 text-xs font-extrabold text-ink-700"><Phone size={14} /> Call</a> : <span />}
              {v.ownerMobile ? <a href={`https://wa.me/91${v.ownerMobile}`} target="_blank" rel="noreferrer" className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#e7ffdb] text-xs font-extrabold text-[#128c4a]"><MessageCircle size={14} /> Chat</a> : <span />}
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  )
}

const PERIODS = [['today', 'Today'], ['week', '7 days'], ['month', 'This month']] as const

/** Who is doing best: visits, hot leads, demos and wins (a win counts most). */
export function LeaderboardScreen() {
  const [period, setPeriod] = useState<'today' | 'week' | 'month'>('week')
  const [rows, setRows] = useState<Leader[] | null>(null)
  useEffect(() => {
    setRows(null)
    void api<{ rows: Leader[] }>('GET', `/leaderboard?period=${period}`).then((r) => setRows(r.rows)).catch(() => setRows([]))
  }, [period])
  const top = rows?.slice(0, 3) ?? []
  return (
    <div className="pb-10">
      <TopBar title="Leaderboard" />
      <div className="mx-4 mt-3 inline-flex rounded-full bg-white p-1 ring-1 ring-ink-100">
        {PERIODS.map(([k, l]) => <button key={k} onClick={() => setPeriod(k)} className={cn('rounded-full px-3.5 py-1.5 text-xs font-extrabold', period === k ? 'bg-brand-500 text-white' : 'text-ink-500')}>{l}</button>)}
      </div>
      {rows === null ? <Spinner className="py-16" /> : rows.length === 0 ? <div className="p-4"><Empty icon={<Trophy size={26} />} title="No visits yet" body="The board fills up as the team logs visits." /></div> : (
        <>
          <div className="mx-4 mt-4 grid grid-cols-3 items-end gap-2">
            {[top[1], top[0], top[2]].map((r, i) => r ? (
              <motion.div key={r.id} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08, type: 'spring', stiffness: 260, damping: 22 }} className={cn('flex flex-col items-center rounded-3xl p-3 text-center', i === 1 ? 'bg-gradient-to-b from-saffron-400 to-saffron-500 pb-6 text-white shadow-(--shadow-glow)' : 'card')}>
                <div className="relative">
                  <div className="grid size-12 place-items-center rounded-full text-sm font-extrabold text-white ring-4 ring-white/70" style={{ background: colorFor(r.id) }}>{initials(r.name)}</div>
                  <Medal size={18} className={cn('absolute -right-1 -bottom-1', i === 1 ? 'text-white' : i === 0 ? 'text-ink-400' : 'text-amber-700')} />
                </div>
                <div className="mt-2 w-full truncate text-xs font-extrabold">{r.me ? 'You' : r.name.split(' ')[0]}</div>
                <div className={cn('text-[22px] leading-none font-extrabold tabular', i === 1 ? 'text-white' : 'text-ink-900')}>{r.score}</div>
                <div className={cn('text-[10px] font-bold', i === 1 ? 'text-white/80' : 'text-ink-400')}>points</div>
              </motion.div>
            ) : <div key={i} />)}
          </div>
          <div className="card mx-4 mt-4 divide-y divide-ink-100">
            {rows.map((r) => (
              <div key={r.id} className={cn('flex items-center gap-3 px-4 py-3', r.me && 'bg-brand-50/60')}>
                <div className="w-6 text-center text-sm font-extrabold text-ink-400 tabular">{r.rank}</div>
                <div className="grid size-9 place-items-center rounded-full text-xs font-extrabold text-white" style={{ background: colorFor(r.id) }}>{initials(r.name)}</div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-extrabold">{r.me ? `${r.name} (you)` : r.name}</div>
                  <div className="text-[11px] font-bold text-ink-400">{r.visits} visits · <Flame size={10} className="inline text-rose-500" /> {r.hot} hot · {r.demo} demo · {r.won} won</div>
                </div>
                <div className="text-right"><div className="text-base font-extrabold tabular">{r.score}</div><div className="text-[10px] font-bold text-ink-400">pts</div></div>
              </div>
            ))}
          </div>
          <div className="px-5 pt-3 text-center text-[11px] text-ink-400">Points: visit 1 · hot lead 2 · demo 3 · won 10</div>
        </>
      )}
    </div>
  )
}
