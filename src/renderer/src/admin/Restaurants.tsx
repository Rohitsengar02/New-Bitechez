import { useEffect, useState } from 'react'
import { ArrowLeft, Ban, CheckCircle2, CalendarPlus, Trash2, MessageCircle, Phone, Mail, MapPin, LogOut, KeyRound, UserX, UserCheck, Save, IndianRupee } from 'lucide-react'
import { ResponsiveContainer, AreaChart, Area, XAxis, Tooltip } from 'recharts'
import { Button, Modal, Field, inputCls, Badge } from '@/components/ui'
import { cn } from '@/lib/format'
import { SubscriptionPanel } from './Control'
import { useQuery, useDebounced, qs, aapi, act, can, date, rel, rupees, Status, SearchBox, Select, Pager, Loading, ErrorBox, PageHead, DataTable, adminGo } from './kit'

type Row = {
  id: string; name: string; city: string; state: string; type: string; status: string; suspend_reason: string | null; plan_id: string; billing_cycle: string
  trial_ends_at: string | null; current_period_end: string | null; wa_quota_override: number | null; created_at: string
  owner: string; mobile: string; email: string; outlets: number; wa_status: string | null; last_active: string | null
}
type Plan = { id: string; name: string; price_monthly: number; price_yearly: number; limits: { waMessages: number; outlets: number | null; staff: number | null; counters: number | null }; archived: boolean }

const STATUSES: [string, string][] = [['', 'All statuses'], ['trial', 'Trial'], ['active', 'Active'], ['past_due', 'Payment due'], ['suspended', 'Suspended'], ['cancelled', 'Cancelled']]

export const usePlansList = () => useQuery<Plan[]>('/plans').data ?? []

export function RestaurantList() {
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [plan, setPlan] = useState('')
  const [sort, setSort] = useState('new')
  const [page, setPage] = useState(1)
  const dq = useDebounced(q)
  const plans = usePlansList()
  useEffect(() => setPage(1), [dq, status, plan, sort])
  const { data, error, loading, reload } = useQuery<{ total: number; rows: Row[] }>(`/restaurants${qs({ q: dq, status, plan, sort, page, pageSize: 25 })}`)
  const ends = (r: Row) => (r.status === 'trial' ? r.trial_ends_at : r.current_period_end)
  return (
    <>
      <PageHead title="Restaurants" sub={data ? `${data.total.toLocaleString('en-IN')} accounts` : 'Every restaurant on BiteChez'} />
      <div className="mb-3 flex flex-wrap gap-2">
        <SearchBox value={q} onChange={setQ} placeholder="Name, city, owner, mobile, email" />
        <Select label="Status" value={status} onChange={setStatus} options={STATUSES} />
        <Select label="Plan" value={plan} onChange={setPlan} options={[['', 'All plans'], ...plans.map((p) => [p.id, p.name] as [string, string])]} />
        <Select label="Sort" value={sort} onChange={setSort} options={[['new', 'Newest'], ['old', 'Oldest'], ['name', 'Name'], ['expiry', 'Expiring soon']]} />
      </div>
      {error && <ErrorBox msg={error} retry={reload} />}
      <div className="card mt-2 overflow-hidden">
        {loading && !data ? <Loading /> : (
          <DataTable
            rows={data?.rows ?? []}
            keyOf={(r) => r.id}
            onRow={(r) => adminGo('restaurants', r.id)}
            empty="No restaurants match."
            cols={[
              { h: 'Restaurant', cell: (r) => <div className="min-w-0"><div className="truncate font-bold">{r.name}</div><div className="truncate text-xs text-ink-400">{r.owner} · {r.mobile}</div></div> },
              { h: 'Status', cell: (r) => <Status s={r.status} /> },
              { h: 'Plan', cell: (r) => <span className="font-semibold capitalize">{plans.find((p) => p.id === r.plan_id)?.name ?? r.plan_id}</span> },
              { h: 'Ends', cell: (r) => <span className={cn(ends(r) && new Date(ends(r)!).getTime() < Date.now() + 3 * 86400_000 && 'font-bold text-rose-600')}>{date(ends(r))}</span> },
              { h: 'Outlets', cell: (r) => r.outlets, className: 'text-center' },
              { h: 'WhatsApp', cell: (r) => <Status s={r.wa_status} /> },
              { h: 'City', cell: (r) => r.city || '—', mobile: false },
              { h: 'Last active', cell: (r) => rel(r.last_active) },
              { h: 'Joined', cell: (r) => date(r.created_at), mobile: false }
            ]}
          />
        )}
        {data && <Pager page={page} pageSize={25} total={data.total} onPage={setPage} />}
      </div>
    </>
  )
}

