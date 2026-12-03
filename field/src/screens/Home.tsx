import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { Plus, Flame, CalendarClock, Trophy, MapPin, CloudOff, Users, ChevronRight, Navigation, LocateOff, Play, Square, Radar, Medal, Phone, MessageCircle, Zap, Route as RouteIcon } from 'lucide-react'
import { api, errMsg, type Visit, type DayInfo } from '../lib/api'
import { useApp } from '../lib/store'
import { useGeo, useRoute, startTracking, freshFix } from '../lib/geo'
import { Button, Spinner, cn, Logo, when } from '../components/ui'
import { VisitCard } from './Visits'

type Snap = { target: number; today: number; streak: number; due: number; followUps: { id: string; restoName: string; ownerName: string | null; mobile: string | null; followUpAt: string; interest: string | null }[] }

/** Progress towards today's visit goal, as a ring. */
function GoalRing({ value, target }: { value: number; target: number }) {
  const r = 34, c = 2 * Math.PI * r
  const p = Math.min(1, value / Math.max(1, target))
  return (
    <div className="relative size-[88px] shrink-0">
      <svg viewBox="0 0 88 88" className="size-full -rotate-90">
        <circle cx="44" cy="44" r={r} fill="none" stroke="rgb(255 255 255 / 0.25)" strokeWidth="9" />
        <motion.circle cx="44" cy="44" r={r} fill="none" stroke="#fff" strokeWidth="9" strokeLinecap="round" strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - p) }} transition={{ type: 'spring', stiffness: 60, damping: 18 }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center text-white">
        <div><div className="text-[24px] leading-none font-extrabold tabular">{value}</div><div className="text-[10px] font-bold text-white/75">of {target}</div></div>
      </div>
    </div>
  )
}

