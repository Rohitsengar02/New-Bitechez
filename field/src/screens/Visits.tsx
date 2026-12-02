import { useEffect, useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { Search, X, Phone, MessageCircle, MapPin, Navigation, Pencil, Trash2, Send, Store, CalendarClock, Receipt, StickyNote, User, CheckCheck, Clock, AlertCircle } from 'lucide-react'
import { api, errMsg, STATUS, INTEREST, type Visit, type Status } from '../lib/api'
import { useApp } from '../lib/store'
import { Pill, Spinner, Empty, TopBar, Button, ErrorBox, cn, when, ago } from '../components/ui'
import MapView, { mapsLink } from '../components/Map'

export function VisitCard({ v, showAgent }: { v: Visit; showAgent?: boolean }) {
  const go = useApp((s) => s.go)
  const st = STATUS[v.status]
  return (
    <motion.button layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} onClick={() => go({ name: 'visit', id: v.id })} className="card flex w-full items-start gap-3 p-3.5 text-left active:scale-[0.99]">
      <div className="grid size-11 shrink-0 place-items-center rounded-xl text-white" style={{ background: st.dot }}><Store size={20} /></div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1 truncate text-[15px] font-extrabold">{v.restoName}</div>
          <div className="shrink-0 text-[11px] font-bold text-ink-400">{ago(v.visitedAt)}</div>
        </div>
        <div className="truncate text-xs text-ink-500">{[v.ownerName, v.city, v.billingSoftware].filter(Boolean).join(' · ') || '—'}</div>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <Pill className={st.cls}>{st.label}</Pill>
          {v.interest && <Pill className={INTEREST[v.interest].cls}>{INTEREST[v.interest].label}</Pill>}
          {v.followUpAt && v.status !== 'won' && v.status !== 'lost' && <Pill className="bg-white text-ink-500 ring-ink-200"><CalendarClock size={11} />{when(v.followUpAt, false).replace(/ \d{4}$/, '')}</Pill>}
          {showAgent && v.agentName && <span className="text-[11px] font-semibold text-ink-400">by {v.agentName}</span>}
        </div>
      </div>
    </motion.button>
  )
}

const FILTERS: [string, string][] = [['', 'All'], ['hot', '🔥 Hot'], ['due', 'Follow-ups due'], ['new', 'New'], ['follow_up', 'Follow up'], ['demo', 'Demo'], ['won', 'Won'], ['lost', 'Lost']]

export function VisitsScreen({ filter: initial = '' }: { filter?: string }) {
  const { session, bump } = useApp()
  const admin = session!.agent.role === 'admin'
  const [scope, setScope] = useState<'mine' | 'all'>(admin ? 'all' : 'mine')
  const [filter, setFilter] = useState(initial)
  const [q, setQ] = useState('')
  const [dq, setDq] = useState('')
  const [rows, setRows] = useState<Visit[] | null>(null)
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [err, setErr] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setDq(q), 300)
    return () => clearTimeout(t)
  }, [q])
  const qs = useMemo(() => {
    const p = new URLSearchParams({ scope, pageSize: '30' })
    if (dq) p.set('q', dq)
    if (filter === 'hot') p.set('interest', 'hot')
    else if (filter === 'due') p.set('due', 'true')
    else if (filter) p.set('status', filter)
    return p
  }, [scope, filter, dq])
  useEffect(() => {
    setRows(null)
    setPage(1)
    api<{ rows: Visit[]; total: number }>('GET', `/visits?${qs}&page=1`).then((r) => (setRows(r.rows), setTotal(r.total), setErr(''))).catch((e) => (setErr(errMsg(e)), setRows([])))
  }, [qs, bump])
  const more = async () => {
    const r = await api<{ rows: Visit[]; total: number }>('GET', `/visits?${qs}&page=${page + 1}`)
    setPage(page + 1)
    setRows((x) => [...(x ?? []), ...r.rows])
  }
  return (
    <div className="pt-safe pb-28">
      <div className="sticky top-0 z-20 bg-ink-50/95 px-5 pt-4 pb-3 backdrop-blur">
        <div className="flex items-center gap-2">
          <label className="relative block flex-1">
            <Search size={17} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Restaurant, owner, number, city" className="h-12 w-full rounded-xl bg-white pr-9 pl-10 text-[15px] ring-1 ring-ink-200 outline-none focus:ring-2 focus:ring-brand-400" />
            {q && <button onClick={() => setQ('')} className="absolute top-1/2 right-3 -translate-y-1/2 text-ink-400" aria-label="Clear"><X size={16} /></button>}
          </label>
          {admin && (
            <button onClick={() => setScope(scope === 'all' ? 'mine' : 'all')} className="h-12 shrink-0 rounded-xl bg-white px-3 text-xs font-extrabold ring-1 ring-ink-200">{scope === 'all' ? 'Team' : 'Mine'}</button>
          )}
        </div>
        <div className="no-scrollbar -mx-5 mt-3 flex gap-2 overflow-x-auto px-5">
          {FILTERS.map(([k, l]) => (
            <button key={k} onClick={() => setFilter(k)} className={cn('shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-bold ring-1 transition', filter === k ? 'bg-ink-900 text-white ring-ink-900' : 'bg-white text-ink-600 ring-ink-200')}>{l}</button>
          ))}
        </div>
      </div>
      <div className="space-y-2.5 px-5">
        {err && <ErrorBox msg={err} />}
        {rows === null ? <Spinner /> : rows.length === 0 ? (
          <Empty icon={<Store size={28} />} title="No visits here" body={dq || filter ? 'Try another search or filter.' : 'Visits you save show up here.'} />
        ) : (
          <>
            <div className="text-xs font-bold text-ink-400">{total} visit{total === 1 ? '' : 's'}</div>
            {rows.map((v) => <VisitCard key={v.id} v={v} showAgent={scope === 'all'} />)}
            {rows.length < total && <Button className="w-full" onClick={more}>Load more</Button>}
          </>
        )}
      </div>
    </div>
  )
}

