import { useState } from 'react'
import { IndianRupee, TrendingUp, Repeat, Users, Stamp, Coins, Gift, Bike, Gamepad2, CreditCard, ShieldCheck, Trash2, KeyRound, Loader2, Copy, Check, PackageOpen } from 'lucide-react'
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts'
import { StatCard, Button, Field, Badge, inputCls } from '@/components/ui'
import { cn } from '@/lib/format'
import { useQuery, aapi, act, can, rupees, date, rel, Loading, ErrorBox, PageHead, DataTable, adminGo, Status } from './kit'

// Admin › Dashboard › Revenue, Admin › Growth › Guests & apps, and Admin › Billing › Payment account.

type Revenue = {
  months: { m: string; revenue: number; payments: number; signups: number }[]
  mix: { plan: string; name: string; status: string; n: number }[]
  due: { id: string; name: string; city: string; plan_id: string; billing_cycle: string; current_period_end: string; status: string }[]
  conversion: { trials: number; converted: number }
  methods: { method: string; n: number; amount: number }[]
  mrr: number; paying: number; arr: number; supplies: { sales: number; month: number }
}
const mon = (m: string) => new Date(`${m}-01`).toLocaleDateString('en-IN', { month: 'short' })

export function RevenuePage() {
  const { data, error, loading, reload } = useQuery<Revenue>('/revenue')
  if (error && !data) return <ErrorBox msg={error} retry={reload} />
  if (loading && !data) return <Loading />
  if (!data) return null
  const year = data.months.reduce((a, m) => a + m.revenue, 0)
  const conv = data.conversion.trials ? Math.round((data.conversion.converted / data.conversion.trials) * 100) : 0
  const plans = [...new Set(data.mix.map((m) => m.plan))].map((p) => ({ plan: p, name: data.mix.find((m) => m.plan === p)!.name, total: data.mix.filter((m) => m.plan === p).reduce((a, m) => a + m.n, 0), active: data.mix.filter((m) => m.plan === p && m.status === 'active').reduce((a, m) => a + m.n, 0), trial: data.mix.filter((m) => m.plan === p && m.status === 'trial').reduce((a, m) => a + m.n, 0) }))
  const maxPlan = Math.max(1, ...plans.map((p) => p.total))
  return (
    <>
      <PageHead title="Revenue" sub="Subscriptions, renewals and how trials turn into paying restaurants." />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard index={0} label="MRR" value={data.mrr} format={rupees} icon={<TrendingUp size={20} />} sub={`${rupees(data.arr)} a year`} />
        <StatCard index={1} label="Collected, 12 months" value={year} format={rupees} icon={<IndianRupee size={20} />} tone="amber" />
        <StatCard index={2} label="Paying restaurants" value={data.paying} icon={<Users size={20} />} tone="blue" />
        <StatCard index={3} label="Trial to paid" value={conv} format={(n) => `${Math.round(n)}%`} icon={<Repeat size={20} />} tone="violet" sub={`${data.conversion.converted} of ${data.conversion.trials} in 6 months`} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <div className="card p-4">
          <div className="flex items-baseline justify-between"><div className="text-sm font-bold">Money collected by month</div><div className="text-xs text-ink-400">Signups in grey</div></div>
          <div className="mt-3 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.months} margin={{ left: -12, right: 4, top: 4 }}>
                <CartesianGrid vertical={false} stroke="#eef0ee" />
                <XAxis dataKey="m" tickFormatter={mon} tick={{ fontSize: 10, fill: '#9aa29c' }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="r" tick={{ fontSize: 10, fill: '#9aa29c' }} axisLine={false} tickLine={false} tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : v)} />
                <YAxis yAxisId="s" orientation="right" allowDecimals={false} tick={{ fontSize: 10, fill: '#9aa29c' }} axisLine={false} tickLine={false} />
                <Tooltip labelFormatter={(l) => mon(String(l))} formatter={(v, k) => (k === 'revenue' ? [rupees(Number(v)), 'Collected'] : [String(v), 'Signups'])} cursor={{ fill: '#f3f5f3' }} />
                <Bar yAxisId="r" dataKey="revenue" fill="#0fb866" radius={[5, 5, 0, 0]} />
                <Bar yAxisId="s" dataKey="signups" fill="#d6dbd7" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="card p-4">
          <div className="text-sm font-bold">Restaurants by plan</div>
          <div className="mt-3 space-y-3">
            {plans.map((p) => (
              <div key={p.plan}>
                <div className="flex justify-between text-sm"><span className="font-semibold">{p.name}</span><span className="text-xs text-ink-500">{p.active} paying · {p.trial} on trial</span></div>
                <div className="mt-1 flex h-2.5 overflow-hidden rounded-full bg-ink-100">
                  <div className="bg-brand-500" style={{ width: `${(p.active / maxPlan) * 100}%` }} />
                  <div className="bg-saffron-300" style={{ width: `${(p.trial / maxPlan) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-5 text-sm font-bold">How they paid</div>
          <div className="mt-2 space-y-1.5 text-sm">{data.methods.map((m) => <div key={m.method} className="flex justify-between"><span className="capitalize">{m.method}</span><span className="text-ink-500">{m.n} · <b className="text-ink-800">{rupees(m.amount)}</b></span></div>)}{!data.methods.length && <div className="text-ink-400">No payments yet.</div>}</div>
          <div className="mt-5 flex items-center gap-2 rounded-xl bg-brand-50 p-3 text-sm"><PackageOpen size={16} className="text-brand-600" /> Supplies store: <b>{rupees(data.supplies.month)}</b> this month, {rupees(data.supplies.sales)} in all</div>
        </div>
      </div>
      <div className="card mt-4 overflow-hidden">
        <div className="border-b border-ink-100 px-4 py-3 text-sm font-bold">Renewals due in the next 2 weeks</div>
        <DataTable rows={data.due} keyOf={(r) => r.id} onRow={(r) => adminGo('restaurants', r.id)} empty="No renewals due soon." cols={[
          { h: 'Restaurant', cell: (r) => <div><div className="font-bold">{r.name}</div><div className="text-xs text-ink-400">{r.city}</div></div> },
          { h: 'Plan', cell: (r) => <span className="capitalize">{r.plan_id} · {r.billing_cycle}</span> },
          { h: 'Paid until', cell: (r) => <span className={cn(new Date(r.current_period_end).getTime() < Date.now() && 'font-bold text-saffron-600')}>{date(r.current_period_end)} ({rel(r.current_period_end)})</span> },
          { h: 'Status', cell: (r) => <Status s={r.status} /> }
        ]} />
      </div>
    </>
  )
}

type Engagement = {
  guests: { total: number; month: number; app: number }
  loyalty: { issued: number; redeemed: number; stamps: number; gifts: number; used: number; bills: number }
  top: { id: string; name: string; city: string; guests: number; visits: number; spend: number }[]
  channels: { platform: string; n: number; amount: number }[]
  links: { platform: string; n: number; enabled: number }[]
  games: { plays: number; players: number; points: number; discount: number }
}

export function EngagementPage() {
  const { data, error, loading, reload } = useQuery<Engagement>('/engagement')
  if (error && !data) return <ErrorBox msg={error} retry={reload} />
  if (loading && !data) return <Loading />
  if (!data) return null
  return (
    <>
      <PageHead title="Guests & apps" sub="Loyalty, Game Zone and delivery apps across every restaurant." />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard index={0} label="Guests saved" value={data.guests.total} icon={<Users size={20} />} sub={`${data.guests.month} new this month · ${data.guests.app} use the QR app`} />
        <StatCard index={1} label="Points given" value={data.loyalty.issued} icon={<Coins size={20} />} tone="amber" sub={`${data.loyalty.redeemed.toLocaleString('en-IN')} redeemed`} />
        <StatCard index={2} label="Stamps given" value={data.loyalty.stamps} icon={<Stamp size={20} />} tone="violet" sub={`${data.loyalty.gifts} gifts, ${data.loyalty.used} used`} />
        <StatCard index={3} label="Game Zone plays" value={data.games.plays} icon={<Gamepad2 size={20} />} tone="blue" sub={`30 days · ${rupees(data.games.discount)} in discounts`} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card overflow-hidden">
          <div className="border-b border-ink-100 px-4 py-3 text-sm font-bold">Restaurants with the most guests</div>
          <DataTable rows={data.top} keyOf={(r) => r.id} onRow={(r) => adminGo('restaurants', r.id)} empty="No guests yet." cols={[
            { h: 'Restaurant', cell: (r) => <div><div className="font-bold">{r.name}</div><div className="text-xs text-ink-400">{r.city}</div></div> },
            { h: 'Guests', cell: (r) => r.guests },
            { h: 'Visits', cell: (r) => r.visits },
            { h: 'Spend', cell: (r) => rupees(Number(r.spend)) }
          ]} />
        </div>
        <div className="card p-4">
          <div className="flex items-center gap-2 text-sm font-bold"><Bike size={16} /> Delivery app orders, 30 days</div>
          <div className="mt-3 space-y-2">
            {data.channels.map((c) => <div key={c.platform} className="flex items-center justify-between rounded-xl bg-ink-50 px-3 py-2 text-sm"><span className="font-semibold capitalize">{c.platform}</span><span>{c.n} orders · <b>{rupees(c.amount)}</b></span></div>)}
            {!data.channels.length && <div className="text-sm text-ink-400">No delivery app orders yet.</div>}
          </div>
          <div className="mt-5 text-sm font-bold">Connections</div>
          <div className="mt-2 flex flex-wrap gap-2">{data.links.map((l) => <Badge key={l.platform} tone="green">{l.platform}: {l.enabled} on{l.n > l.enabled ? `, ${l.n - l.enabled} paused` : ''}</Badge>)}{!data.links.length && <span className="text-sm text-ink-400">No restaurant has connected an app yet.</span>}</div>
          <div className="mt-5 flex items-center gap-2 rounded-xl bg-saffron-50 p-3 text-sm"><Gift size={16} className="text-saffron-600" /> {data.loyalty.bills.toLocaleString('en-IN')} bills sent to guests’ phones</div>
        </div>
      </div>
    </>
  )
}

type Account = { source: 'admin' | 'env' | 'none'; appId: string; env: 'production' | 'sandbox'; secret: string; savedAt: string | null; savedBy: string | null; webhookUrl: string }

export function PaymentAccountPage() {
  const { data, error, loading, reload } = useQuery<Account>('/payment-account')
  const [f, setF] = useState({ appId: '', secretKey: '', env: 'production' as 'production' | 'sandbox' })
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const owner = can('owner')
  if (error && !data) return <ErrorBox msg={error} retry={reload} />
  if (loading && !data) return <Loading />
  if (!data) return null
  const save = async () => {
    setBusy(true)
    if (await act(() => aapi('PUT', '/payment-account', f), 'Cashfree account saved. New signups and renewals now pay into it.')) (setF({ appId: '', secretKey: '', env: f.env }), reload())
    setBusy(false)
  }
  return (
    <>
      <PageHead title="Payment account" sub="BiteChez’s own Cashfree account. Plan payments at signup and renewal go here." />
      <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
        <div className="card p-5">
          <div className="flex items-center gap-3">
            <span className={cn('grid size-12 place-items-center rounded-2xl', data.source === 'none' ? 'bg-ink-100 text-ink-400' : 'bg-brand-50 text-brand-600')}><CreditCard size={22} /></span>
            <div className="flex-1">
              <div className="font-extrabold">Cashfree Payments</div>
              <div className="text-sm text-ink-500">{data.source === 'none' ? 'Not connected. Restaurants can only start trials.' : data.source === 'admin' ? `Connected here${data.savedBy ? ` by ${data.savedBy}` : ''}${data.savedAt ? `, ${rel(data.savedAt)}` : ''}` : 'Connected through the server settings file'}</div>
            </div>
            {data.source !== 'none' && <Badge tone={data.env === 'production' ? 'green' : 'amber'}>{data.env === 'production' ? 'Live' : 'Test mode'}</Badge>}
          </div>
          {data.source !== 'none' && (
            <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
              <div className="rounded-xl bg-ink-50 p-3"><div className="text-xs text-ink-400">App ID</div><div className="truncate font-mono font-semibold">{data.appId}</div></div>
              <div className="rounded-xl bg-ink-50 p-3"><div className="text-xs text-ink-400">Secret key</div><div className="font-mono font-semibold">{data.secret}</div></div>
            </div>
          )}
          <div className="mt-4">
            <div className="mb-1 text-xs font-bold text-ink-600">Webhook URL (add it in Cashfree › Developers › Webhooks)</div>
            <div className="flex items-center gap-2 rounded-xl bg-ink-50 p-1.5 pl-3 ring-1 ring-ink-100">
              <code className="min-w-0 flex-1 truncate text-xs">{data.webhookUrl}</code>
              <button onClick={() => (navigator.clipboard?.writeText(data.webhookUrl), setCopied(true), setTimeout(() => setCopied(false), 1500))} className="flex h-8 items-center gap-1 rounded-lg bg-white px-2.5 text-xs font-bold ring-1 ring-ink-200">{copied ? <Check size={13} /> : <Copy size={13} />}{copied ? 'Copied' : 'Copy'}</button>
            </div>
          </div>
          {owner && data.source === 'admin' && <Button className="mt-4" onClick={async () => confirm('Remove this Cashfree account? Online plan payments stop until another is saved.') && (await act(() => aapi('DELETE', '/payment-account'), 'Cashfree account removed')) && reload()}><Trash2 size={15} /> Remove</Button>}
        </div>
        <div className="card p-5">
          <div className="flex items-center gap-2 font-extrabold"><KeyRound size={17} /> {data.source === 'none' ? 'Connect Cashfree' : 'Replace the keys'}</div>
          <p className="mt-1 text-sm text-ink-500">From the Cashfree merchant dashboard: Developers › API keys › Payment Gateway. The keys are checked with Cashfree before saving and kept encrypted.</p>
          {!owner && <p className="mt-3 rounded-xl bg-saffron-50 p-3 text-sm text-saffron-700">Only an admin owner can change the payment account.</p>}
          {owner && (
            <div className="mt-4 space-y-3">
              <Field label="App ID"><input value={f.appId} onChange={(e) => setF({ ...f, appId: e.target.value.trim() })} autoComplete="off" className={inputCls} /></Field>
              <Field label="Secret key"><input type="password" value={f.secretKey} onChange={(e) => setF({ ...f, secretKey: e.target.value.trim() })} autoComplete="new-password" className={inputCls} /></Field>
              <Field label="Mode" group>
                <div className="grid grid-cols-2 gap-2">
                  {(['production', 'sandbox'] as const).map((m) => <button key={m} type="button" onClick={() => setF({ ...f, env: m })} className={cn('rounded-xl p-2.5 text-sm font-bold ring-1', f.env === m ? 'bg-brand-50 text-brand-700 ring-2 ring-brand-400' : 'ring-ink-200')}>{m === 'production' ? 'Live (real money)' : 'Test (sandbox)'}</button>)}
                </div>
              </Field>
              <Button tone="primary" disabled={busy || f.appId.length < 6 || f.secretKey.length < 10} onClick={save} className="w-full">{busy ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />} Check and save</Button>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