const hm = (ms: number) => {
  const m = Math.max(0, Math.round(ms / 60_000))
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${m % 60}m`
}

/** Start and end of the working day, with today's goal, distance and time in the field. */
function DayCard({ snap }: { snap: Snap | null }) {
  const { say, bump, refresh } = useApp()
  const local = useRoute((s) => s.pts)
  const [day, setDay] = useState<DayInfo | null>(null)
  const [busy, setBusy] = useState(false)
  const [, tick] = useState(0)
  useEffect(() => void api<DayInfo>('GET', '/day').then(setDay).catch(() => {}), [bump])
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000)
    return () => clearInterval(t)
  }, [])
  const act = async (action: 'start' | 'end') => {
    setBusy(true)
    try {
      const f = await freshFix()
      setDay(await api<DayInfo>('POST', '/day', { action, location: f ? { lat: f.lat, lng: f.lng, accuracy: f.accuracy, at: f.at } : null }))
      say(action === 'start' ? 'Day started. Have a great day in the field!' : 'Day ended. Well done today 🙌')
      refresh()
    } catch (e) {
      say(errMsg(e), 'err')
    } finally {
      setBusy(false)
    }
  }
  const started = day?.startedAt ? new Date(day.startedAt).getTime() : null
  const ended = day?.endedAt ? new Date(day.endedAt).getTime() : null
  const km = day?.km ?? 0
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="relative mx-5 mt-4 overflow-hidden rounded-[28px] bg-gradient-to-br from-brand-500 via-brand-600 to-[#0b6b45] p-4 text-white shadow-(--shadow-glow)">
      <div className="pointer-events-none absolute -top-16 -right-10 size-48 rounded-full bg-white/15 blur-2xl" />
      <div className="pointer-events-none absolute -bottom-20 -left-10 size-44 rounded-full bg-saffron-400/30 blur-2xl" />
      <div className="relative flex items-center gap-4">
        <GoalRing value={snap?.today ?? 0} target={snap?.target ?? 8} />
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold text-white/75">Today's goal</div>
          <div className="text-lg leading-tight font-extrabold">{snap ? (snap.today >= snap.target ? 'Goal done! 🎉' : `${snap.target - snap.today} more visit${snap.target - snap.today === 1 ? '' : 's'}`) : '…'}</div>
          <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px] font-bold">
            <span className="rounded-full bg-white/18 px-2 py-0.5 backdrop-blur"><RouteIcon size={11} className="mr-0.5 inline" />{km} km</span>
            {started && <span className="rounded-full bg-white/18 px-2 py-0.5 backdrop-blur">{hm((ended ?? Date.now()) - started)} in field</span>}
            {!!snap?.streak && <span className="rounded-full bg-white/18 px-2 py-0.5 backdrop-blur"><Zap size={11} className="mr-0.5 inline" />{snap.streak}-day streak</span>}
            {local.length > 1 && !started && <span className="rounded-full bg-white/18 px-2 py-0.5 backdrop-blur">{local.length} route points</span>}
          </div>
        </div>
      </div>
      <div className="relative mt-3">
        {!started || ended ? (
          <button disabled={busy} onClick={() => void act('start')} className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-white text-sm font-extrabold text-brand-700 active:scale-[0.98] disabled:opacity-60">
            <Play size={16} fill="currentColor" /> {ended ? `Day ended at ${when(day!.endedAt!).split(', ').pop()} · Start again` : 'Start my day'}
          </button>
        ) : (
          <button disabled={busy} onClick={() => confirm('End your working day?') && void act('end')} className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-white/18 text-sm font-extrabold text-white ring-1 ring-white/40 backdrop-blur active:scale-[0.98] disabled:opacity-60">
            <Square size={14} fill="currentColor" /> End day · started {when(day!.startedAt!).split(', ').pop()}
          </button>
        )}
      </div>
    </motion.div>
  )
}

type Stats = { today: number; week: number; month: number; total: number; hot: number; won: number; due: number; days: { day: string; n: number }[]; team: { active: number; pending: number; live: number } | null }

export function LocationPill() {
  const { status, fix, error } = useGeo()
  const on = status === 'on' && fix
  return (
    <button onClick={() => void startTracking()} className={cn('flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ring-1', on ? 'bg-brand-50 text-brand-700 ring-brand-100' : status === 'asking' || status === 'idle' ? 'bg-ink-50 text-ink-500 ring-ink-100' : 'bg-rose-50 text-rose-600 ring-rose-100')}>
      {on ? (
        <>
          <span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-brand-400 opacity-75" /><span className="relative inline-flex size-2 rounded-full bg-brand-500" /></span>
          Live · ±{fix.accuracy} m
        </>
      ) : status === 'asking' || status === 'idle' ? <><Navigation size={12} /> Finding you…</> : <><LocateOff size={12} /> {error || 'Location off'}</>}
    </button>
  )
}

export default function Home() {
  const { session, go, tab, outbox, flush, bump } = useApp()
  const admin = session!.agent.role === 'admin'
  const [s, setS] = useState<Stats | null>(null)
  const [recent, setRecent] = useState<Visit[] | null>(null)
  const [syncing, setSyncing] = useState(false)
  const [snap, setSnap] = useState<Snap | null>(null)
  useEffect(() => void api<Snap>('GET', '/widget').then(setSnap).catch(() => {}), [bump])
  useEffect(() => {
    void api<Stats>('GET', '/stats?scope=mine').then(setS).catch(() => {})
    void api<{ rows: Visit[] }>('GET', '/visits?scope=mine&pageSize=5').then((r) => setRecent(r.rows)).catch(() => setRecent([]))
  }, [bump])
  const [team, setTeam] = useState<Stats | null>(null)
  useEffect(() => {
    if (admin) void api<Stats>('GET', '/stats').then(setTeam).catch(() => {})
  }, [admin, bump])
  const first = session!.agent.name.split(' ')[0]
  const hour = new Date().getHours()
  const max = Math.max(1, ...(s?.days.map((d) => d.n) ?? [1]))
  const tiles = [
    { label: 'Today', v: s?.today, icon: MapPin, cls: 'from-brand-500 to-brand-600 text-white' },
    { label: 'Hot leads', v: s?.hot, icon: Flame, cls: 'bg-white text-ink-900', onClick: () => go({ name: 'visits', filter: 'hot' }) },
    { label: 'Follow-ups due', v: s?.due, icon: CalendarClock, cls: 'bg-white text-ink-900', onClick: () => go({ name: 'visits', filter: 'due' }) },
    { label: 'Won', v: s?.won, icon: Trophy, cls: 'bg-white text-ink-900', onClick: () => go({ name: 'visits', filter: 'won' }) }
  ]
  return (
    <div className="pt-safe pb-28">
      <div className="flex items-center justify-between px-5 pt-4">
        <Logo />
        <LocationPill />
      </div>
      <div className="px-5 pt-6">
        <div className="text-sm font-semibold text-ink-400">{hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'},</div>
        <div className="text-2xl font-extrabold tracking-tight">{first} 👋</div>
      </div>

      <DayCard snap={snap} />

      <div className="mt-3 grid grid-cols-3 gap-2 px-5">
        {[
          { icon: Radar, label: 'Near me', on: () => go({ name: 'nearby' }), cls: 'text-brand-600 bg-brand-50' },
          { icon: Medal, label: 'Leaderboard', on: () => go({ name: 'leaderboard' }), cls: 'text-saffron-600 bg-saffron-50' },
          { icon: Navigation, label: 'My route', on: () => tab({ name: 'map' }), cls: 'text-blue-600 bg-blue-50' }
        ].map((a) => (
          <button key={a.label} onClick={a.on} className="card flex flex-col items-center gap-1.5 py-3 active:scale-[0.97]">
            <span className={cn('grid size-9 place-items-center rounded-xl', a.cls)}><a.icon size={18} /></span>
            <span className="text-[11px] font-extrabold text-ink-700">{a.label}</span>
          </button>
        ))}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 px-5">
        {tiles.map((t, i) => (
          <motion.button key={t.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }} onClick={t.onClick} className={cn('rounded-2xl p-4 text-left shadow-(--shadow-card) ring-1 ring-ink-100 active:scale-[0.98]', i === 0 ? `bg-gradient-to-br ${t.cls} ring-0 shadow-(--shadow-glow)` : t.cls)}>
            <t.icon size={18} className={i === 0 ? 'text-white/80' : i === 1 ? 'text-rose-500' : i === 2 ? 'text-saffron-500' : 'text-brand-500'} />
            <div className="mt-2 text-[28px] leading-none font-extrabold tabular">{t.v ?? '–'}</div>
            <div className={cn('mt-1 text-xs font-bold', i === 0 ? 'text-white/80' : 'text-ink-400')}>{t.label}</div>
          </motion.button>
        ))}
      </div>

      <div className="card mx-5 mt-3 p-4">
        <div className="flex items-baseline justify-between">
          <div className="text-sm font-extrabold">Last 7 days</div>
          <div className="text-xs font-bold text-ink-400">{s?.week ?? 0} visits · {s?.month ?? 0} this month</div>
        </div>
        <div className="mt-3 flex h-20 items-end gap-2">
          {(s?.days ?? Array.from({ length: 7 }, (_, i) => ({ day: String(i), n: 0 }))).map((d, i) => (
            <div key={d.day} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              <motion.div initial={{ height: 0 }} animate={{ height: `${Math.max(6, (d.n / max) * 100)}%` }} transition={{ delay: i * 0.04, type: 'spring', stiffness: 200, damping: 24 }} className={cn('w-full rounded-lg', i === 6 ? 'bg-brand-500' : d.n ? 'bg-brand-200' : 'bg-ink-100')} />
              <div className="text-[10px] font-bold text-ink-400">{d.day.length === 10 ? new Date(d.day + 'T00:00').toLocaleDateString('en-IN', { weekday: 'narrow' }) : ''}</div>
            </div>
          ))}
        </div>
      </div>

      {outbox.length > 0 && (
        <div className="mx-5 mt-3 flex items-center gap-3 rounded-2xl bg-saffron-50 p-4 ring-1 ring-saffron-100">
          <CloudOff size={20} className="shrink-0 text-saffron-600" />
          <div className="min-w-0 flex-1 text-sm">
            <b>{outbox.length} visit{outbox.length > 1 ? 's' : ''} waiting to upload</b>
            <div className="truncate text-xs text-saffron-700">{outbox.find((o) => o.error)?.error ?? 'They go up as soon as you are online.'}</div>
          </div>
          <Button size="sm" busy={syncing} onClick={async () => (setSyncing(true), await flush().finally(() => setSyncing(false)))}>Upload</Button>
        </div>
      )}

      {!!snap?.followUps.length && (
        <div className="card mx-5 mt-3 p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-extrabold"><CalendarClock size={16} className="text-saffron-500" /> Next follow-ups</div>
            <button onClick={() => go({ name: 'visits', filter: 'due' })} className="text-xs font-bold text-brand-600">All due</button>
          </div>
          <div className="mt-2 divide-y divide-ink-100">
            {snap.followUps.slice(0, 3).map((f) => {
              const late = f.followUpAt < new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10)
              return (
                <div key={f.id} className="flex items-center gap-3 py-2.5">
                  <button onClick={() => go({ name: 'visit', id: f.id })} className="min-w-0 flex-1 text-left">
                    <div className="truncate text-sm font-extrabold">{f.restoName}</div>
                    <div className={cn('text-[11px] font-bold', late ? 'text-rose-600' : 'text-ink-400')}>{late ? 'Overdue · ' : ''}{when(f.followUpAt, false)}{f.ownerName ? ` · ${f.ownerName}` : ''}</div>
                  </button>
                  {f.mobile && <a href={`tel:+91${f.mobile}`} className="grid size-9 place-items-center rounded-xl bg-ink-50 text-ink-700" aria-label="Call"><Phone size={15} /></a>}
                  {f.mobile && <a href={`https://wa.me/91${f.mobile}`} target="_blank" rel="noreferrer" className="grid size-9 place-items-center rounded-xl bg-[#e7ffdb] text-[#128c4a]" aria-label="WhatsApp"><MessageCircle size={15} /></a>}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {admin && team?.team && (
        <button onClick={() => tab({ name: 'team' })} className="card mx-5 mt-3 flex w-[calc(100%-2.5rem)] items-center gap-3 p-4 text-left active:scale-[0.99]">
          <div className="grid size-11 place-items-center rounded-xl bg-ink-900 text-white"><Users size={20} /></div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-extrabold">Team today: {team.today} visit{team.today === 1 ? '' : 's'}</div>
            <div className="text-xs text-ink-500">{team.team.live} live on the map · {team.team.active} active{team.team.pending ? <> · <b className="text-saffron-600">{team.team.pending} waiting for approval</b></> : null}</div>
          </div>
          <ChevronRight size={18} className="text-ink-300" />
        </button>
      )}

      <div className="mt-6 flex items-center justify-between px-5">
        <div className="text-base font-extrabold">Recent visits</div>
        <button onClick={() => tab({ name: 'visits' })} className="text-sm font-bold text-brand-600">See all</button>
      </div>
      <div className="mt-2 space-y-2.5 px-5">
        {recent === null ? <Spinner className="py-8" /> : recent.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-ink-200 p-6 text-center text-sm text-ink-500">No visits yet. Tap <b>New visit</b> when you reach a restaurant.</div>
        ) : recent.map((v) => <VisitCard key={v.id} v={v} />)}
      </div>

      <motion.button
        initial={{ scale: 0.6, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        whileTap={{ scale: 0.94 }}
        onClick={() => go({ name: 'new' })}
        className="fixed right-5 bottom-24 z-40 flex h-14 items-center gap-2 rounded-2xl bg-brand-500 px-5 text-[15px] font-extrabold text-white shadow-(--shadow-glow)"
        style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
      >
        <Plus size={22} strokeWidth={2.8} /> New visit
      </motion.button>
    </div>
  )
}
