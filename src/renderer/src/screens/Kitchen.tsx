import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ChefHat, Flame, CheckCheck, Timer, Maximize, Minimize, Volume2, VolumeX, Play, Bell, UtensilsCrossed, StickyNote, Soup, Printer } from 'lucide-react'
import { usePos, type Kot, type KotStatus, type Station, type Channel } from '@/store/pos'
import { Badge, Button, Segmented, StatCard, VegDot, softSpring } from '@/components/ui'
import { mins, cn } from '@/lib/format'
import { useNow, useMedia } from '@/lib/useNow'

const cols: { id: KotStatus; label: string; color: string; head: string }[] = [
  { id: 'new', label: 'New', color: 'bg-rose-500', head: 'text-rose-600' },
  { id: 'preparing', label: 'Preparing', color: 'bg-saffron-500', head: 'text-saffron-600' },
  { id: 'ready', label: 'Ready', color: 'bg-brand-500', head: 'text-brand-700' },
  { id: 'served', label: 'Served', color: 'bg-ink-400', head: 'text-ink-500' }
]

const chTone: Record<Channel, 'green' | 'blue' | 'violet' | 'amber' | 'red' | 'gray'> = { 'Dine In': 'green', Takeaway: 'blue', Delivery: 'violet', Swiggy: 'amber', Zomato: 'red', QR: 'gray' }

function beep() {
  try {
    const ctx = new AudioContext()
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.connect(g)
    g.connect(ctx.destination)
    o.frequency.value = 880
    g.gain.setValueAtTime(0.15, ctx.currentTime)
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35)
    o.start()
    o.stop(ctx.currentTime + 0.35)
  } catch {
    /* audio blocked until first interaction */
  }
}

