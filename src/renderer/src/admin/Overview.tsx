import { Store, IndianRupee, MessageCircle, Building2, TrendingUp, Clock, AlertTriangle, Receipt } from 'lucide-react'
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, BarChart, Bar } from 'recharts'
import { StatCard } from '@/components/ui'
import { useQuery, Loading, ErrorBox, PageHead, Status, rupees, date, rel, adminGo } from './kit'

type Series = { d: string; n: number }[]
type OverviewData = {
  restaurants: { total: number; trial: number; active: number; past_due: number; suspended: number; cancelled: number }
  outlets: { total: number; suspended: number }
  mrr: number
  revenue: { month: number; total: number }
  sales30: { net: number; orders: number }
  wa: { connected: number; total: number; month: number }
  series: { signups: Series; revenue: Series; messages: Series }
  top: { id: string; name: string; city: string; plan_id: string; net: number; orders: number }[]
  trialsEnding: { id: string; name: string; city: string; plan_id: string; trial_ends_at: string }[]
  recent: { id: string; name: string; city: string; plan_id: string; status: string; created_at: string; owner: string; mobile: string }[]
  platformWa: string
}

const day = (d: string) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })

function Chart({ title, data, color, money, bar }: { title: string; data: Series; color: string; money?: boolean; bar?: boolean }) {
  const total = data.reduce((a, x) => a + x.n, 0)
  const tip = (v: unknown) => [money ? rupees(Number(v)) : Number(v).toLocaleString('en-IN'), title] as [string, string]
  return (
    <div className="card p-4">
      <div className="flex items-baseline justify-between">
        <div className="text-sm font-bold">{title}</div>
        <div className="text-xs font-semibold text-ink-400">30 days · <span className="text-ink-800">{money ? rupees(total) : total.toLocaleString('en-IN')}</span></div>
      </div>
      <div className="mt-3 h-44">
        <ResponsiveContainer width="100%" height="100%">
          {bar ? (
            <BarChart data={data} margin={{ left: -24, right: 4, top: 4 }}>
              <CartesianGrid vertical={false} stroke="#eef0ee" />
              <XAxis dataKey="d" tickFormatter={day} tick={{ fontSize: 10, fill: '#9aa29c' }} axisLine={false} tickLine={false} minTickGap={24} />
              <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#9aa29c' }} axisLine={false} tickLine={false} />
              <Tooltip labelFormatter={(l) => day(String(l))} formatter={tip} cursor={{ fill: '#f3f5f3' }} />
              <Bar dataKey="n" fill={color} radius={[4, 4, 0, 0]} />
            </BarChart>
          ) : (
            <AreaChart data={data} margin={{ left: -24, right: 4, top: 4 }}>
              <defs>
                <linearGradient id={`g-${title}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor={color} stopOpacity={0.3} />
                  <stop offset="1" stopColor={color} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="#eef0ee" />
              <XAxis dataKey="d" tickFormatter={day} tick={{ fontSize: 10, fill: '#9aa29c' }} axisLine={false} tickLine={false} minTickGap={24} />
              <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#9aa29c' }} axisLine={false} tickLine={false} tickFormatter={(v) => (money && v >= 1000 ? `${Math.round(v / 1000)}k` : v)} />
              <Tooltip labelFormatter={(l) => day(String(l))} formatter={tip} />
              <Area type="monotone" dataKey="n" stroke={color} strokeWidth={2} fill={`url(#g-${title})`} />
            </AreaChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  )
}

export default function Overview() {
  const { data, error, loading, reload } = useQuery<OverviewData>('/overview')
  if (error && !data) return <ErrorBox msg={error} retry={reload} />
  if (loading && !data) return <Loading />
  if (!data) return null
  const r = data.restaurants
  return (
    <>
      <PageHead title="Overview" sub="Live numbers across every BiteChez restaurant." />
      {data.platformWa !== 'ready' && (
        <button onClick={() => adminGo('whatsapp')} className="mb-4 flex w-full items-center gap-3 rounded-2xl bg-saffron-50 p-3 text-left text-sm text-saffron-700 ring-1 ring-saffron-100">
          <AlertTriangle size={18} className="shrink-0" />
          <span className="flex-1">The BiteChez WhatsApp number is not linked, so signup and login codes cannot be sent. Link it on the WhatsApp page.</span>
        </button>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard index={0} label="Restaurants" value={r.total} icon={<Store size={20} />} sub={`${r.active} paying · ${r.trial} on trial`} />
        <StatCard index={1} label="Monthly recurring" value={data.mrr} format={rupees} icon={<TrendingUp size={20} />} tone="amber" sub={`${rupees(data.revenue.month)} collected this month`} />
        <StatCard index={2} label="Outlets" value={data.outlets.total} icon={<Building2 size={20} />} tone="blue" sub={`${data.outlets.suspended} suspended`} />
        <StatCard index={3} label="WhatsApp this month" value={data.wa.month} icon={<MessageCircle size={20} />} tone="violet" sub={`${data.wa.connected} numbers linked`} />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard index={4} label="Payment due" value={r.past_due} icon={<Clock size={20} />} tone={r.past_due ? 'red' : 'gray'} />
        <StatCard index={5} label="Suspended" value={r.suspended} icon={<AlertTriangle size={20} />} tone={r.suspended ? 'red' : 'gray'} sub={`${r.cancelled} cancelled`} />
        <StatCard index={6} label="Lifetime revenue" value={data.revenue.total} format={rupees} icon={<IndianRupee size={20} />} tone="green" />
        <StatCard index={7} label="Restaurant sales, 30 d" value={data.sales30.net} format={rupees} icon={<Receipt size={20} />} tone="amber" sub={`${data.sales30.orders.toLocaleString('en-IN')} paid bills`} />
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-3">
        <Chart title="Signups" data={data.series.signups} color="#16a34a" bar />
        <Chart title="Subscription revenue" data={data.series.revenue} color="#f59e0b" money />
        <Chart title="WhatsApp sent" data={data.series.messages} color="#0f5132" />
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-3">
        <div className="card p-4 lg:col-span-2">
          <div className="mb-2 text-sm font-bold">Newest restaurants</div>
          {data.recent.length === 0 && <div className="py-8 text-center text-sm text-ink-400">No restaurants yet. They appear here as soon as someone signs up.</div>}
          <div className="divide-y divide-ink-50">
            {data.recent.map((x) => (
              <button key={x.id} onClick={() => adminGo('restaurants', x.id)} className="flex w-full items-center gap-3 py-2.5 text-left hover:bg-ink-50/50">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold">{x.name}</div>
                  <div className="truncate text-xs text-ink-400">{x.owner} · {x.mobile} · {x.city || '—'}</div>
                </div>
                <div className="text-right">
                  <Status s={x.status} />
                  <div className="mt-0.5 text-[11px] text-ink-400">{rel(x.created_at)}</div>
                </div>
              </button>
            ))}
          </div>
        </div>
        <div className="space-y-3">
          <div className="card p-4">
            <div className="mb-2 text-sm font-bold">Trials ending this week</div>
            {data.trialsEnding.length === 0 && <div className="py-4 text-center text-xs text-ink-400">None this week.</div>}
            {data.trialsEnding.map((x) => (
              <button key={x.id} onClick={() => adminGo('restaurants', x.id)} className="flex w-full items-center justify-between gap-2 py-1.5 text-left text-sm">
                <span className="truncate font-semibold">{x.name}</span>
                <span className="shrink-0 text-xs text-saffron-600">{date(x.trial_ends_at)}</span>
              </button>
            ))}
          </div>
          <div className="card p-4">
            <div className="mb-2 text-sm font-bold">Top restaurants by sales, 30 d</div>
            {data.top.length === 0 && <div className="py-4 text-center text-xs text-ink-400">No paid bills synced yet.</div>}
            <div className="h-0" />
            {data.top.map((x, i) => (
              <button key={x.id} onClick={() => adminGo('restaurants', x.id)} className="flex w-full items-center gap-2 py-1.5 text-left text-sm">
                <span className="w-4 text-xs font-bold text-ink-300">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate font-semibold">{x.name}</span>
                <span className="shrink-0 text-xs font-bold">{rupees(x.net)}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
      {data.top.length > 0 && (
        <div className="card mt-3 p-4">
          <div className="mb-2 text-sm font-bold">Sales split, top restaurants</div>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.top} layout="vertical" margin={{ left: 8, right: 16 }}>
                <XAxis type="number" hide />
                <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11, fill: '#4b524d' }} axisLine={false} tickLine={false} />
                <Tooltip formatter={(v) => [rupees(Number(v)), 'Sales']} cursor={{ fill: '#f3f5f3' }} />
                <Bar dataKey="net" fill="#22c55e" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </>
  )
}
