import { ItemPhoto } from '@/components/ItemPhoto'
import { useMemo, useState, type ReactNode } from 'react'
import { motion } from 'motion/react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Flame, Bike, ConciergeBell, IndianRupee, TrendingUp, BarChart3, PieChart as PieIcon, Trophy, Sparkles, Receipt, ArrowRight, Clock3, Wallet, Boxes } from 'lucide-react'
import { usePos, totals, type Channel } from '@/store/pos'
import { SectionTitle, Segmented, Badge, VegDot, Button, AnimatedNumber } from '@/components/ui'
import { CalmCard } from '@/components/CalmCard'
import { staff } from '@/data/seed'
import { useOps } from '@/store/ops'
import { inr as inrRaw, compactInr as compactRaw, clock, cn } from '@/lib/format'
import { useShow } from '@/lib/access'

// Team members whose "Sales figures" button is hidden see dots instead of rupee amounts.
let hideMoney = false
const inr: typeof inrRaw = (...a) => (hideMoney ? '₹ ••••' : inrRaw(...a))
const compactInr: typeof compactRaw = (...a) => (hideMoney ? '•••' : compactRaw(...a))

const channelColors: Record<Channel, string> = {
  'Dine In': '#0fb866',
  Takeaway: '#f99307',
  Delivery: '#0b4d31',
  Swiggy: '#fb923c',
  Zomato: '#f43f5e',
  QR: '#ffb02e'
}

function ChartTip({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl bg-ink-900 px-3 py-2 text-xs text-white shadow-xl">
      <div className="mb-1 font-bold text-ink-300">{label}</div>
      {payload.map((p) => (
        <div key={p.name} className="flex items-center gap-2">
          <span className="size-2 rounded-full" style={{ background: p.color }} />
          <span className="capitalize">{p.name}</span>
          <span className="ml-auto pl-3 font-bold">{typeof p.value === 'number' && p.value > 500 ? inr(p.value) : p.value}</span>
        </div>
      ))}
    </div>
  )
}

const payColors: Record<string, string> = { Cash: '#ffb02e', UPI: '#0fb866', Card: '#0b4d31', Online: '#6ce6a5' }

/** Stat tile with a small trend line underneath. */
function MiniStat({ label, value, format, icon, tone, delta, sub, spark, index }: { label: string; value: number; format?: (n: number) => string; icon: ReactNode; tone: 'green' | 'saffron' | 'deep' | 'mint'; delta?: number; sub?: string; spark?: number[]; index: number }) {
  const t = {
    green: { icon: 'bg-brand-500 text-white shadow-(--shadow-glow)', stroke: '#0fb866', blob: 'bg-brand-400/15' },
    saffron: { icon: 'bg-saffron-400 text-white shadow-[0_8px_20px_-6px_rgb(249_147_7/0.5)]', stroke: '#f99307', blob: 'bg-saffron-400/15' },
    deep: { icon: 'bg-brand-900 text-brand-300', stroke: '#0b4d31', blob: 'bg-brand-800/10' },
    mint: { icon: 'bg-brand-50 text-brand-700 ring-1 ring-brand-100', stroke: '#31d17f', blob: 'bg-brand-200/25' }
  }[tone]
  const id = `sp-${label.replace(/\W/g, '')}`
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: index * 0.04 }} whileHover={{ y: -2 }} className="card relative flex min-w-0 flex-col overflow-hidden p-3.5 sm:p-4">
      <span aria-hidden className={cn('pointer-events-none absolute -top-8 -right-8 size-24 rounded-full', t.blob)} />
      <div className="relative flex items-center gap-3">
        <div className={cn('grid size-10 shrink-0 place-items-center rounded-xl', t.icon)}>{icon}</div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-semibold text-ink-500">{label}</div>
          <div className="flex flex-wrap items-baseline gap-x-2">
            <AnimatedNumber value={value} format={format} className="text-xl font-extrabold tracking-tight sm:text-[22px]" />
            {delta !== undefined && <span className={cn('text-[11px] font-bold', delta >= 0 ? 'text-brand-600' : 'text-rose-500')}>{delta >= 0 ? '▲' : '▼'} {Math.abs(delta)}%</span>}
          </div>
        </div>
      </div>
      <div className="relative mt-auto flex items-end gap-2 pt-1.5">
        {sub && <div className="min-w-0 flex-1 truncate text-[11px] text-ink-400">{sub}</div>}
        {spark && spark.some((n) => n > 0) && (
          <div className="h-7 w-24 shrink-0">
            <ResponsiveContainer>
              <AreaChart data={spark.map((v, i) => ({ i, v }))} margin={{ top: 2, bottom: 0, left: 0, right: 0 }}>
                <defs>
                  <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={t.stroke} stopOpacity={0.35} />
                    <stop offset="100%" stopColor={t.stroke} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <Area type="monotone" dataKey="v" stroke={t.stroke} strokeWidth={2} fill={`url(#${id})`} isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </motion.div>
  )
}