function KotCard({ k, now, dark }: { k: Kot; now: number; dark: boolean }) {
  const { advanceKot, toast, print } = usePos()
  const elapsed = mins(now - k.createdAt)
  const target = 15
  const pct = Math.min(100, (elapsed / target) * 100)
  const overdue = k.status !== 'served' && k.status !== 'ready' && elapsed > target
  const [done, setDone] = useState<number[]>([])
  const action = { new: { label: 'Start', icon: Play, tone: 'dark' as const }, preparing: { label: 'Mark ready', icon: CheckCheck, tone: 'primary' as const }, ready: { label: 'Served', icon: UtensilsCrossed, tone: 'soft' as const }, served: null }[k.status]
  return (
    <motion.div
      layout
      layoutId={k.id}
      initial={{ opacity: 0, y: -16, scale: 0.96 }}
      animate={{ opacity: k.status === 'served' ? 0.65 : 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      transition={softSpring}
      className={cn('overflow-hidden rounded-2xl ring-1', dark ? 'bg-ink-800 text-white ring-white/10' : 'bg-white shadow-(--shadow-card) ring-ink-100', overdue && 'ring-2 ring-rose-400')}
    >
      {overdue && <motion.div animate={{ opacity: [0.5, 1, 0.5] }} transition={{ duration: 1.2, repeat: Infinity }} className="bg-rose-500 py-0.5 text-center text-[10px] font-bold tracking-wider text-white">OVERDUE · {elapsed - target}m LATE</motion.div>}
      <div className="p-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-[15px] font-extrabold">{k.label}</span>
            </div>
            <div className={cn('text-[11px]', dark ? 'text-ink-300' : 'text-ink-400')}>KOT #{k.no} · {k.station}</div>
          </div>
          <div className="text-right">
            <Badge tone={chTone[k.channel]}>{k.channel}</Badge>
            <div className={cn('mt-1 flex items-center justify-end gap-1 text-xs font-bold tabular', overdue ? 'text-rose-500' : dark ? 'text-ink-200' : 'text-ink-600')}><Timer size={12} />{elapsed}m</div>
          </div>
        </div>
        {k.status !== 'served' && (
          <div className={cn('mt-2 h-1 overflow-hidden rounded-full', dark ? 'bg-white/10' : 'bg-ink-100')}>
            <motion.div animate={{ width: `${k.status === 'ready' ? 100 : pct}%` }} transition={{ duration: 0.6 }} className={cn('h-full rounded-full', k.status === 'ready' ? 'bg-brand-500' : overdue ? 'bg-rose-500' : 'bg-saffron-400')} />
          </div>
        )}
        <div className="mt-2.5 space-y-1">
          {k.items.map((it, i) => {
            const struck = done.includes(i) || k.status === 'ready' || k.status === 'served'
            return (
              <button key={i} onClick={() => setDone(done.includes(i) ? done.filter((x) => x !== i) : [...done, i])} className="flex w-full items-center gap-2 text-left text-[13.5px]">
                <span className={cn('grid h-6 min-w-6 place-items-center rounded-md px-1 text-xs font-extrabold tabular', dark ? 'bg-white/10' : 'bg-ink-100')}>{it.qty}</span>
                <VegDot veg={it.veg} />
                <span className={cn('flex-1 font-semibold transition', struck && 'text-ink-400 line-through')}>{it.name}</span>
              </button>
            )
          })}
        </div>
        {(k.note || k.items.some((i) => i.note)) && (
          <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-saffron-50 p-2 text-[11.5px] font-medium text-saffron-600">
            <StickyNote size={13} className="mt-0.5 shrink-0" />
            {[k.note, ...k.items.filter((i) => i.note).map((i) => `${i.name}: ${i.note}`)].filter(Boolean).join(' · ')}
          </div>
        )}
        {action && (
          <div className="mt-3 flex gap-2">
            <Button size="sm" tone={action.tone} className="flex-1" onClick={() => advanceKot(k.id)}>
              <action.icon size={14} /> {action.label}
            </Button>
            <Button size="sm" tone="secondary" onClick={() => print({ kind: 'kot', kotId: k.id })} title="Print KOT">
              <Printer size={14} />
            </Button>
            {k.status === 'ready' && (
              <Button size="sm" tone="secondary" onClick={() => toast({ title: `Server called for ${k.label}`, body: 'Captain app notified', tone: 'info' })}>
                <Bell size={14} />
              </Button>
            )}
          </div>
        )}
      </div>
    </motion.div>
  )
}

export default function Kitchen() {
  const { kots, screen } = usePos()
  const [channel, setChannel] = useState<'all' | 'dine' | 'take' | 'online'>('all')
  const [station, setStation] = useState<Station | 'all'>('all')
  const [full, setFull] = useState(false)
  const [sound, setSound] = useState(true)
  const [mobileCol, setMobileCol] = useState<KotStatus>('new')
  const now = useNow(10000)
  const desktop = useMedia('(min-width: 1024px)')

  const filtered = useMemo(
    () =>
      kots.filter((k) => {
        if (station !== 'all' && k.station !== station) return false
        if (channel === 'dine') return k.channel === 'Dine In' || k.channel === 'QR'
        if (channel === 'take') return k.channel === 'Takeaway'
        if (channel === 'online') return ['Swiggy', 'Zomato', 'Delivery'].includes(k.channel)
        return true
      }),
    [kots, channel, station]
  )

  // sound for new KOTs
  const seen = useRef(kots.length)
  useEffect(() => {
    if (kots.length > seen.current && sound && screen === 'kitchen') beep()
    seen.current = kots.length
  }, [kots.length, sound, screen])

  const active = kots.filter((k) => k.status === 'preparing' || k.status === 'ready')
  const avgPrep = active.length ? Math.round(active.reduce((s, k) => s + mins((k.readyAt ?? now) - (k.startedAt ?? k.createdAt)), 0) / active.length) : 0
  const servedToday = kots.filter((k) => k.status === 'served')

  const board = (
    <>
      <div className={cn('mb-3 flex flex-wrap items-center gap-2', full && 'px-4 pt-4')}>
        <Segmented id="k-ch" value={channel} onChange={setChannel} options={[{ value: 'all', label: 'All' }, { value: 'dine', label: 'Dine-in' }, { value: 'take', label: 'Takeaway' }, { value: 'online', label: 'Delivery' }]} />
        <Segmented id="k-st" value={station} onChange={setStation} options={[{ value: 'all', label: 'All stations' }, ...(['Tandoor', 'Main', 'Bar', 'Dessert'] as Station[]).map((s) => ({ value: s, label: s }))]} />
        <div className="ml-auto flex gap-2">
          <Button tone={full ? 'dark' : 'secondary'} size="md" onClick={() => setSound(!sound)} title="Sound for new KOTs">{sound ? <Volume2 size={16} /> : <VolumeX size={16} />}</Button>
          <Button tone={full ? 'primary' : 'secondary'} onClick={() => setFull(!full)}>{full ? <Minimize size={16} /> : <Maximize size={16} />}<span className="hidden sm:inline">{full ? 'Exit' : 'Full screen'}</span></Button>
        </div>
      </div>
      {!desktop && (
        <Segmented id="k-mcol" className={cn('mb-3 w-full', full && 'mx-4 w-auto')} value={mobileCol} onChange={setMobileCol} options={cols.map((c) => ({ value: c.id, label: c.label, count: filtered.filter((k) => k.status === c.id).length }))} />
      )}
      <div className={cn('grid gap-3', desktop ? 'grid-cols-4' : 'grid-cols-1 sm:grid-cols-2', full && 'px-4 pb-4')}>
        {(desktop ? cols : cols.filter((c) => c.id === mobileCol)).map((c) => {
          const list = filtered.filter((k) => k.status === c.id).sort((a, b) => a.createdAt - b.createdAt)
          return (
            <div key={c.id} className={cn('flex min-h-[200px] flex-col rounded-2xl p-2', full ? 'bg-ink-900/60' : 'bg-ink-100/60', !desktop && 'sm:col-span-2')}>
              {desktop && (
                <div className="mb-2 flex items-center gap-2 px-1.5 pt-1">
                  <span className={cn('size-2.5 rounded-full', c.color)} />
                  <span className={cn('text-sm font-bold', full ? 'text-white' : c.head)}>{c.label}</span>
                  <motion.span key={list.length} initial={{ scale: 1.4 }} animate={{ scale: 1 }} className={cn('ml-auto grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-xs font-bold tabular', full ? 'bg-white/10 text-white' : 'bg-white text-ink-700')}>{list.length}</motion.span>
                </div>
              )}
              <div className={cn('flex flex-col gap-2', !desktop && 'sm:grid sm:grid-cols-2')}>
                <AnimatePresence mode="popLayout">
                  {list.map((k) => <KotCard key={k.id} k={k} now={now} dark={full} />)}
                </AnimatePresence>
                {list.length === 0 && <div className={cn('py-8 text-center text-xs', full ? 'text-ink-400' : 'text-ink-400')}>Nothing here</div>}
              </div>
            </div>
          )
        })}
      </div>
    </>
  )

  return (
    <>
      <div className="scroll-thin h-full overflow-y-auto px-3 pt-3 pb-28 sm:px-5 sm:pt-5 lg:pb-6">
        <div className="mb-4">
          <h1 className="flex items-center gap-2 text-xl font-extrabold tracking-tight sm:text-2xl"><ChefHat className="text-brand-500" /> Kitchen OS</h1>
          <p className="mt-0.5 text-[13px] text-ink-500">Tickets arrive from POS, captains, QR and delivery apps over the local network, even offline.</p>
        </div>
        <div className="mb-4 grid grid-cols-2 gap-3 xl:grid-cols-4">
          <StatCard index={0} label="New KOTs" value={kots.filter((k) => k.status === 'new').length} icon={<Soup size={20} />} tone="red" />
          <StatCard index={1} label="Preparing" value={kots.filter((k) => k.status === 'preparing').length} icon={<Flame size={20} />} tone="amber" />
          <StatCard index={2} label="Ready to serve" value={kots.filter((k) => k.status === 'ready').length} icon={<CheckCheck size={20} />} tone="green" />
          <StatCard index={3} label="Avg prep time" value={avgPrep} format={(n) => `${Math.round(n)} min`} icon={<Timer size={20} />} tone="blue" sub={`${servedToday.length} served this session`} />
        </div>
        {!full && board}
      </div>
      <AnimatePresence>
        {full && (
          <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.98 }} className="scroll-thin fixed inset-0 z-50 overflow-y-auto bg-ink-900">
            {board}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