type Detail = {
  restaurant: Row & { address: string; notes: string; gstin?: string; [k: string]: unknown }
  users: { id: string; name: string; email: string; mobile: string; role: string; status: string; mobile_verified: boolean; last_login_at: string | null; created_at: string }[]
  outlets: { id: string; name: string; area: string; status: string; suspend_reason: string | null; created_at: string; last_sync: string | null; menu_items: number; orders: number }[]
  payments: { id: string; plan_id: string; cycle: string; amount: number; status: string; method: string; note: string; created_at: string; paid_at: string | null; period_end: string | null }[]
  wa: { status: string; phone: string | null; push_name: string | null; connected_at: string | null } | null
  quota: { limit: number; used: number }
  audit: { id: number; actor_type: string; actor_name: string | null; action: string; target: string | null; detail: Record<string, unknown>; created_at: string }[]
  sales: { d: string; n: number }[]
  usage: { m: string; sent: number; failed: number }[]
}

export function RestaurantDetail({ id }: { id: string }) {
  const { data, error, loading, reload } = useQuery<Detail>(`/restaurants/${id}`)
  const plans = usePlansList()
  const [modal, setModal] = useState<'' | 'suspend' | 'extend' | 'delete' | 'payment' | 'edit'>('')
  const [tab, setTab] = useState<'outlets' | 'logins' | 'payments' | 'activity'>('outlets')
  if (error && !data) return <ErrorBox msg={error} retry={reload} />
  if (loading && !data) return <Loading />
  if (!data) return null
  const r = data.restaurant
  const plan = plans.find((p) => p.id === r.plan_id)
  const used = data.quota.used
  const owner = data.users.find((u) => u.role === 'owner') ?? data.users[0]
  const sales30 = data.sales.reduce((a, x) => a + x.n, 0)
  const mgr = can('manager')
  const done = () => (setModal(''), void reload())

  return (
    <>
      <button onClick={() => adminGo('restaurants')} className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-ink-500 hover:text-ink-900"><ArrowLeft size={16} /> Restaurants</button>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-extrabold tracking-tight">{r.name}</h1>
            <Status s={r.status} />
          </div>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-500">
            <span className="flex items-center gap-1"><MapPin size={14} />{[r.city, r.state].filter(Boolean).join(', ') || '—'}</span>
            <span>{r.type}</span>
            <span>Joined {date(r.created_at)}</span>
          </div>
          {r.suspend_reason && <div className="mt-2 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">Suspended: {r.suspend_reason}</div>}
        </div>
        <div className="flex flex-wrap gap-2">
          {can('support') && <Button size="sm" onClick={() => setModal('edit')}><Save size={14} /> Edit</Button>}
          {mgr && <Button size="sm" onClick={() => setModal('extend')}><CalendarPlus size={14} /> Extend</Button>}
          {mgr && <Button size="sm" onClick={() => setModal('payment')}><IndianRupee size={14} /> Record payment</Button>}
          {mgr && (r.status === 'suspended'
            ? <Button size="sm" tone="primary" onClick={async () => (await act(() => aapi('POST', `/restaurants/${id}/activate`), 'Restaurant re-activated')) && reload()}><CheckCircle2 size={14} /> Re-activate</Button>
            : <Button size="sm" tone="danger" onClick={() => setModal('suspend')}><Ban size={14} /> Suspend</Button>)}
          {can('owner') && <Button size="sm" tone="danger" onClick={() => setModal('delete')}><Trash2 size={14} /></Button>}
        </div>
      </div>

      <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <div className="card p-4">
          <div className="text-xs font-semibold text-ink-400">Plan</div>
          <div className="mt-1 text-lg font-extrabold">{plan?.name ?? r.plan_id} <span className="text-sm font-semibold text-ink-400 capitalize">· {r.billing_cycle}</span></div>
          <div className="mt-1 text-xs text-ink-500">{r.status === 'trial' ? `Trial ends ${date(r.trial_ends_at)}` : `Paid until ${date(r.current_period_end)}`}</div>
        </div>
        <div className="card p-4">
          <div className="text-xs font-semibold text-ink-400">Owner</div>
          <div className="mt-1 truncate text-lg font-extrabold">{owner?.name ?? '—'}</div>
          <div className="mt-1 flex flex-col gap-0.5 text-xs text-ink-500">
            {owner && <a href={`tel:+91${owner.mobile}`} className="flex items-center gap-1"><Phone size={12} />{owner.mobile}</a>}
            {owner && <a href={`mailto:${owner.email}`} className="flex items-center gap-1 truncate"><Mail size={12} />{owner.email}</a>}
          </div>
        </div>
        <div className="card p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-ink-400">WhatsApp <Status s={data.wa?.status} /></div>
          <div className="mt-1 text-lg font-extrabold">{used.toLocaleString('en-IN')} <span className="text-sm font-semibold text-ink-400">/ {data.quota.limit.toLocaleString('en-IN')} this month</span></div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink-100"><div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.min(100, data.quota.limit ? (used / data.quota.limit) * 100 : 0)}%` }} /></div>
          <div className="mt-1 text-xs text-ink-500">{data.wa?.phone ? `+${data.wa.phone}` : 'No number linked'}{r.wa_quota_override !== null && ' · custom limit'}</div>
        </div>
        <div className="card p-4">
          <div className="text-xs font-semibold text-ink-400">Sales, last 30 days</div>
          <div className="mt-1 text-lg font-extrabold">{rupees(sales30)}</div>
          <div className="h-10">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.sales}>
                <XAxis dataKey="d" hide />
                <Tooltip formatter={(v) => [rupees(Number(v)), 'Sales']} labelFormatter={(l) => date(String(l))} />
                <Area dataKey="n" stroke="#16a34a" fill="#16a34a22" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <QuotaCard id={id} r={r} plan={plan} quota={data.quota.limit} usage={data.usage} onSaved={reload} />
      <SubscriptionPanel id={id} onChanged={reload} />

      <div className="mt-5 flex gap-1 overflow-x-auto rounded-xl bg-white p-1 ring-1 ring-ink-100">
        {(['outlets', 'logins', 'payments', 'activity'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={cn('flex-1 rounded-lg px-3 py-2 text-sm font-bold capitalize whitespace-nowrap', tab === t ? 'bg-brand-50 text-brand-700' : 'text-ink-500')}>
            {t} <span className="text-ink-300">{t === 'outlets' ? data.outlets.length : t === 'logins' ? data.users.length : t === 'payments' ? data.payments.length : ''}</span>
          </button>
        ))}
      </div>
      <div className="card mt-3 overflow-hidden">
        {tab === 'outlets' && (
          <DataTable rows={data.outlets} keyOf={(o) => o.id} empty="No outlets." cols={[
            { h: 'Outlet', cell: (o) => <div><div className="font-bold">{o.name}</div><div className="text-xs text-ink-400">{o.area || '—'}</div></div> },
            { h: 'Status', cell: (o) => <div><Status s={o.status} />{o.suspend_reason && <div className="mt-0.5 text-[11px] text-rose-600">{o.suspend_reason}</div>}</div> },
            { h: 'Menu items', cell: (o) => o.menu_items },
            { h: 'Bills', cell: (o) => o.orders },
            { h: 'Last sync', cell: (o) => rel(o.last_sync) },
            { h: '', cell: (o) => mgr && <OutletToggle o={o} onDone={reload} />, mobile: true }
          ]} />
        )}
        {tab === 'logins' && (
          <DataTable rows={data.users} keyOf={(u) => u.id} empty="No logins." cols={[
            { h: 'Name', cell: (u) => <div><div className="font-bold">{u.name}</div><div className="text-xs text-ink-400">{u.email}</div></div> },
            { h: 'Mobile', cell: (u) => <span>{u.mobile} {u.mobile_verified && <Badge tone="green">verified</Badge>}</span> },
            { h: 'Role', cell: (u) => <span className="capitalize">{u.role}</span> },
            { h: 'Status', cell: (u) => <Status s={u.status} /> },
            { h: 'Last login', cell: (u) => rel(u.last_login_at) },
            { h: '', cell: (u) => can('support') && <UserActions u={u} onDone={reload} /> }
          ]} />
        )}
        {tab === 'payments' && (
          <DataTable rows={data.payments} keyOf={(p) => p.id} empty="No payments yet." cols={[
            { h: 'Amount', cell: (p) => <span className="font-bold">{rupees(p.amount)}</span> },
            { h: 'Plan', cell: (p) => <span className="capitalize">{p.plan_id} · {p.cycle}</span> },
            { h: 'Status', cell: (p) => <Status s={p.status} /> },
            { h: 'Method', cell: (p) => <span className="capitalize">{p.method}</span> },
            { h: 'Date', cell: (p) => date(p.paid_at ?? p.created_at, true) },
            { h: 'Covers until', cell: (p) => date(p.period_end) }
          ]} />
        )}
        {tab === 'activity' && <AuditList rows={data.audit} />}
      </div>

      <NotesCard id={id} notes={String(r.notes ?? '')} />

      <SuspendModal open={modal === 'suspend'} onClose={() => setModal('')} name={r.name} onSubmit={(reason) => aapi('POST', `/restaurants/${id}/suspend`, { reason })} onDone={done} />
      <ExtendModal open={modal === 'extend'} onClose={() => setModal('')} id={id} status={r.status} onDone={done} />
      <PaymentModal open={modal === 'payment'} onClose={() => setModal('')} restaurantId={id} planId={r.plan_id} cycle={r.billing_cycle} plans={plans} onDone={done} />
      <EditModal open={modal === 'edit'} onClose={() => setModal('')} r={r} plans={plans} onDone={done} />
      <DeleteModal open={modal === 'delete'} onClose={() => setModal('')} id={id} name={r.name} />
    </>
  )
}