type WaRow = { to_phone: string; status: string; error: string | null; created_at: string; sent_at: string | null }

export function VisitDetail({ id }: { id: string }) {
  const { session, go, back, say, refresh, bump } = useApp()
  const admin = session!.agent.role === 'admin'
  const [d, setD] = useState<{ visit: Visit; whatsapp: WaRow[] } | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState('')
  const load = () => api<{ visit: Visit; whatsapp: WaRow[] }>('GET', `/visits/${id}`).then(setD).catch((e) => setErr(errMsg(e)))
  useEffect(() => void load(), [id, bump])
  if (err) return <><TopBar title="Visit" /><div className="p-5"><ErrorBox msg={err} retry={load} /></div></>
  if (!d) return <><TopBar title="Visit" /><Spinner /></>
  const v = d.visit
  const setStatus = async (status: Status) => {
    setBusy(status)
    try {
      const r = await api<{ visit: Visit }>('PATCH', `/visits/${id}`, { status })
      setD({ ...d, visit: r.visit })
      refresh()
    } catch (e) {
      say(errMsg(e), 'err')
    } finally {
      setBusy('')
    }
  }
  const resend = async () => {
    setBusy('wa')
    try {
      const r = await api<{ whatsapp: { to: string; queued: boolean; error?: string }[] }>('POST', `/visits/${id}/whatsapp`, {})
      const bad = r.whatsapp.find((x) => x.error)
      say(bad ? bad.error! : `WhatsApp queued to ${r.whatsapp.length} number${r.whatsapp.length > 1 ? 's' : ''}`, bad ? 'err' : 'ok')
      void load()
    } catch (e) {
      say(errMsg(e), 'err')
    } finally {
      setBusy('')
    }
  }
  const del = async () => {
    if (!confirm(`Delete the visit to ${v.restoName}? This cannot be undone.`)) return
    try {
      await api('DELETE', `/visits/${id}`)
      say('Visit deleted')
      refresh()
      back()
    } catch (e) {
      say(errMsg(e), 'err')
    }
  }
  const phones = [
    v.ownerMobile && { who: v.ownerName || 'Owner', role: 'Owner', n: v.ownerMobile },
    v.contactMobile && { who: v.contactName || 'Contact', role: v.contactRole || 'Contact', n: v.contactMobile },
    ...v.extraNumbers.map((n) => ({ who: 'Other number', role: 'Other', n }))
  ].filter(Boolean) as { who: string; role: string; n: string }[]
  const rows: [typeof Store, string, string | null][] = [
    [Store, 'Type', [v.businessType, v.outlets ? `${v.outlets} outlet${v.outlets > 1 ? 's' : ''}` : null].filter(Boolean).join(' · ') || null],
    [MapPin, 'Address', [v.address, v.city].filter(Boolean).join(', ') || null],
    [Receipt, 'Billing software', v.billingSoftware],
    [Receipt, 'Subscription', v.hasSubscription == null ? null : v.hasSubscription ? [v.subscriptionPlan, v.subscriptionCost ? `₹${v.subscriptionCost.toLocaleString('en-IN')}/yr` : null, v.subscriptionRenewal ? `renews ${v.subscriptionRenewal}` : null].filter(Boolean).join(' · ') || 'Yes' : 'No subscription'],
    [CalendarClock, 'Follow-up', v.followUpAt ? when(v.followUpAt, false) : null],
    [User, 'Visited by', `${v.agentName ?? '—'} · ${when(v.visitedAt)}`],
    [MessageCircle, 'Email', v.email]
  ]
  return (
    <div className="pb-10">
      <TopBar title={v.restoName} right={<button onClick={() => go({ name: 'edit', visit: v })} className="grid size-11 place-items-center rounded-xl text-ink-700 active:bg-ink-100" aria-label="Edit"><Pencil size={20} /></button>} />
      {v.lat != null && v.lng != null ? (
        <div className="relative h-56">
          <MapView visits={[{ id: v.id, restoName: v.restoName, lat: v.lat, lng: v.lng, status: v.status }]} fitKey={v.id} zoom={17} />
          <a href={mapsLink(v.lat, v.lng)} target="_blank" rel="noreferrer" className="absolute right-3 bottom-3 z-[500] flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-extrabold text-ink-800 shadow-(--shadow-lift)"><Navigation size={14} className="text-brand-600" /> Directions</a>
          <div className="absolute top-3 left-3 z-[500] rounded-lg bg-white/95 px-2 py-1 text-[11px] font-bold text-ink-500 shadow">{v.lat.toFixed(5)}, {v.lng.toFixed(5)}{v.accuracy ? ` · ±${Math.round(v.accuracy)} m` : ''}</div>
        </div>
      ) : (
        <div className="m-5 flex items-center gap-2 rounded-2xl bg-ink-100 p-4 text-sm text-ink-500"><MapPin size={16} /> No location was saved with this visit.</div>
      )}

      <div className="px-5 pt-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <Pill className={STATUS[v.status].cls}>{STATUS[v.status].label}</Pill>
          {v.interest && <Pill className={INTEREST[v.interest].cls}>{INTEREST[v.interest].label} lead</Pill>}
        </div>
        <div className="mt-3 text-xs font-bold text-ink-400 uppercase">Move to</div>
        <div className="no-scrollbar -mx-5 mt-2 flex gap-2 overflow-x-auto px-5">
          {(Object.keys(STATUS) as Status[]).map((s) => (
            <button key={s} disabled={!!busy} onClick={() => setStatus(s)} className={cn('flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-bold ring-1 transition', v.status === s ? 'bg-ink-900 text-white ring-ink-900' : 'bg-white text-ink-600 ring-ink-200')}>
              <span className="size-2 rounded-full" style={{ background: STATUS[s].dot }} />{STATUS[s].label}
            </button>
          ))}
        </div>
      </div>

      {phones.length > 0 && (
        <div className="card mx-5 mt-4 divide-y divide-ink-100">
          {phones.map((p) => (
            <div key={p.n + p.role} className="flex items-center gap-3 p-3.5">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-extrabold">{p.who}</div>
                <div className="text-xs text-ink-500">{p.role} · +91 {p.n}</div>
              </div>
              <a href={`tel:+91${p.n}`} className="grid size-11 place-items-center rounded-xl bg-ink-50 text-ink-700 ring-1 ring-ink-100" aria-label="Call"><Phone size={18} /></a>
              <a href={`https://wa.me/91${p.n}`} target="_blank" rel="noreferrer" className="grid size-11 place-items-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-brand-100" aria-label="WhatsApp chat"><MessageCircle size={18} /></a>
            </div>
          ))}
        </div>
      )}

      <div className="card mx-5 mt-4 divide-y divide-ink-100">
        {rows.filter((r) => r[2]).map(([Icon, label, val]) => (
          <div key={label} className="flex items-start gap-3 p-3.5">
            <Icon size={17} className="mt-0.5 shrink-0 text-ink-400" />
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-ink-400 uppercase">{label}</div>
              <div className="text-sm font-semibold break-words">{val}</div>
            </div>
          </div>
        ))}
        {v.notes && (
          <div className="flex items-start gap-3 p-3.5">
            <StickyNote size={17} className="mt-0.5 shrink-0 text-ink-400" />
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-ink-400 uppercase">Notes</div>
              <div className="text-sm whitespace-pre-wrap">{v.notes}</div>
            </div>
          </div>
        )}
      </div>

      <div className="card mx-5 mt-4 p-4">
        <div className="flex items-center justify-between">
          <div className="text-sm font-extrabold">WhatsApp to the owner</div>
          <Button size="sm" busy={busy === 'wa'} onClick={resend}><Send size={14} /> {d.whatsapp.length ? 'Send again' : 'Send now'}</Button>
        </div>
        {d.whatsapp.length === 0 ? <div className="mt-2 text-xs text-ink-400">No message sent for this visit.</div> : (
          <div className="mt-3 space-y-2">
            {d.whatsapp.map((m, i) => (
              <div key={i} className="flex items-center gap-2 text-xs">
                {m.status === 'sent' ? <CheckCheck size={15} className="text-brand-500" /> : m.status === 'failed' ? <AlertCircle size={15} className="text-rose-500" /> : <Clock size={15} className="text-saffron-500" />}
                <span className="font-bold">+{m.to_phone}</span>
                <span className="flex-1 truncate text-ink-400">{m.status === 'failed' ? m.error : m.status === 'sent' ? `Sent ${ago(m.sent_at)}` : 'In queue'}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {admin && <div className="px-5 pt-5"><Button tone="danger" className="w-full" onClick={del}><Trash2 size={16} /> Delete visit</Button></div>}
    </div>
  )
}
