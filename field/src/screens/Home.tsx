import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { Plus, Flame, CalendarClock, Trophy, MapPin, CloudOff, Users, ChevronRight, Navigation, LocateOff } from 'lucide-react'
import { api, type Visit } from '../lib/api'
import { useApp } from '../lib/store'
import { useGeo, startTracking } from '../lib/geo'
import { Button, Spinner, cn, Logo } from '../components/ui'
import { VisitCard } from './Visits'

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

      <div className="mt-4 grid grid-cols-2 gap-3 px-5">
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