function QuotaCard({ id, r, plan, quota, usage, onSaved }: { id: string; r: Row; plan?: Plan; quota: number; usage: Detail['usage']; onSaved: () => void }) {
  const [v, setV] = useState(r.wa_quota_override === null ? '' : String(r.wa_quota_override))
  useEffect(() => setV(r.wa_quota_override === null ? '' : String(r.wa_quota_override)), [r.wa_quota_override])
  const save = async (val: number | null) => (await act(() => aapi('PATCH', `/restaurants/${id}`, { wa_quota_override: val }), 'WhatsApp limit saved')) && onSaved()
  return (
    <div className="card mt-3 p-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-sm font-bold"><MessageCircle size={16} className="text-brand-500" /> WhatsApp messages per month</div>
          <div className="mt-0.5 text-xs text-ink-500">Plan gives {plan?.limits.waMessages.toLocaleString('en-IN') ?? '—'}. Current limit: <b>{quota.toLocaleString('en-IN')}</b>. Leave empty to follow the plan.</div>
          <div className="mt-2 flex flex-wrap gap-3 text-xs text-ink-500">
            {usage.map((u) => <span key={u.m}>{u.m}: <b className="text-ink-800">{u.sent}</b> sent{u.failed ? `, ${u.failed} failed` : ''}</span>)}
          </div>
        </div>
        {can('manager') && (
          <div className="flex gap-2">
            <input inputMode="numeric" value={v} onChange={(e) => setV(e.target.value.replace(/\D/g, ''))} placeholder="Plan default" className={cn(inputCls, 'w-32')} />
            <Button size="md" tone="primary" onClick={() => save(v === '' ? null : Number(v))}>Save</Button>
          </div>
        )}
      </div>
    </div>
  )
}