export default function Dashboard() {
  const { orders, kots, menu, go, staffId } = usePos()
  hideMoney = !useShow('dash.sales')
  const [range, setRange] = useState<'today' | 'week'>('today')
  const [salesView, setSalesView] = useState<'total' | 'hour'>('total')
  const [itemsTab, setItemsTab] = useState<'top' | 'low'>('top')
  const [hover, setHover] = useState<string | null>(null)
  const rawMaterials = useOps((s) => s.rawMaterials)

  const data = useMemo(() => {
    const start = new Date()
    start.setHours(0, 0, 0, 0)
    const t0 = start.getTime()
    const y0 = t0 - 86400000
    const paid = orders.filter((o) => o.status === 'paid' && o.paidAt)
    const today = paid.filter((o) => o.paidAt! >= t0)
    const yday = paid.filter((o) => o.paidAt! >= y0 && o.paidAt! < t0)
    const sum = (os: typeof paid) => os.reduce((s, o) => s + totals(o.lines, o.discountPct).total, 0)
    const salesToday = sum(today)
    // compare against yesterday up to the same time of day
    const salesYday = sum(yday.filter((o) => o.paidAt! - y0 <= Date.now() - t0))

    const hours = Array.from({ length: 14 }, (_, i) => i + 10)
    let cT = 0
    let cY = 0
    const nowH = new Date().getHours()
    const hourLabel = (h: number) => (h > 12 ? `${h - 12} PM` : h === 12 ? '12 PM' : `${h} AM`)
    const hourly = hours.map((h) => {
      const inH = today.filter((o) => new Date(o.paidAt!).getHours() === h)
      const yH = yday.filter((o) => new Date(o.paidAt!).getHours() === h)
      const sT = sum(inH)
      const sY = sum(yH)
      cT += sT
      cY += sY
      return { hour: hourLabel(h), h, today: h <= nowH ? cT : null, yesterday: cY, sales: h <= nowH ? sT : null, ysales: sY, bills: inH.length }
    })
    const peak = hourly.reduce((a, b) => ((b.sales ?? 0) > (a.sales ?? 0) ? b : a), hourly[0])

    // Busy hours: bills in each hour over the last 7 days.
    const heat = Array.from({ length: 7 }, (_, i) => {
      const d0 = t0 - (6 - i) * 86400000
      const inDay = paid.filter((o) => o.paidAt! >= d0 && o.paidAt! < d0 + 86400000)
      return { day: i === 6 ? 'Today' : new Date(d0).toLocaleDateString('en-IN', { weekday: 'short' }), cells: hours.map((h) => inDay.filter((o) => new Date(o.paidAt!).getHours() === h).length) }
    })
    const heatMax = Math.max(1, ...heat.flatMap((r) => r.cells))
    let busiest = { day: '', h: 0, n: 0 }
    for (const r of heat) r.cells.forEach((n, j) => n > busiest.n && (busiest = { day: r.day, h: hours[j], n }))

    const pm = new Map<string, number>()
    for (const o of today) pm.set(o.payMode ?? 'Cash', (pm.get(o.payMode ?? 'Cash') ?? 0) + totals(o.lines, o.discountPct).total)
    const payments = [...pm].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value)

    // Paid bills per day for the last 7 days (ending today), with the same weekday a week earlier.
    const weekly = Array.from({ length: 7 }, (_, i) => {
      const d0 = t0 - (6 - i) * 86400000
      const count = (from: number) => paid.filter((o) => o.paidAt! >= from && o.paidAt! < from + 86400000).length
      return { day: new Date(d0).toLocaleDateString('en-IN', { weekday: 'short' }), 'this week': count(d0), 'last week': count(d0 - 7 * 86400000), today: i === 6 }
    })

    const ch = new Map<Channel, number>()
    for (const o of [...today, ...orders.filter((o) => o.status === 'open')]) ch.set(o.channel, (ch.get(o.channel) ?? 0) + totals(o.lines, o.discountPct).total)
    const channels = [...ch].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value)

    const itemCount = new Map<string, number>()
    for (const o of today) for (const l of o.lines) itemCount.set(l.itemId, (itemCount.get(l.itemId) ?? 0) + l.qty)
    const top = [...itemCount].sort((a, b) => b[1] - a[1]).map(([id, qty]) => ({ item: menu.find((m) => m.id === id)!, qty })).filter((x) => x.item).slice(0, 6)

    return {
      salesToday,
      delta: salesYday ? Math.round(((salesToday - salesYday) / salesYday) * 1000) / 10 : 0,
      ordersToday: today.length,
      avgTicket: today.length ? Math.round(salesToday / today.length) : 0,
      hourly,
      peak,
      hours,
      heat,
      heatMax,
      busiest,
      payments,
      weekly,
      channels,
      top,
      recent: [...today].sort((a, b) => b.paidAt! - a.paidAt!).slice(0, 7)
    }
  }, [orders, menu])

  // Only today's kitchen: tickets left open from earlier days don't count.
  const since = Date.now() - 12 * 3600000
  const liveKots = kots.filter((k) => k.createdAt >= since)
  const preparing = liveKots.filter((k) => k.status === 'preparing' || k.status === 'new').length
  const ready = liveKots.filter((k) => k.status === 'ready').length
  const served = data.ordersToday
  // Low stock comes from Inventory (raw materials under their minimum), not from the menu.
  const lowStock = rawMaterials.filter((r) => r.stock < r.min).sort((a, b) => a.stock / (a.min || 1) - b.stock / (b.min || 1))
  const totalCh = data.channels.reduce((s, c) => s + c.value, 0)
  const totalPay = data.payments.reduce((s, c) => s + c.value, 0)
  const topMax = Math.max(1, ...data.top.map((x) => x.qty))
  const me = staff.find((x) => x.id === staffId)
  const sparkSales = data.hourly.map((h) => h.sales ?? 0)
  const sparkBills = data.hourly.map((h) => h.bills)
  const kitchenLoad = liveKots.filter((k) => k.status !== 'served').map((k) => Math.round((Date.now() - k.createdAt) / 60000))
  const avgWait = kitchenLoad.length ? Math.round(kitchenLoad.reduce((a, b) => a + b, 0) / kitchenLoad.length) : 0
  const avgHour = (() => {
    const v = data.hourly.filter((h) => h.sales !== null && h.sales > 0)
    return v.length ? v.reduce((a, b) => a + (b.sales ?? 0), 0) / v.length : 0
  })()
  const hourName = (h: number) => (h > 12 ? `${h - 12} PM` : h === 12 ? '12 PM' : `${h} AM`)

  const card = 'card flex min-h-0 flex-col p-4'
  const enter = (d: number) => ({ initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.25, delay: d } })
  const axis = { tickLine: false, axisLine: false, tick: { fontSize: 11, fill: '#8a9893' } }

  // Desktop: everything fits one screen (top row + two equal rows of cards). Phone/tablet: scrolls.
  return (
    <div className="scroll-thin h-full overflow-y-auto px-3 pt-3 pb-[calc(var(--bb-h)+1.5rem)] sm:px-4 sm:pt-4 lg:pb-4">
      <h1 className="sr-only">Dashboard</h1>
      <div className="flex flex-col gap-3 xl:grid xl:min-h-full xl:grid-cols-12 xl:grid-rows-[auto_minmax(300px,1fr)_minmax(280px,1fr)]">
        <div className="grid grid-cols-2 gap-3 xl:col-span-12 xl:grid-cols-[repeat(4,minmax(0,1fr))_minmax(0,1.3fr)]">
          <CalmCard name={me?.name} kots={preparing} className="col-span-2 xl:order-last xl:col-span-1" />
          <MiniStat index={0} label="Today's sales" value={data.salesToday} format={(n) => inr(Math.round(n))} icon={<IndianRupee size={20} />} tone="green" delta={data.delta} sub={(data.peak.sales ?? 0) > 0 ? `Busiest at ${data.peak.hour}` : "No sales yet today"} spark={sparkSales} />
          <MiniStat index={1} label="Preparing" value={preparing} icon={<Flame size={20} />} tone="saffron" sub={preparing ? `Avg wait ${avgWait} min` : 'KOTs in the kitchen'} />
          <MiniStat index={2} label="Ready for pick-up" value={ready} icon={<Bike size={20} />} tone="deep" sub="Waiting for server or rider" />
          <MiniStat index={3} label="Bills today" value={served} icon={<ConciergeBell size={20} />} tone="mint" sub={`Avg ticket ${inr(data.avgTicket)}`} spark={sparkBills} />
        </div>

        <motion.div {...enter(0.05)} className={cn(card, 'xl:col-span-6')}>
          <SectionTitle
            icon={<TrendingUp size={18} />}
            right={<Segmented id="dash-sales" size="sm" value={salesView} onChange={setSalesView} options={[{ value: 'total', label: 'Running total' }, { value: 'hour', label: 'Per hour' }]} />}
          >
            Sales overview
          </SectionTitle>
          <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            <span className="flex items-center gap-1.5 font-semibold"><span className="size-2 rounded-full bg-brand-500" />Today <b className="tabular">{inr(Math.round(data.salesToday))}</b></span>
            <span className="flex items-center gap-1.5 text-ink-500"><span className="h-0.5 w-3 rounded bg-saffron-500" />Yesterday</span>
            <Badge tone={data.delta >= 0 ? 'green' : 'red'}>{data.delta >= 0 ? '+' : ''}{data.delta}% vs yesterday</Badge>
            {(data.peak.sales ?? 0) > 0 && <span className="ml-auto flex items-center gap-1 text-ink-500"><Clock3 size={13} /> Peak {data.peak.hour} · <b className="text-ink-800 tabular">{compactInr(data.peak.sales ?? 0)}</b></span>}
          </div>
          <div className="h-56 min-h-0 xl:h-auto xl:flex-1">
            <ResponsiveContainer>
              {salesView === 'total' ? (
                <AreaChart data={data.hourly} margin={{ left: -12, right: 8, top: 12 }}>
                  <defs>
                    <linearGradient id="gToday" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#0fb866" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#0fb866" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="gLine" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#31d17f" />
                      <stop offset="100%" stopColor="#077744" />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="#e9edeb" strokeDasharray="4 4" />
                  <XAxis dataKey="hour" {...axis} interval="preserveStartEnd" />
                  <YAxis {...axis} tickFormatter={compactInr} width={52} />
                  <Tooltip content={<ChartTip />} cursor={{ stroke: '#0fb866', strokeDasharray: '4 4' }} />
                  <Area type="monotone" dataKey="yesterday" stroke="#f99307" strokeWidth={2} strokeDasharray="5 5" fill="none" animationDuration={600} />
                  <Area type="monotone" dataKey="today" stroke="url(#gLine)" strokeWidth={3} fill="url(#gToday)" animationDuration={800} activeDot={{ r: 6, strokeWidth: 3, stroke: '#fff', fill: '#0fb866' }} connectNulls={false} />
                </AreaChart>
              ) : (
                <BarChart data={data.hourly} margin={{ left: -12, right: 8, top: 12 }} barGap={2}>
                  <defs>
                    <linearGradient id="gBar" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#31d17f" />
                      <stop offset="100%" stopColor="#059652" />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="#e9edeb" strokeDasharray="4 4" />
                  <XAxis dataKey="hour" {...axis} interval="preserveStartEnd" />
                  <YAxis {...axis} tickFormatter={compactInr} width={52} />
                  <Tooltip content={<ChartTip />} cursor={{ fill: '#f4f6f5', radius: 8 }} />
                  {avgHour > 0 && <ReferenceLine y={avgHour} stroke="#0b4d31" strokeDasharray="4 4" strokeOpacity={0.5} label={{ value: 'avg', position: 'insideTopRight', fontSize: 10, fill: '#0b4d31' }} />}
                  <Bar dataKey="ysales" name="yesterday" fill="#ffeac6" radius={[6, 6, 2, 2]} animationDuration={500} />
                  <Bar dataKey="sales" name="today" fill="url(#gBar)" radius={[6, 6, 2, 2]} animationDuration={600} />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </motion.div>

        <motion.div {...enter(0.08)} className={cn(card, 'xl:col-span-3')}>
          <SectionTitle icon={<Flame size={18} />}>Busy hours</SectionTitle>
          <div className="mb-2 h-4 truncate text-xs text-ink-500">
            {hover ?? (data.busiest.n ? <>Busiest: <b className="text-ink-800">{data.busiest.day} {hourName(data.busiest.h)}</b> · {data.busiest.n} bills</> : 'Bills by hour over the last 7 days')}
          </div>
          <div className="flex min-h-0 flex-1 flex-col justify-center gap-[3px]" onMouseLeave={() => setHover(null)}>
            {data.heat.map((r) => (
              <div key={r.day} className="flex min-h-0 flex-1 items-center gap-1.5">
                <span className={cn('w-9 shrink-0 text-[10px] font-semibold', r.day === 'Today' ? 'text-brand-700' : 'text-ink-400')}>{r.day}</span>
                <div className="grid h-full max-h-7 min-h-3 flex-1 gap-[3px]" style={{ gridTemplateColumns: `repeat(${data.hours.length}, minmax(0, 1fr))` }}>
                  {r.cells.map((n, j) => {
                    const v = n / data.heatMax
                    return (
                      <motion.span
                        key={j}
                        initial={{ opacity: 0, scale: 0.6 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ duration: 0.3, delay: 0.1 + j * 0.012 }}
                        onMouseEnter={() => setHover(`${r.day} ${hourName(data.hours[j])}: ${n} bill${n === 1 ? '' : 's'}`)}
                        className="rounded-[5px] transition-transform hover:scale-110 hover:ring-2 hover:ring-brand-700/40"
                        style={{ background: n ? `rgba(15,184,102,${0.15 + v * 0.85})` : '#eef2f0' }}
                      />
                    )
                  })}
                </div>
              </div>
            ))}
            <div className="flex items-center gap-1.5 pt-1">
              <span className="w-9 shrink-0" />
              <div className="flex flex-1 justify-between text-[10px] text-ink-400">
                {data.hours.filter((_, i) => i % 3 === 0).map((h) => <span key={h}>{hourName(h).replace(' ', '')}</span>)}
              </div>
            </div>
          </div>
          <div className="mt-2 flex items-center justify-end gap-1 text-[10px] text-ink-400">
            Less {[0.15, 0.4, 0.65, 1].map((o) => <span key={o} className="size-2.5 rounded-[3px]" style={{ background: `rgba(15,184,102,${o})` }} />)} More
          </div>
        </motion.div>

        <motion.div {...enter(0.11)} className={cn(card, 'xl:col-span-3')}>
          <SectionTitle icon={<PieIcon size={18} />}>Channel split</SectionTitle>
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 sm:flex-row xl:flex-col 2xl:flex-row">
            <div className="relative size-36 shrink-0">
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={totalCh ? data.channels : [{ name: 'None', value: 1 }]} dataKey="value" nameKey="name" innerRadius={50} outerRadius={70} paddingAngle={totalCh ? 3 : 0} cornerRadius={8} stroke="none" animationDuration={700} startAngle={90} endAngle={-270}>
                    {(totalCh ? data.channels : [{ name: 'None', value: 1 }]).map((c) => (
                      <Cell key={c.name} fill={channelColors[c.name as Channel] ?? '#eef2f0'} />
                    ))}
                  </Pie>
                  {totalCh > 0 && <Tooltip content={<ChartTip />} />}
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
                <div>
                  <div className="text-[10px] font-semibold tracking-wide text-ink-400">TOTAL</div>
                  <div className="text-base font-extrabold tabular">{compactInr(totalCh)}</div>
                  <div className="text-[10px] text-ink-400">{data.channels.length} channels</div>
                </div>
              </div>
            </div>
            <div className="w-full min-w-0 flex-1 space-y-1.5">
              {data.channels.slice(0, 5).map((c) => (
                <div key={c.name} className="text-xs">
                  <div className="mb-0.5 flex items-center gap-2">
                    <span className="size-2 rounded-full" style={{ background: channelColors[c.name as Channel] }} />
                    <span className="font-semibold">{c.name}</span>
                    <span className="ml-auto text-ink-400 tabular">{compactInr(c.value)}</span>
                    <span className="w-8 text-right font-bold tabular">{Math.round((c.value / totalCh) * 100)}%</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-ink-100">
                    <motion.div initial={{ width: 0 }} animate={{ width: `${(c.value / totalCh) * 100}%` }} transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }} className="h-full rounded-full" style={{ background: channelColors[c.name as Channel] }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </motion.div>

        <motion.div {...enter(0.14)} className={cn(card, 'xl:col-span-3')}>
          <SectionTitle
            icon={<Trophy size={18} />}
            right={<Segmented id="dash-items" size="sm" value={itemsTab} onChange={setItemsTab} options={[{ value: 'top', label: 'Top' }, { value: 'low', label: 'Low stock', count: lowStock.length || undefined }]} />}
          >
            Items
          </SectionTitle>
          <div className="scroll-thin min-h-0 flex-1 space-y-2.5 overflow-y-auto">
            {itemsTab === 'top' ? (
              data.top.length ? (
                data.top.map(({ item, qty }, i) => (
                  <div key={item.id} className="flex items-center gap-3">
                    <span className={cn('grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-bold', i === 0 ? 'bg-saffron-400 text-white' : i < 3 ? 'bg-brand-100 text-brand-800' : 'text-ink-300')}>{i + 1}</span>
                    <ItemPhoto item={item} className="size-9" emojiClass="text-lg" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 truncate text-[13px] font-semibold"><VegDot veg={item.veg} />{item.name}</div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ink-100">
                        <motion.div initial={{ width: 0 }} animate={{ width: `${(qty / topMax) * 100}%` }} transition={{ duration: 0.6, delay: i * 0.05 }} className="h-full rounded-full bg-gradient-to-r from-brand-300 to-brand-600" />
                      </div>
                    </div>
                    <span className="w-6 text-right text-sm font-bold tabular">{qty}</span>
                  </div>
                ))
              ) : (
                <div className="grid h-full place-items-center text-xs text-ink-400">No sales yet today</div>
              )
            ) : lowStock.length ? (
              lowStock.map((m) => (
                <button key={m.id} onClick={() => go('inventory', 'stock')} className="flex w-full items-center gap-3 rounded-xl bg-rose-50/60 p-2 text-left ring-1 ring-rose-100 hover:ring-rose-200">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white text-rose-500 ring-1 ring-rose-100"><Boxes size={15} /></span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-semibold">{m.name}</div>
                    <div className="mt-1 h-1 overflow-hidden rounded-full bg-rose-100">
                      <div style={{ width: `${Math.min(100, (m.stock / (m.min || 1)) * 100)}%` }} className="h-full bg-rose-400" />
                    </div>
                  </div>
                  <span className="text-right text-[11px] leading-tight font-bold text-rose-600 tabular">{+m.stock.toFixed(2)} {m.unit}<span className="block font-medium text-ink-400">min {m.min}</span></span>
                </button>
              ))
            ) : (
              <div className="grid h-full place-items-center px-4 text-center text-xs text-ink-400">{rawMaterials.length ? 'Everything is above its minimum' : 'Add raw materials in Inventory to see low stock here'}</div>
            )}
          </div>
          <button onClick={() => go('ai')} className="mt-2 flex items-center gap-2 rounded-xl bg-gradient-to-br from-brand-50 to-saffron-50 p-2.5 text-left text-xs font-semibold text-ink-700 ring-1 ring-brand-100 hover:ring-brand-300">
            <Sparkles size={15} className="shrink-0 text-brand-500" /> Stock forecast and menu insights <ArrowRight size={13} className="ml-auto" />
          </button>
        </motion.div>

        <motion.div {...enter(0.17)} className={cn(card, 'xl:col-span-3')}>
          <SectionTitle icon={<BarChart3 size={18} />} right={<Segmented id="dash-range" size="sm" value={range} onChange={setRange} options={[{ value: 'today', label: 'Week' }, { value: 'week', label: 'Compare' }]} />}>
            Orders
          </SectionTitle>
          <div className="h-44 min-h-0 xl:h-auto xl:flex-1">
            <ResponsiveContainer>
              <BarChart data={data.weekly} margin={{ left: -24, right: 4, top: 10 }} barGap={3}>
                <defs>
                  <linearGradient id="gWeek" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#6ce6a5" />
                    <stop offset="100%" stopColor="#a6f3c6" />
                  </linearGradient>
                  <linearGradient id="gWeekToday" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0fb866" />
                    <stop offset="100%" stopColor="#077744" />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="#e9edeb" strokeDasharray="4 4" />
                <XAxis dataKey="day" {...axis} />
                <YAxis allowDecimals={false} {...axis} />
                <Tooltip content={<ChartTip />} cursor={{ fill: '#f4f6f5', radius: 8 }} />
                {range === 'week' && <Bar dataKey="last week" fill="#ffeac6" radius={[6, 6, 6, 6]} animationDuration={500} />}
                <Bar dataKey="this week" radius={[6, 6, 6, 6]} animationDuration={600}>
                  {data.weekly.map((d) => (
                    <Cell key={d.day} fill={d.today ? 'url(#gWeekToday)' : 'url(#gWeek)'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 border-t border-ink-100 pt-2.5">
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-ink-500"><Wallet size={13} /> Payments today</div>
            <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-ink-100">
              {data.payments.map((p, i) => (
                <motion.span key={p.name} initial={{ width: 0 }} animate={{ width: `${(p.value / totalPay) * 100}%` }} transition={{ duration: 0.6, delay: 0.1 + i * 0.08 }} className="h-full first:rounded-l-full last:rounded-r-full" style={{ background: payColors[p.name] ?? '#8a9893' }} />
              ))}
            </div>
            <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px]">
              {data.payments.length ? data.payments.map((p) => (
                <span key={p.name} className="flex items-center gap-1"><span className="size-2 rounded-full" style={{ background: payColors[p.name] ?? '#8a9893' }} />{p.name} <b className="tabular">{compactInr(p.value)}</b></span>
              )) : <span className="text-ink-400">No payments yet</span>}
            </div>
          </div>
        </motion.div>

        <motion.div {...enter(0.2)} className={cn(card, 'xl:col-span-6')}>
          <SectionTitle icon={<Receipt size={18} />} right={<Button size="sm" tone="ghost" onClick={() => go('orders')}>View all <ArrowRight size={14} /></Button>}>
            Recent bills
          </SectionTitle>
          <div className="scroll-thin -mx-2 min-h-0 flex-1 overflow-auto">
            <table className="w-full min-w-[520px] text-left text-[13px]">
              <thead className="sticky top-0 bg-white text-[11px] font-bold tracking-wide text-ink-400 uppercase">
                <tr>
                  <th className="px-2 py-1.5">Bill</th>
                  <th className="px-2 py-1.5">Channel</th>
                  <th className="px-2 py-1.5">Items</th>
                  <th className="px-2 py-1.5">Paid</th>
                  <th className="px-2 py-1.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {data.recent.map((o, i) => (
                  <motion.tr key={o.id} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2 + i * 0.03 }} className="border-t border-ink-100 transition-colors hover:bg-brand-50/50">
                    <td className="px-2 py-2 font-semibold tabular">{o.billNo}</td>
                    <td className="px-2 py-2">
                      <span className="inline-flex items-center gap-1.5 font-medium"><span className="size-2 rounded-full" style={{ background: channelColors[o.channel] }} />{o.channel}{o.tableId && <span className="text-ink-400">· {o.tableId}</span>}</span>
                    </td>
                    <td className="max-w-48 truncate px-2 py-2 text-ink-500">{o.lines.map((l) => `${l.qty}× ${l.name}`).join(', ')}</td>
                    <td className="px-2 py-2"><Badge tone={o.payMode === 'Cash' ? 'amber' : o.payMode === 'Card' ? 'violet' : o.payMode === 'Online' ? 'green' : 'blue'}>{o.payMode}</Badge> <span className="text-xs text-ink-400">{clock(o.paidAt!)}</span></td>
                    <td className="px-2 py-2 text-right font-bold tabular">{inr(totals(o.lines, o.discountPct).total)}</td>
                  </motion.tr>
                ))}
                {!data.recent.length && (
                  <tr><td colSpan={5} className="px-2 py-8 text-center text-xs text-ink-400">No bills yet today</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </motion.div>
      </div>
    </div>
  )
}
