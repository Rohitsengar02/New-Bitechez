import { useEffect, useState } from 'react'
import { Globe, ExternalLink, RefreshCw, Ban, Trash2, ShieldCheck, KeyRound, Loader2, CheckCircle2, Clock, Star } from 'lucide-react'
import { Button, Modal, Field, inputCls } from '@/components/ui'
import { cn } from '@/lib/format'
import { useQuery, useDebounced, qs, can, rel, rupees, SearchBox, Loading, ErrorBox, PageHead, DataTable, aapi, act, adminGo } from './kit'

// Admin › Websites: every restaurant website, the domains owners connected (and their DNS status),
// switches to block a site or a domain, and the Google reviews key.

type SiteRow = { restaurant_id: string; restaurant: string; plan_id: string; restaurant_status: string; slug: string; url: string; published: boolean; blocked: boolean; blocked_reason: string | null; updated_at: string; google: boolean; orders: number; revenue: number }
type DomainRow = { id: string; restaurant_id: string; restaurant: string; domain: string; status: 'pending' | 'live' | 'blocked'; last_error: string | null; last_check_at: string | null; https_ok: boolean; live_at: string | null; blocked_reason: string | null; created_at: string }
type Resp = { sites: SiteRow[]; domains: DomainRow[]; counts: { sites: number; published: number; live: number; pending: number; orders: number; revenue: number } }
type SettingsResp = { googleKey: string; googleFromEnv: boolean; serverIp: string; detectedIps: string[]; customDomainPlans: string[] | null; main: string; cname: string }

const Pill = ({ tone, children }: { tone: 'green' | 'amber' | 'red' | 'gray'; children: React.ReactNode }) => (
  <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold', tone === 'green' ? 'bg-brand-50 text-brand-700' : tone === 'amber' ? 'bg-saffron-50 text-saffron-700' : tone === 'red' ? 'bg-rose-50 text-rose-600' : 'bg-ink-100 text-ink-500')}>{children}</span>
)