function NotesCard({ id, notes }: { id: string; notes: string }) {
  const [v, setV] = useState(notes)
  useEffect(() => setV(notes), [notes])
  return (
    <div className="card mt-3 p-4">
      <div className="text-sm font-bold">Internal notes</div>
      <div className="text-xs text-ink-400">Only admins see these.</div>
      <textarea value={v} onChange={(e) => setV(e.target.value)} rows={3} disabled={!can('support')} className={cn(inputCls, 'mt-2 h-auto py-2')} placeholder="Calls, promises, special pricing…" />
      {v !== notes && <Button size="sm" tone="primary" className="mt-2" onClick={() => act(() => aapi('PATCH', `/restaurants/${id}`, { notes: v }), 'Notes saved')}>Save notes</Button>}
    </div>
  )
}

export function OutletToggle({ o, onDone }: { o: { id: string; status: string; name: string }; onDone: () => void }) {
  const [open, setOpen] = useState(false)
  if (o.status === 'suspended')
    return <Button size="sm" onClick={async (e) => (e.stopPropagation(), (await act(() => aapi('PATCH', `/outlets/${o.id}`, { status: 'active' }), 'Outlet re-activated')) && onDone())}>Re-activate</Button>
  return (
    <>
      <Button size="sm" tone="danger" onClick={(e) => (e.stopPropagation(), setOpen(true))}>Suspend</Button>
      <SuspendModal open={open} onClose={() => setOpen(false)} name={o.name} onSubmit={(reason) => aapi('PATCH', `/outlets/${o.id}`, { status: 'suspended', suspend_reason: reason })} onDone={() => (setOpen(false), onDone())} />
    </>
  )
}

