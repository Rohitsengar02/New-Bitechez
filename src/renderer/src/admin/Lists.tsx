import { useEffect, useState } from 'react'
import { useQuery, useDebounced, qs, can, date, rel, rupees, Status, SearchBox, Select, Pager, Loading, ErrorBox, PageHead, DataTable, adminGo } from './kit'
import { UserActions, AuditList, OutletToggle } from './Restaurants'

type OutletRow = { id: string; name: string; area: string; status: string; suspend_reason: string | null; created_at: string; restaurant_id: string; restaurant: string; restaurant_status: string; plan_id: string; last_sync: string | null; sales30: number }

export function Outlets() {
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const dq = useDebounced(q)
  useEffect(() => setPage(1), [dq, status])
  const { data, error, loading, reload } = useQuery<{ total: number; rows: OutletRow[] }>(`/outlets${qs({ q: dq, status, page, pageSize: 25 })}`)
  return (
    <>
      <PageHead title="Outlets" sub={data ? `${data.total.toLocaleString('en-IN')} outlets across all restaurants` : 'Every outlet'} />
      <div className="mb-3 flex flex-wrap gap-2">
        <SearchBox value={q} onChange={setQ} placeholder="Outlet, area or restaurant" />
        <Select label="Status" value={status} onChange={setStatus} options={[['', 'All'], ['active', 'Active'], ['suspended', 'Suspended']]} />
      </div>
      {error && <ErrorBox msg={error} retry={reload} />}
      <div className="card mt-2 overflow-hidden">
        {loading && !data ? <Loading /> : (
          <DataTable rows={data?.rows ?? []} keyOf={(o) => o.id} onRow={(o) => adminGo('restaurants', o.restaurant_id)} empty="No outlets match." cols={[
            { h: 'Outlet', cell: (o) => <div><div className="font-bold">{o.name}</div><div className="text-xs text-ink-400">{o.restaurant}{o.area ? ` · ${o.area}` : ''}</div></div> },
            { h: 'Status', cell: (o) => <div><Status s={o.status} />{o.suspend_reason && <div className="mt-0.5 max-w-48 truncate text-[11px] text-rose-600">{o.suspend_reason}</div>}</div> },
            { h: 'Restaurant', cell: (o) => <Status s={o.restaurant_status} />, mobile: false },
            { h: 'Plan', cell: (o) => <span className="capitalize">{o.plan_id}</span>, mobile: false },
            { h: 'Sales 30 d', cell: (o) => <span className="font-semibold">{rupees(o.sales30)}</span> },
            { h: 'Last sync', cell: (o) => rel(o.last_sync) },
            { h: '', cell: (o) => can('manager') && (
              <div onClick={(e) => e.stopPropagation()} className="flex justify-end"><OutletToggle o={o} onDone={reload} /></div>
            ) }
          ]} />
        )}
        {data && <Pager page={page} pageSize={25} total={data.total} onPage={setPage} />}
      </div>
    </>
  )
}

type UserRow = { id: string; name: string; email: string; mobile: string; role: string; status: string; mobile_verified: boolean; last_login_at: string | null; created_at: string; restaurant_id: string; restaurant: string }

export function UsersPage() {
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const dq = useDebounced(q)
  useEffect(() => setPage(1), [dq])
  const { data, error, loading, reload } = useQuery<{ total: number; rows: UserRow[] }>(`/users${qs({ q: dq, page, pageSize: 25 })}`)
  return (
    <>
      <PageHead title="Logins" sub="Restaurant owner and manager accounts. Reset passwords, sign out devices, or block access." />
      <div className="mb-3 flex flex-wrap gap-2">
        <SearchBox value={q} onChange={setQ} placeholder="Name, email, mobile or restaurant" />
      </div>
      {error && <ErrorBox msg={error} retry={reload} />}
      <div className="card mt-2 overflow-hidden">
        {loading && !data ? <Loading /> : (
          <DataTable rows={data?.rows ?? []} keyOf={(u) => u.id} onRow={(u) => adminGo('restaurants', u.restaurant_id)} empty="No logins match." cols={[
            { h: 'Name', cell: (u) => <div><div className="font-bold">{u.name}</div><div className="text-xs text-ink-400">{u.email}</div></div> },
            { h: 'Restaurant', cell: (u) => u.restaurant },
            { h: 'Mobile', cell: (u) => u.mobile },
            { h: 'Role', cell: (u) => <span className="capitalize">{u.role}</span> },
            { h: 'Status', cell: (u) => <Status s={u.status} /> },
            { h: 'Last login', cell: (u) => rel(u.last_login_at) },
            { h: 'Joined', cell: (u) => date(u.created_at), mobile: false },
            { h: '', cell: (u) => can('support') && <UserActions u={u} onDone={reload} /> }
          ]} />
        )}
        {data && <Pager page={page} pageSize={25} total={data.total} onPage={setPage} />}
      </div>
    </>
  )
}

export function Audit() {
  const [q, setQ] = useState('')
  const [actor, setActor] = useState('')
  const [page, setPage] = useState(1)
  const dq = useDebounced(q)
  useEffect(() => setPage(1), [dq, actor])
  const { data, error, loading, reload } = useQuery<{ total: number; rows: Parameters<typeof AuditList>[0]['rows'] }>(`/audit${qs({ q: dq, actor, page, pageSize: 50 })}`)
  return (
    <>
      <PageHead title="Activity log" sub="Every admin action, signup, payment and plan change, newest first." />
      <div className="mb-3 flex flex-wrap gap-2">
        <SearchBox value={q} onChange={setQ} placeholder="Action, target or person" />
        <Select label="Who" value={actor} onChange={setActor} options={[['', 'Everyone'], ['admin', 'Admins'], ['user', 'Restaurants'], ['system', 'System']]} />
      </div>
      {error && <ErrorBox msg={error} retry={reload} />}
      <div className="card mt-2 overflow-hidden">
        {loading && !data ? <Loading /> : <AuditList rows={data?.rows ?? []} />}
        {data && <Pager page={page} pageSize={50} total={data.total} onPage={setPage} />}
      </div>
    </>
  )
}
