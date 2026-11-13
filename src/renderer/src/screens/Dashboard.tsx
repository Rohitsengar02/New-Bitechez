import { useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Flame, Bike, ConciergeBell, IndianRupee, TrendingUp, BarChart3, PieChart as PieIcon, Trophy, PackageX, Sparkles, Receipt, ArrowRight } from 'lucide-react'
import { usePos, totals, type Channel } from '@/store/pos'
import { Page, StatCard, SectionTitle, Segmented, Badge, VegDot, Button } from '@/components/ui'
import { inr, compactInr, clock } from '@/lib/format'

const channelColors: Record<Channel, string> = {
  'Dine In': '#0fb866',
  Takeaway: '#38bdf8',
  Delivery: '#a78bfa',
  Swiggy: '#fb923c',
  Zomato: '#f43f5e',
  QR: '#facc15'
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

export default function Dashboard() {
  const { orders, kots, menu, go } = usePos()
  const [range, setRange] = useState<'today' | 'week'>('today')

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
    const hourly = hours.map((h) => {
      cT += sum(today.filter((o) => new Date(o.paidAt!).getHours() === h))
      cY += sum(yday.filter((o) => new Date(o.paidAt!).getHours() === h))
      return { hour: h > 12 ? `${h - 12} PM` : h === 12 ? '12 PM' : `${h} AM`, today: h <= nowH ? cT : null, yesterday: cY }
    })

    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
    const weekly = days.map((d, i) => ({ day: d, 'this week': [64, 72, 58, 91, 120, 108, 86][i], 'last week': [52, 61, 63, 74, 98, 112, 79][i] }))

    const ch = new Map<Channel, number>()
    for (const o of [...today, ...orders.filter((o) => o.status === 'open')]) ch.set(o.channel, (ch.get(o.channel) ?? 0) + totals(o.lines).total)
    const channels = [...ch].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value)

    const itemCount = new Map<string, number>()
    for (const o of today) for (const l of o.lines) itemCount.set(l.itemId, (itemCount.get(l.itemId) ?? 0) + l.qty)
    const top = [...itemCount].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, qty]) => ({ item: menu.find((m) => m.id === id)!, qty }))

    return {
      salesToday,
      delta: salesYday ? Math.round(((salesToday - salesYday) / salesYday) * 1000) / 10 : 0,
      ordersToday: today.length,
      avgTicket: today.length ? Math.round(salesToday / today.length) : 0,
      hourly,
      weekly,
      channels,
      top,
      recent: [...today].sort((a, b) => b.paidAt! - a.paidAt!).slice(0, 6)
    }
  }, [orders, menu])

  const preparing = kots.filter((k) => k.status === 'preparing' || k.status === 'new').length
  const ready = kots.filter((k) => k.status === 'ready').length
  const served = kots.filter((k) => k.status === 'served').length + data.ordersToday
  const lowStock = menu.filter((m) => m.stock <= 6)
  const totalCh = data.channels.reduce((s, c) => s + c.value, 0)
  const hr = new Date().getHours()
  const greet = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening'

  return (
    <Page
      title={`${greet}, Rohit`}
      subtitle={new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }) + ' · numbers update live from this terminal'}
      actions={
        <Button tone="primary" onClick={() => go('pos')}>
          New bill <ArrowRight size={16} />
        </Button>
      }
    >
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard index={0} label="Today's sales" value={data.salesToday} format={(n) => inr(Math.round(n))} icon={<IndianRupee size={20} />} delta={data.delta} />
        <StatCard index={1} label="Preparing" value={preparing} icon={<Flame size={20} />} tone="amber" sub="KOTs in the kitchen" />
        <StatCard index={2} label="Ready for pick-up" value={ready} icon={<Bike size={20} />} tone="blue" sub="Waiting for server or rider" />
        <StatCard index={3} label="Served today" value={served} icon={<ConciergeBell size={20} />} tone="violet" sub={`Avg ticket ${inr(data.avgTicket)}`} />
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-[1.6fr_1fr]">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="card p-4 sm:p-5">
          <SectionTitle
            icon={<TrendingUp size={18} />}
            right={
              <div className="flex items-center gap-3 text-xs font-semibold">
                <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-brand-500" />Today</span>
                <span className="flex items-center gap-1.5 text-ink-400"><span className="h-0.5 w-3 rounded bg-sky-400" />Yesterday</span>
              </div>
            }
          >
            Sales overview
          </SectionTitle>
          <div className="mb-2 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold tracking-tight tabular">{inr(data.salesToday)}</span>
            <Badge tone={data.delta >= 0 ? 'green' : 'red'}>{data.delta >= 0 ? '+' : ''}{data.delta}% vs yesterday</Badge>
          </div>
          <div className="h-56 sm:h-64">
            <ResponsiveContainer>
              <AreaChart data={data.hourly} margin={{ left: -12, right: 8, top: 10 }}>
                <defs>
                  <linearGradient id="gToday" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0fb866" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="#0fb866" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="#e9edeb" strokeDasharray="4 4" />
                <XAxis dataKey="hour" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#8a9893' }} interval="preserveStartEnd" />
                <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#8a9893' }} tickFormatter={compactInr} width={52} />
                <Tooltip content={<ChartTip />} cursor={{ stroke: '#0fb866', strokeDasharray: '4 4' }} />
                <Area type="monotone" dataKey="yesterday" stroke="#38bdf8" strokeWidth={2} strokeDasharray="5 5" fill="none" animationDuration={900} />
                <Area type="monotone" dataKey="today" stroke="#0fb866" strokeWidth={3} fill="url(#gToday)" animationDuration={1100} activeDot={{ r: 6, strokeWidth: 3, stroke: '#fff' }} connectNulls={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }} className="card p-4 sm:p-5">
          <SectionTitle icon={<BarChart3 size={18} />} right={<Segmented id="dash-range" size="sm" value={range} onChange={setRange} options={[{ value: 'today', label: 'Orders' }, { value: 'week', label: 'Compare' }]} />}>
            Order analytics
          </SectionTitle>
          <div className="h-64 sm:h-[300px]">
            <ResponsiveContainer>
              <BarChart data={data.weekly} margin={{ left: -24, right: 4, top: 16 }} barGap={4}>
                <CartesianGrid vertical={false} stroke="#e9edeb" strokeDasharray="4 4" />
                <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#8a9893' }} />
                <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#8a9893' }} />
                <Tooltip content={<ChartTip />} cursor={{ fill: '#f4f6f5', radius: 8 }} />
                {range === 'week' && <Bar dataKey="last week" fill="#bae6fd" radius={[6, 6, 6, 6]} animationDuration={700} />}
                <Bar dataKey="this week" radius={[6, 6, 6, 6]} animationDuration={800}>
                  {data.weekly.map((d) => (
                    <Cell key={d.day} fill={d.day === 'Fri' ? '#059652' : '#6ce6a5'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </motion.div>
      </div>

      <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="card p-4 sm:p-5">
          <SectionTitle icon={<PieIcon size={18} />}>Live channel split</SectionTitle>
          <div className="flex items-center gap-4">
            <div className="relative size-36 shrink-0">
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={data.channels} dataKey="value" nameKey="name" innerRadius={46} outerRadius={68} paddingAngle={3} cornerRadius={6} stroke="none" animationDuration={900}>
                    {data.channels.map((c) => (
                      <Cell key={c.name} fill={channelColors[c.name as Channel]} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
                <div>
                  <div className="text-[10px] font-semibold text-ink-400">TOTAL</div>
                  <div className="text-sm font-extrabold tabular">{compactInr(totalCh)}</div>
                </div>
              </div>
            </div>
            <div className="flex-1 space-y-2">
              {data.channels.map((c) => (
                <div key={c.name} className="text-xs">
                  <div className="mb-1 flex items-center gap-2">
                    <span className="size-2 rounded-full" style={{ background: channelColors[c.name as Channel] }} />
                    <span className="font-semibold">{c.name}</span>
                    <span className="ml-auto font-bold tabular">{Math.round((c.value / totalCh) * 100)}%</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-ink-100">
                    <motion.div initial={{ width: 0 }} animate={{ width: `${(c.value / totalCh) * 100}%` }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }} className="h-full rounded-full" style={{ background: channelColors[c.name as Channel] }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }} className="card p-4 sm:p-5">
          <SectionTitle icon={<Trophy size={18} />}>Top items today</SectionTitle>
          <div className="space-y-2.5">
            {data.top.map(({ item, qty }, i) => (
              <motion.div key={item.id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.3 + i * 0.05 }} className="flex items-center gap-3">
                <span className="w-4 text-xs font-bold text-ink-300">{i + 1}</span>
                <span className="grid size-10 place-items-center rounded-xl text-xl" style={{ background: `hsl(${item.hue} 90% 94%)` }}>{item.emoji}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 truncate text-[13px] font-semibold"><VegDot veg={item.veg} />{item.name}</div>
                  <div className="text-[11px] text-ink-400">{inr(item.price)}</div>
                </div>
                <span className="text-sm font-bold tabular">{qty} sold</span>
              </motion.div>
            ))}
          </div>
        </motion.div>

        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }} className="card p-4 sm:p-5 md:col-span-2 xl:col-span-1">
          <SectionTitle icon={<PackageX size={18} />} right={<Badge tone="red">{lowStock.length} low</Badge>}>
            Low stock
          </SectionTitle>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
            {lowStock.map((m) => (
              <div key={m.id} className="flex items-center gap-3 rounded-xl bg-rose-50/60 p-2.5 ring-1 ring-rose-100">
                <span className="text-xl">{m.emoji}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-semibold">{m.name}</div>
                  <div className="h-1 overflow-hidden rounded-full bg-rose-100">
                    <motion.div initial={{ width: 0 }} animate={{ width: `${(m.stock / 20) * 100}%` }} className="h-full bg-rose-400" />
                  </div>
                </div>
                <span className="text-xs font-bold text-rose-600 tabular">{m.stock} left</span>
              </div>
            ))}
          </div>
          <div className="mt-3 flex items-start gap-2 rounded-xl bg-gradient-to-br from-brand-50 to-saffron-50 p-3 text-xs text-ink-600 ring-1 ring-brand-100">
            <Sparkles size={16} className="mt-0.5 shrink-0 text-brand-500" />
            <span><b className="text-ink-800">BiteChez AI:</b> Friday dinner is trending 18% above last week. Prep 20% more Butter Chicken base before 7 PM.</span>
          </div>
        </motion.div>
      </div>

      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 }} className="card mt-3 p-4 sm:p-5">
        <SectionTitle icon={<Receipt size={18} />} right={<Button size="sm" tone="ghost" onClick={() => go('orders')}>View all <ArrowRight size={14} /></Button>}>
          Recent bills
        </SectionTitle>
        <div className="-mx-2 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-[13px]">
            <thead className="text-[11px] font-bold tracking-wide text-ink-400 uppercase">
              <tr>
                <th className="px-2 py-2">Bill</th>
                <th className="px-2 py-2">Channel</th>
                <th className="px-2 py-2">Items</th>
                <th className="px-2 py-2">Paid via</th>
                <th className="px-2 py-2">Time</th>
                <th className="px-2 py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {data.recent.map((o) => (
                <tr key={o.id} className="border-t border-ink-100 transition-colors hover:bg-ink-50/70">
                  <td className="px-2 py-2.5 font-semibold tabular">{o.billNo}</td>
                  <td className="px-2 py-2.5">
                    <span className="inline-flex items-center gap-1.5 font-medium"><span className="size-2 rounded-full" style={{ background: channelColors[o.channel] }} />{o.channel}{o.tableId && <span className="text-ink-400">· {o.tableId}</span>}</span>
                  </td>
                  <td className="max-w-56 truncate px-2 py-2.5 text-ink-500">{o.lines.map((l) => `${l.qty}× ${l.name}`).join(', ')}</td>
                  <td className="px-2 py-2.5"><Badge tone={o.payMode === 'Cash' ? 'amber' : o.payMode === 'Card' ? 'violet' : 'blue'}>{o.payMode}</Badge></td>
                  <td className="px-2 py-2.5 text-ink-500">{clock(o.paidAt!)}</td>
                  <td className="px-2 py-2.5 text-right font-bold tabular">{inr(totals(o.lines).total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </motion.div>
    </Page>
  )
}