export function UserActions({ u, onDone }: { u: { id: string; name: string; status: string }; onDone: () => void }) {
  const [pw, setPw] = useState(false)
  const [val, setVal] = useState('')
  return (
    <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
      <button title="Set a new password" onClick={() => setPw(true)} className="grid size-8 place-items-center rounded-lg text-ink-500 ring-1 ring-ink-200"><KeyRound size={14} /></button>
      <button title="Sign out everywhere" onClick={async () => (await act(() => aapi('POST', `/users/${u.id}/logout-all`), 'Signed out of all devices')) && onDone()} className="grid size-8 place-items-center rounded-lg text-ink-500 ring-1 ring-ink-200"><LogOut size={14} /></button>
      {u.status === 'disabled'
        ? <button title="Enable login" onClick={async () => (await act(() => aapi('PATCH', `/users/${u.id}`, { status: 'active' }), 'Login enabled')) && onDone()} className="grid size-8 place-items-center rounded-lg text-brand-600 ring-1 ring-brand-200"><UserCheck size={14} /></button>
        : <button title="Disable login" onClick={async () => (await act(() => aapi('PATCH', `/users/${u.id}`, { status: 'disabled' }), 'Login disabled')) && onDone()} className="grid size-8 place-items-center rounded-lg text-rose-600 ring-1 ring-rose-200"><UserX size={14} /></button>}
      <Modal open={pw} onClose={() => setPw(false)} title={`New password for ${u.name}`} footer={<Button tone="primary" disabled={val.length < 8} onClick={async () => (await act(() => aapi('PATCH', `/users/${u.id}`, { password: val }), 'Password changed. They are signed out everywhere.')) && (setPw(false), setVal(''))}>Set password</Button>}>
        <Field label="New password" hint="At least 8 characters. Tell them over a call, not in a group chat."><input value={val} onChange={(e) => setVal(e.target.value)} className={inputCls} /></Field>
      </Modal>
    </div>
  )
}

export function AuditList({ rows }: { rows: { id: number; actor_type: string; actor_name: string | null; action: string; target: string | null; detail: Record<string, unknown>; created_at: string; restaurant?: string | null }[] }) {
  if (!rows.length) return <div className="py-12 text-center text-sm text-ink-400">No activity yet.</div>
  return (
    <div className="divide-y divide-ink-50">
      {rows.map((a) => (
        <details key={a.id} className="group px-4 py-2.5">
          <summary className="flex cursor-pointer list-none items-center gap-3 text-sm">
            <Badge tone={a.actor_type === 'admin' ? 'dark' : a.actor_type === 'system' ? 'gray' : 'green'}>{a.actor_type}</Badge>
            <div className="min-w-0 flex-1">
              <span className="font-bold">{a.action.replace(/[._]/g, ' ')}</span>
              {a.target && <span className="text-ink-500"> · {a.target}</span>}
              {a.restaurant && <span className="text-ink-400"> · {a.restaurant}</span>}
              <div className="truncate text-xs text-ink-400">{a.actor_name ?? '—'}</div>
            </div>
            <span className="shrink-0 text-xs text-ink-400">{date(a.created_at, true)}</span>
          </summary>
          {Object.keys(a.detail ?? {}).length > 0 && <pre className="mt-2 overflow-x-auto rounded-lg bg-ink-50 p-2 text-[11px] text-ink-600">{JSON.stringify(a.detail, null, 2)}</pre>}
        </details>
      ))}
    </div>
  )
}