export default function Websites() {
  const [q, setQ] = useState('')
  const dq = useDebounced(q)
  const [view, setView] = useState<'sites' | 'domains'>('sites')
  const { data, error, loading, reload } = useQuery<Resp>(`/sites${qs({ search: dq })}`, [dq])
  const [block, setBlock] = useState<{ kind: 'site' | 'domain'; id: string; name: string } | null>(null)
  const [reason, setReason] = useState('')
  const c = data?.counts
  const domains = (data?.domains ?? []).filter((d) => !dq || d.domain.includes(dq.toLowerCase()) || d.restaurant.toLowerCase().includes(dq.toLowerCase()))

  return (
    <>
      <PageHead title="Websites" sub="Restaurant websites, connected domains and online orders from them." />
      {c && (
        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
          {[
            ['Websites', c.sites, Globe], ['Published', c.published, CheckCircle2], ['Live domains', c.live, ShieldCheck], ['Waiting for DNS', c.pending, Clock], ['Orders · 30 days', `${c.orders} · ${rupees(c.revenue)}`, Star]
          ].map(([l, v, I]) => {
            const Icon = I as typeof Globe
            return (
              <div key={l as string} className="card p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-ink-500"><Icon size={14} className="text-brand-600" /> {l as string}</div>
                <div className="mt-1 text-xl font-extrabold">{v as string}</div>
              </div>
            )
          })}
        </div>
      )}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchBox value={q} onChange={setQ} placeholder="Restaurant, address or domain" />
        <div className="inline-flex rounded-xl bg-ink-100/70 p-1">
          {(['sites', 'domains'] as const).map((v) => (
            <button key={v} onClick={() => setView(v)} className={cn('rounded-lg px-3 py-1.5 text-[13px] font-semibold', view === v ? 'bg-white shadow-sm' : 'text-ink-500')}>{v === 'sites' ? 'Websites' : `Domains${data ? ` (${data.domains.length})` : ''}`}</button>
          ))}
        </div>
        <Button className="ml-auto" size="sm" onClick={reload}><RefreshCw size={14} /> Refresh</Button>
      </div>
      {error && <ErrorBox msg={error} retry={reload} />}
      <div className="card overflow-hidden">
        {loading && !data ? <Loading /> : view === 'sites' ? (
          <DataTable rows={data?.sites ?? []} keyOf={(s) => s.restaurant_id} onRow={(s) => adminGo('restaurants', s.restaurant_id)} empty="No websites yet. They appear when an owner opens More tools › Website." cols={[
            { h: 'Restaurant', cell: (s) => <div><div className="font-bold">{s.restaurant}</div><a href={s.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="text-xs text-brand-700 hover:underline">{s.url.replace(/^https?:\/\//, '')}</a></div> },
            { h: 'Status', cell: (s) => (s.blocked ? <div><Pill tone="red">Blocked</Pill>{s.blocked_reason && <div className="mt-0.5 max-w-48 truncate text-[11px] text-rose-600">{s.blocked_reason}</div>}</div> : s.published ? <Pill tone="green">Live</Pill> : <Pill tone="gray">Draft</Pill>) },
            { h: 'Domains', cell: (s) => {
              const ds = (data?.domains ?? []).filter((d) => d.restaurant_id === s.restaurant_id)
              return ds.length ? <div className="space-y-0.5">{ds.map((d) => <div key={d.id} className="flex items-center gap-1.5 text-xs"><span className={cn('size-1.5 rounded-full', d.status === 'live' ? 'bg-brand-500' : d.status === 'blocked' ? 'bg-rose-500' : 'bg-saffron-400')} />{d.domain}</div>)}</div> : <span className="text-xs text-ink-400">None</span>
            } },
            { h: 'Google', cell: (s) => (s.google ? <Pill tone="green">Linked</Pill> : <span className="text-xs text-ink-400">No</span>), mobile: false },
            { h: 'Orders', cell: (s) => <span className="font-semibold">{s.orders} · {rupees(s.revenue)}</span> },
            { h: 'Plan', cell: (s) => <span className="capitalize">{s.plan_id}</span>, mobile: false },
            { h: 'Updated', cell: (s) => rel(s.updated_at), mobile: false },
            { h: '', cell: (s) => can('manager') && (
              <div onClick={(e) => e.stopPropagation()} className="flex justify-end">
                {s.blocked ? <Button size="sm" onClick={() => act(() => aapi('POST', `/sites/${s.restaurant_id}/block`, { blocked: false }), 'Website switched back on').then(reload)}>Unblock</Button> : <Button size="sm" tone="danger" onClick={() => (setReason(''), setBlock({ kind: 'site', id: s.restaurant_id, name: s.restaurant }))}><Ban size={13} /> Block</Button>}
              </div>
            ) }
          ]} />
        ) : (
          <DataTable rows={domains} keyOf={(d) => d.id} empty="No custom domains yet." cols={[
            { h: 'Domain', cell: (d) => <div><a href={`https://${d.domain}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 font-bold hover:underline">{d.domain} <ExternalLink size={12} className="text-ink-400" /></a><button onClick={() => adminGo('restaurants', d.restaurant_id)} className="text-xs text-ink-400 hover:underline">{d.restaurant}</button></div> },
            { h: 'Status', cell: (d) => <div>{d.status === 'live' ? <Pill tone="green">{d.https_ok ? 'Live · HTTPS' : 'Live'}</Pill> : d.status === 'blocked' ? <Pill tone="red">Blocked</Pill> : <Pill tone="amber">Waiting for DNS</Pill>}{(d.last_error || d.blocked_reason) && <div className="mt-0.5 max-w-64 truncate text-[11px] text-ink-500" title={d.last_error ?? d.blocked_reason ?? ''}>{d.blocked_reason ?? d.last_error}</div>}</div> },
            { h: 'Last check', cell: (d) => rel(d.last_check_at) },
            { h: 'Added', cell: (d) => rel(d.created_at), mobile: false },
            { h: '', cell: (d) => (
              <div className="flex justify-end gap-1.5">
                {d.status !== 'blocked' && can('support') && <Button size="sm" onClick={() => act(() => aapi('POST', `/sites/domains/${d.id}/check`), 'Checked').then(reload)}><RefreshCw size={13} /> Check</Button>}
                {can('manager') && (d.status === 'blocked' ? <Button size="sm" onClick={() => act(() => aapi('POST', `/sites/domains/${d.id}/block`, { blocked: false }), 'Domain unblocked').then(reload)}>Unblock</Button> : <Button size="sm" tone="danger" onClick={() => (setReason(''), setBlock({ kind: 'domain', id: d.id, name: d.domain }))}><Ban size={13} /> Block</Button>)}
                {can('manager') && <Button size="sm" tone="ghost" onClick={() => confirm(`Remove ${d.domain}? The owner can add it again.`) && act(() => aapi('DELETE', `/sites/domains/${d.id}`), 'Domain removed').then(reload)}><Trash2 size={13} /></Button>}
              </div>
            ) }
          ]} />
        )}
      </div>

      <SitesSettings />

      <Modal open={!!block} onClose={() => setBlock(null)} title={`Block ${block?.name ?? ''}?`} footer={
        <div className="flex justify-end gap-2">
          <Button tone="ghost" onClick={() => setBlock(null)}>Cancel</Button>
          <Button tone="danger" onClick={async () => {
            if (!block) return
            const ok = await act(() => aapi('POST', block.kind === 'site' ? `/sites/${block.id}/block` : `/sites/domains/${block.id}/block`, { blocked: true, reason }), block.kind === 'site' ? 'Website blocked' : 'Domain blocked')
            if (ok) (setBlock(null), reload())
          }}><Ban size={14} /> Block</Button>
        </div>
      }>
        <p className="mb-3 text-sm text-ink-500">{block?.kind === 'site' ? 'The website stops showing to guests and the owner cannot publish it again until you unblock it.' : 'The domain stops working and no HTTPS certificate is issued for it. Nobody can connect it to BiteChez again until you unblock it.'}</p>
        <Field label="Reason (the owner sees this)"><input value={reason} onChange={(e) => setReason(e.target.value.slice(0, 300))} className={inputCls} placeholder="For example: trademark complaint" /></Field>
      </Modal>
    </>
  )
}

function SitesSettings() {
  const { data, reload } = useQuery<SettingsResp>('/sites/settings')
  const { data: plans } = useQuery<{ id: string; name: string }[]>('/plans')
  const [key, setKey] = useState('')
  const [ip, setIp] = useState('')
  const [planSel, setPlanSel] = useState<string[] | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (data) (setIp(data.serverIp), setPlanSel(data.customDomainPlans))
  }, [data])
  if (!data) return null
  const owner = can('owner')
  const save = async (body: Record<string, unknown>, ok: string) => {
    setBusy(true)
    if (await act(() => aapi('PUT', '/sites/settings', body), ok)) (setKey(''), reload())
    setBusy(false)
  }
  const planList = Array.isArray(plans) ? plans : []
  return (
    <div className="mt-6 grid gap-4 lg:grid-cols-2">
      <div className="card p-5">
        <div className="mb-1 flex items-center gap-2 font-bold"><KeyRound size={16} className="text-brand-600" /> Google reviews key</div>
        <p className="mb-3 text-xs text-ink-500">A Google Maps Platform API key with the Places API (New) switched on. Restaurants use it to show their real Google rating and reviews. Reviews are cached for 6 hours per restaurant.</p>
        <div className="mb-2 text-xs">{data.googleKey ? <span className="font-semibold text-brand-700">Saved: {data.googleKey}{data.googleFromEnv ? ' (from server .env)' : ''}</span> : <span className="font-semibold text-saffron-700">Not set: reviews are off for every restaurant.</span>}</div>
        <div className="flex gap-2">
          <input value={key} onChange={(e) => setKey(e.target.value.trim())} className={inputCls} placeholder="AIza…" disabled={!owner} type="password" autoComplete="off" />
          <Button tone="primary" disabled={!owner || busy || key.length < 20} onClick={() => save({ googleKey: key }, 'Google key saved')}>{busy ? <Loader2 size={14} className="animate-spin" /> : 'Save'}</Button>
        </div>
        {data.googleKey && !data.googleFromEnv && owner && <button onClick={() => save({ googleKey: '' }, 'Google key removed')} className="mt-2 text-xs font-semibold text-rose-600 hover:underline">Remove key</button>}
      </div>
      <div className="card p-5">
        <div className="mb-1 flex items-center gap-2 font-bold"><Globe size={16} className="text-brand-600" /> Custom domains</div>
        <p className="mb-3 text-xs text-ink-500">Owners point their domain to this server. Subdomains use <b>*.{data.main}</b>, so add a wildcard DNS record <b>*</b> → server IP at your own domain provider once.</p>
        <Field label="Server IP shown to owners" hint={`Detected from ${data.main}: ${data.detectedIps.join(', ') || 'not found'}. Leave empty to use the detected address.`}>
          <div className="flex gap-2">
            <input value={ip} onChange={(e) => setIp(e.target.value)} className={inputCls} placeholder={data.detectedIps[0] ?? '187.77.130.241'} disabled={!owner} />
            <Button disabled={!owner || busy || ip === data.serverIp} onClick={() => save({ serverIp: ip.trim() }, 'Server IP saved')}>Save</Button>
          </div>
        </Field>
        <div className="mt-4 text-xs font-semibold text-ink-500">Plans that can connect their own domain</div>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          <button disabled={!owner} onClick={() => setPlanSel(null)} className={cn('h-8 rounded-lg px-3 text-xs font-bold ring-1', planSel === null ? 'bg-brand-50 text-brand-700 ring-brand-400' : 'ring-ink-200')}>Every plan</button>
          {planList.map((p) => {
            const on = planSel?.includes(p.id) ?? false
            return <button key={p.id} disabled={!owner} onClick={() => setPlanSel((s) => (s === null ? [p.id] : on ? s.filter((x) => x !== p.id) : [...s, p.id]))} className={cn('h-8 rounded-lg px-3 text-xs font-bold ring-1', on ? 'bg-brand-50 text-brand-700 ring-brand-400' : 'ring-ink-200')}>{p.name}</button>
          })}
        </div>
        <Button className="mt-3" size="sm" tone="primary" disabled={!owner || busy || JSON.stringify(planSel) === JSON.stringify(data.customDomainPlans)} onClick={() => save({ customDomainPlans: planSel }, 'Saved')}>Save plans</Button>
      </div>
    </div>
  )
}