function SuspendModal({ open, onClose, name, onSubmit, onDone }: { open: boolean; onClose: () => void; name: string; onSubmit: (reason: string) => Promise<unknown>; onDone: () => void }) {
  const [reason, setReason] = useState('')
  const presets = ['Payment not received', 'Terms of service violation', 'Requested by owner', 'Spam or misuse of WhatsApp']
  return (
    <Modal open={open} onClose={onClose} title={`Suspend ${name}`} footer={<Button tone="danger" disabled={reason.trim().length < 3} onClick={async () => (await act(() => onSubmit(reason.trim()), 'Suspended')) && (setReason(''), onDone())}><Ban size={15} /> Suspend now</Button>}>
      <p className="text-sm text-ink-500">Their counters lock within a minute and show this reason. Nothing is deleted, and you can re-activate any time.</p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {presets.map((p) => <button key={p} onClick={() => setReason(p)} className={cn('rounded-full px-2.5 py-1 text-xs font-semibold ring-1', reason === p ? 'bg-ink-900 text-white ring-ink-900' : 'text-ink-600 ring-ink-200')}>{p}</button>)}
      </div>
      <Field label="Reason (shown to the restaurant)"><textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} className={cn(inputCls, 'mt-1 h-auto py-2')} /></Field>
    </Modal>
  )
}

function ExtendModal({ open, onClose, id, status, onDone }: { open: boolean; onClose: () => void; id: string; status: string; onDone: () => void }) {
  const [days, setDays] = useState(14)
  const [what, setWhat] = useState<'trial' | 'period'>(status === 'trial' ? 'trial' : 'period')
  return (
    <Modal open={open} onClose={onClose} title="Extend access" footer={<Button tone="primary" onClick={async () => (await act(() => aapi('POST', `/restaurants/${id}/extend`, { days, what }), `Extended by ${days} days`)) && onDone()}><CalendarPlus size={15} /> Extend {days} days</Button>}>
      <div className="grid grid-cols-2 gap-2">
        {(['trial', 'period'] as const).map((w) => (
          <button key={w} onClick={() => setWhat(w)} className={cn('rounded-xl p-3 text-left text-sm ring-1', what === w ? 'bg-brand-50 ring-brand-300' : 'ring-ink-200')}>
            <div className="font-bold">{w === 'trial' ? 'Free trial' : 'Paid period'}</div>
            <div className="text-xs text-ink-500">{w === 'trial' ? 'Keeps them on trial' : 'Free extension of the plan'}</div>
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {[7, 14, 30, 90, 365].map((d) => <button key={d} onClick={() => setDays(d)} className={cn('rounded-full px-3 py-1 text-xs font-bold ring-1', days === d ? 'bg-ink-900 text-white ring-ink-900' : 'ring-ink-200')}>{d} days</button>)}
      </div>
      <Field label="Days"><input type="number" min={1} max={3650} value={days} onChange={(e) => setDays(Math.max(1, Number(e.target.value) || 1))} className={cn(inputCls, 'mt-1')} /></Field>
    </Modal>
  )
}

export function PaymentModal({ open, onClose, restaurantId, planId, cycle, plans, onDone }: { open: boolean; onClose: () => void; restaurantId: string; planId: string; cycle: string; plans: Plan[]; onDone: () => void }) {
  const [plan, setPlan] = useState(planId)
  const [cyc, setCyc] = useState(cycle === 'yearly' ? 'yearly' : 'monthly')
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('upi')
  const [note, setNote] = useState('')
  useEffect(() => setPlan(planId), [planId])
  const p = plans.find((x) => x.id === plan)
  const base = p ? (cyc === 'yearly' ? p.price_yearly : p.price_monthly) : 0
  return (
    <Modal open={open} onClose={onClose} title="Record a payment" footer={<Button tone="primary" onClick={async () => (await act(() => aapi('POST', '/payments', { restaurantId, planId: plan, cycle: cyc, amount: amount === '' ? undefined : Number(amount), method, note }), 'Payment recorded and plan extended')) && onDone()}>Record payment</Button>}>
      <p className="mb-3 text-sm text-ink-500">For money received outside Cashfree. The plan is switched and extended by one {cyc === 'yearly' ? 'year' : 'month'}.</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Plan"><select value={plan} onChange={(e) => setPlan(e.target.value)} className={inputCls}>{plans.filter((x) => !x.archived).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
        <Field label="Cycle"><select value={cyc} onChange={(e) => setCyc(e.target.value)} className={inputCls}><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></Field>
        <Field label="Amount received (₹)" hint={`Empty = ${rupees(base)} + GST`}><input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} placeholder="Auto" className={inputCls} /></Field>
        <Field label="Method"><select value={method} onChange={(e) => setMethod(e.target.value)} className={inputCls}>{['upi', 'bank', 'cash', 'cheque', 'cashfree', 'free'].map((m) => <option key={m} value={m}>{m.toUpperCase()}</option>)}</select></Field>
      </div>
      <div className="mt-3"><Field label="Note"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="UTR / reference" className={inputCls} /></Field></div>
    </Modal>
  )
}

function EditModal({ open, onClose, r, plans, onDone }: { open: boolean; onClose: () => void; r: Detail['restaurant']; plans: Plan[]; onDone: () => void }) {
  const [f, setF] = useState({ name: r.name, city: r.city ?? '', state: r.state ?? '', address: String(r.address ?? ''), plan_id: r.plan_id, billing_cycle: r.billing_cycle, status: r.status })
  useEffect(() => setF({ name: r.name, city: r.city ?? '', state: r.state ?? '', address: String(r.address ?? ''), plan_id: r.plan_id, billing_cycle: r.billing_cycle, status: r.status }), [r])
  const mgr = can('manager')
  const save = () => {
    const body: Record<string, unknown> = { name: f.name, city: f.city, state: f.state, address: f.address }
    if (mgr) {
      if (f.plan_id !== r.plan_id) body.plan_id = f.plan_id
      if (f.billing_cycle !== r.billing_cycle) body.billing_cycle = f.billing_cycle
      if (f.status !== r.status && f.status !== 'suspended') body.status = f.status
    }
    return act(() => aapi('PATCH', `/restaurants/${r.id}`, body), 'Saved').then((ok) => { if (ok) onDone() })
  }
  return (
    <Modal open={open} onClose={onClose} title="Edit restaurant" wide footer={<Button tone="primary" onClick={save}>Save changes</Button>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={inputCls} /></Field>
        <Field label="City"><input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} className={inputCls} /></Field>
        <Field label="State"><input value={f.state} onChange={(e) => setF({ ...f, state: e.target.value })} className={inputCls} /></Field>
        <Field label="Address"><input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} className={inputCls} /></Field>
        {mgr && <>
          <Field label="Plan" hint="Switches features right away. Does not charge."><select value={f.plan_id} onChange={(e) => setF({ ...f, plan_id: e.target.value })} className={inputCls}>{plans.map((p) => <option key={p.id} value={p.id}>{p.name}{p.archived ? ' (archived)' : ''}</option>)}</select></Field>
          <Field label="Billing cycle"><select value={f.billing_cycle} onChange={(e) => setF({ ...f, billing_cycle: e.target.value })} className={inputCls}><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></Field>
          {r.status !== 'suspended' && <Field label="Status"><select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} className={inputCls}>{STATUSES.slice(1).filter(([v]) => v !== 'suspended').map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>}
        </>}
      </div>
    </Modal>
  )
}

function DeleteModal({ open, onClose, id, name }: { open: boolean; onClose: () => void; id: string; name: string }) {
  const [v, setV] = useState('')
  return (
    <Modal open={open} onClose={onClose} title="Delete restaurant forever" footer={<Button tone="danger" disabled={v.trim() !== name} onClick={async () => (await act(() => aapi('POST', `/restaurants/${id}/delete`, { confirm: v }), 'Restaurant deleted')) && adminGo('restaurants')}><Trash2 size={15} /> Delete everything</Button>}>
      <p className="text-sm text-ink-500">This removes the account, all outlets, menus, bills, customers and logins. It cannot be undone. To pause them instead, use Suspend.</p>
      <Field label={`Type "${name}" to confirm`}><input value={v} onChange={(e) => setV(e.target.value)} className={cn(inputCls, 'mt-1')} /></Field>
    </Modal>
  )
}

