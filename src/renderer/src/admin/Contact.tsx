import { useEffect, useMemo, useState } from 'react'
import { motion } from 'motion/react'
import {
  Inbox, MessagesSquare, Contact as ContactIcon, Plus, Pencil, Trash2, ChevronRight, CornerDownRight, Send, Check, RotateCcw, Phone, Mail, Globe, MapPin, Clock,
  MessageCircle, RefreshCw, Link2, Bot, User, Headset
} from 'lucide-react'
import { Button, Modal, Field, inputCls, Badge, Toggle, StatCard } from '@/components/ui'
import { cn } from '@/lib/format'
import { DownloadResources } from './Resources'
import { useQuery, aapi, act, can, rel, date, Loading, ErrorBox, PageHead } from './kit'

// Admin › Contact: the contact details every restaurant sees, the tap-only help chat (questions and
// answers) and the inbox of queries restaurants send from it.

export type Qa = { id: string; parent_id: string | null; label: string; answer: string; icon: string; raise: boolean; sort: number; active: boolean }
export type ContactInfo = {
  title: string; subtitle: string; phone: string; whatsapp: string; email: string; website: string
  address: string; hours: string; mapUrl: string; instagram: string; facebook: string; youtube: string; note: string
}
type Msg = { id: string; author: 'user' | 'admin' | 'bot'; name: string; text: string; created_at: string }
type Query = { id: string; restaurant_id: string; restaurant: string; owner_mobile: string | null; user_name: string | null; topic: string; path: string[]; status: 'open' | 'answered' | 'closed'; admin_unread: number; created_at: string; updated_at: string; messages: Msg[] }
type Data = { contact: ContactInfo; qa: Qa[]; queries: Query[]; counts: Record<string, number> }

type Tab = 'queries' | 'qa' | 'info' | 'downloads'
const QUICK = ['Thanks for reaching out. We are looking into this now.', 'This is fixed now. Please check and let us know.', 'We will call you in the next few minutes.', 'Please update the app to the latest version from the Downloads links, then try again.']
const statusTone = { open: 'amber', answered: 'green', closed: 'gray' } as const

export default function ContactPage() {
  const { data, error, loading, reload } = useQuery<Data>('/support')
  const [tab, setTab] = useState<Tab>('queries')
  if (error && !data) return <ErrorBox msg={error} retry={reload} />
  if ((loading && !data) || !data) return <Loading />
  const open = data.counts.open ?? 0
  return (
    <>
      <PageHead title="Contact & help" sub="What restaurants see in More tools › Contact & help, and the queries they send you." actions={<Button onClick={() => void reload()}><RefreshCw size={15} /> Refresh</Button>} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard index={0} label="Waiting for you" value={open} icon={<Inbox size={20} />} tone="amber" />
        <StatCard index={1} label="Answered" value={data.counts.answered ?? 0} icon={<MessagesSquare size={20} />} />
        <StatCard index={2} label="Closed" value={data.counts.closed ?? 0} icon={<Check size={20} />} tone="blue" />
        <StatCard index={3} label="Help topics" value={data.qa.filter((n) => n.active).length} icon={<Bot size={20} />} tone="violet" />
      </div>
      <div className="no-scrollbar mb-3 flex gap-1 overflow-x-auto rounded-xl bg-white p-1 ring-1 ring-ink-100">
        {([['queries', 'Queries', open], ['qa', 'Questions & answers'], ['info', 'Contact details'], ['downloads', 'Download resources']] as [Tab, string, number?][]).map(([k, label, n]) => (
          <button key={k} onClick={() => setTab(k)} className={cn('relative flex-1 rounded-lg px-3 py-2 text-sm font-bold whitespace-nowrap transition', tab === k ? 'text-brand-700' : 'text-ink-500 hover:text-ink-800')}>
            {tab === k && <motion.span layoutId="contact-tab" className="absolute inset-0 rounded-lg bg-brand-50" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
            <span className="relative">{label}{n ? <span className="ml-1.5 rounded-full bg-saffron-500 px-1.5 text-[11px] text-white">{n}</span> : null}</span>
          </button>
        ))}
      </div>
      {tab === 'queries' && <Queries rows={data.queries} reload={reload} />}
      {tab === 'qa' && <QaEditor rows={data.qa} reload={reload} />}
      {tab === 'info' && <InfoEditor value={data.contact} reload={reload} />}
      {tab === 'downloads' && <DownloadResources />}
    </>
  )
}

// ------------------------------------------------------------------------------------------ queries
function Queries({ rows, reload }: { rows: Query[]; reload: () => void }) {
  const [filter, setFilter] = useState<'all' | 'open' | 'answered' | 'closed'>('all')
  const list = rows.filter((r) => filter === 'all' || r.status === filter)
  const [sel, setSel] = useState<string | null>(null)
  const cur = rows.find((r) => r.id === sel) ?? null
  const [text, setText] = useState('')
  useEffect(() => {
    if (cur?.admin_unread) void aapi('POST', `/support/queries/${cur.id}/seen`).catch(() => {})
  }, [cur?.id])
  const send = async (close: boolean) => {
    if (!cur || !text.trim()) return
    if (await act(() => aapi('POST', `/support/queries/${cur.id}/reply`, { text: text.trim(), close }), close ? 'Reply sent and query closed' : 'Reply sent')) (setText(''), reload())
  }
  const setStatus = async (status: Query['status']) => cur && (await act(() => aapi('POST', `/support/queries/${cur.id}/status`, { status }), status === 'closed' ? 'Query closed' : 'Query reopened')) && reload()

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      <div className={cn('card overflow-hidden', cur && 'max-lg:hidden')}>
        <div className="no-scrollbar flex gap-1 overflow-x-auto border-b border-ink-100 p-2">
          {(['all', 'open', 'answered', 'closed'] as const).map((k) => (
            <button key={k} onClick={() => setFilter(k)} className={cn('rounded-lg px-3 py-1.5 text-xs font-bold capitalize', filter === k ? 'bg-ink-900 text-white' : 'text-ink-500 hover:bg-ink-50')}>{k}</button>
          ))}
        </div>
        <div className="max-h-[65vh] divide-y divide-ink-50 overflow-y-auto">
          {!list.length && <div className="py-14 text-center text-sm text-ink-400">No {filter === 'all' ? '' : filter} queries.</div>}
          {list.map((r) => (
            <button key={r.id} onClick={() => setSel(r.id)} className={cn('block w-full px-4 py-3 text-left transition hover:bg-brand-50/40', sel === r.id && 'bg-brand-50/70')}>
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-sm font-bold">{r.restaurant}</span>
                {r.admin_unread > 0 && <span className="size-2 rounded-full bg-saffron-500" />}
                <span className="text-[11px] text-ink-400">{rel(r.updated_at)}</span>
              </div>
              <div className="mt-0.5 truncate text-xs text-ink-600">{r.topic}</div>
              <div className="mt-1.5 flex items-center gap-1.5"><Badge tone={statusTone[r.status]}>{r.status}</Badge><span className="truncate text-[11px] text-ink-400">{r.path.slice(0, -1).join(' › ')}</span></div>
            </button>
          ))}
        </div>
      </div>

      <div className={cn('card flex min-h-[28rem] flex-col overflow-hidden', !cur && 'max-lg:hidden')}>
        {!cur ? (
          <div className="grid flex-1 place-items-center p-8 text-center text-sm text-ink-400"><div><Inbox size={28} className="mx-auto mb-2 text-ink-300" />Pick a query to read and reply.</div></div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 p-3">
              <button onClick={() => setSel(null)} className="rounded-lg px-2 py-1 text-sm font-bold text-ink-500 lg:hidden">‹ Back</button>
              <div className="min-w-0 flex-1">
                <div className="truncate font-bold">{cur.restaurant}</div>
                <div className="truncate text-xs text-ink-500">{cur.path.join(' › ')} · {cur.user_name ?? 'Owner'} · started {date(cur.created_at, true)}</div>
              </div>
              {cur.owner_mobile && <a href={`tel:${cur.owner_mobile}`} className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold text-ink-700 ring-1 ring-ink-200"><Phone size={13} /> {cur.owner_mobile}</a>}
              <Badge tone={statusTone[cur.status]}>{cur.status}</Badge>
              {cur.status === 'closed' ? <Button size="sm" tone="ghost" onClick={() => void setStatus('open')}><RotateCcw size={14} /> Reopen</Button> : <Button size="sm" tone="ghost" onClick={() => void setStatus('closed')}><Check size={14} /> Close</Button>}
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto bg-ink-50/50 p-4">
              {cur.messages.map((m) => (
                <div key={m.id} className={cn('flex gap-2', m.author === 'admin' ? 'justify-end' : 'justify-start')}>
                  {m.author !== 'admin' && <span className={cn('grid size-7 shrink-0 place-items-center rounded-full', m.author === 'bot' ? 'bg-brand-100 text-brand-700' : 'bg-ink-200 text-ink-600')}>{m.author === 'bot' ? <Bot size={14} /> : <User size={14} />}</span>}
                  <div className={cn('max-w-[78%] rounded-2xl px-3 py-2 text-sm', m.author === 'admin' ? 'rounded-br-md bg-brand-600 text-white' : m.author === 'bot' ? 'rounded-bl-md bg-white text-ink-600 ring-1 ring-ink-100' : 'rounded-bl-md bg-white text-ink-900 ring-1 ring-ink-100')}>
                    <div className="whitespace-pre-wrap">{m.text}</div>
                    <div className={cn('mt-0.5 text-[10px]', m.author === 'admin' ? 'text-brand-100' : 'text-ink-400')}>{m.name} · {date(m.created_at, true)}</div>
                  </div>
                </div>
              ))}
            </div>
            {can('support') && (
              <div className="border-t border-ink-100 p-3">
                <div className="no-scrollbar mb-2 flex gap-1.5 overflow-x-auto">
                  {QUICK.map((t) => <button key={t} onClick={() => setText(t)} className="shrink-0 rounded-full bg-ink-50 px-3 py-1 text-xs font-semibold text-ink-600 ring-1 ring-ink-100 hover:bg-brand-50">{t.length > 42 ? t.slice(0, 40) + '…' : t}</button>)}
                </div>
                <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a reply to the restaurant" className={cn(inputCls, 'h-auto py-2')} />
                <div className="mt-2 flex flex-wrap justify-end gap-2">
                  <Button size="sm" tone="ghost" disabled={!text.trim()} onClick={() => void send(true)}><Check size={14} /> Reply and close</Button>
                  <Button size="sm" tone="primary" disabled={!text.trim()} onClick={() => void send(false)}><Send size={14} /> Send reply</Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------------------------------ Q&A tree
type Draft = Omit<Qa, 'id'> & { id?: string }
const blank = (parent_id: string | null, sort: number): Draft => ({ parent_id, label: '', answer: '', icon: '', raise: true, sort, active: true })

function QaEditor({ rows, reload }: { rows: Qa[]; reload: () => void }) {
  const [edit, setEdit] = useState<Draft | null>(null)
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set())
  const kids = useMemo(() => {
    const m = new Map<string | null, Qa[]>()
    for (const r of rows) m.set(r.parent_id, [...(m.get(r.parent_id) ?? []), r])
    for (const l of m.values()) l.sort((a, b) => a.sort - b.sort)
    return m
  }, [rows])
  const mgr = can('manager')
  const save = async () => {
    if (!edit) return
    const body = { parentId: edit.parent_id, label: edit.label, answer: edit.answer, icon: edit.icon, raise: edit.raise, sort: edit.sort, active: edit.active }
    if (await act(() => (edit.id ? aapi('PUT', `/support/qa/${edit.id}`, body) : aapi('POST', '/support/qa', body)), edit.id ? 'Topic saved' : 'Topic added')) (setEdit(null), reload())
  }
  const remove = async (r: Qa) => {
    const n = (kids.get(r.id) ?? []).length
    if (!confirm(`Delete "${r.label}"${n ? ` and its ${n} option${n === 1 ? '' : 's'}` : ''}?`)) return
    if (await act(() => aapi('DELETE', `/support/qa/${r.id}`), 'Topic deleted')) reload()
  }
  const toggle = async (r: Qa, active: boolean) => (await act(() => aapi('PUT', `/support/qa/${r.id}`, { parentId: r.parent_id, label: r.label, answer: r.answer, icon: r.icon, raise: r.raise, sort: r.sort, active }), active ? 'Shown' : 'Hidden')) && reload()

  const Node = ({ r, depth }: { r: Qa; depth: number }) => {
    const ch = kids.get(r.id) ?? []
    const isOpen = openIds.has(r.id)
    return (
      <>
        <div className={cn('flex items-start gap-2 px-3 py-2.5', depth === 0 ? 'bg-white' : 'bg-ink-50/40', !r.active && 'opacity-50')} style={{ paddingLeft: 12 + depth * 22 }}>
          <button onClick={() => setOpenIds((s) => { const n = new Set(s); n.has(r.id) ? n.delete(r.id) : n.add(r.id); return n })} className={cn('mt-0.5 grid size-6 shrink-0 place-items-center rounded-md text-ink-400 hover:bg-ink-100', !ch.length && 'invisible')} aria-label="Show options">
            <ChevronRight size={15} className={cn('transition', isOpen && 'rotate-90')} />
          </button>
          {depth > 0 && <CornerDownRight size={14} className="mt-1.5 shrink-0 text-ink-300" />}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold">{r.icon && <span>{r.icon}</span>}{r.label}{ch.length > 0 && <span className="text-xs font-semibold text-ink-400">{ch.length} option{ch.length === 1 ? '' : 's'}</span>}{r.raise && <Badge tone="amber">can send to team</Badge>}</div>
            {r.answer && <div className="mt-0.5 line-clamp-2 text-xs text-ink-500">{r.answer}</div>}
          </div>
          {mgr && (
            <div className="flex shrink-0 items-center gap-1">
              <Toggle on={r.active} onChange={(v) => void toggle(r, v)} label="Show" />
              <button onClick={() => setEdit(blank(r.id, ch.length + 1))} className="grid size-8 place-items-center rounded-lg text-ink-500 hover:bg-brand-50 hover:text-brand-700" aria-label="Add option"><Plus size={15} /></button>
              <button onClick={() => setEdit({ ...r })} className="grid size-8 place-items-center rounded-lg text-ink-500 hover:bg-ink-100" aria-label="Edit"><Pencil size={14} /></button>
              <button onClick={() => void remove(r)} className="grid size-8 place-items-center rounded-lg text-ink-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Delete"><Trash2 size={14} /></button>
            </div>
          )}
        </div>
        {isOpen && ch.map((c) => <Node key={c.id} r={c} depth={depth + 1} />)}
      </>
    )
  }

  const roots = kids.get(null) ?? []
  const parents = rows.filter((r) => r.id !== edit?.id)
  return (
    <>
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 p-3">
          <p className="min-w-0 flex-1 text-xs text-ink-500">Restaurants tap a topic, read its answer, then pick one of its options. Topics marked <b>can send to team</b> also offer “Send this to the BiteChez team”.</p>
          {mgr && <Button size="sm" tone="primary" onClick={() => setEdit(blank(null, roots.length + 1))}><Plus size={14} /> New topic</Button>}
        </div>
        <div className="divide-y divide-ink-100">
          {!roots.length && <div className="py-14 text-center text-sm text-ink-400">No topics yet.</div>}
          {roots.map((r) => <Node key={r.id} r={r} depth={0} />)}
        </div>
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit topic' : edit?.parent_id ? 'New option' : 'New topic'} footer={<><Button tone="ghost" onClick={() => setEdit(null)}>Cancel</Button><Button tone="primary" disabled={!edit || edit.label.trim().length < 2} onClick={() => void save()}><Check size={15} /> Save</Button></>}>
        {edit && (
          <div className="grid gap-3">
            <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-2">
              <Field label="Emoji"><input value={edit.icon} maxLength={4} onChange={(e) => setEdit({ ...edit, icon: e.target.value })} placeholder="🧾" className={cn(inputCls, 'text-center')} /></Field>
              <Field label="What the restaurant taps"><input value={edit.label} maxLength={120} onChange={(e) => setEdit({ ...edit, label: e.target.value })} placeholder="My printer is not printing" className={inputCls} /></Field>
            </div>
            <Field label="Answer shown in the chat"><textarea rows={4} value={edit.answer} maxLength={2000} onChange={(e) => setEdit({ ...edit, answer: e.target.value })} placeholder="Check that it is on and has paper, then…" className={cn(inputCls, 'h-auto py-2')} /></Field>
            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_6rem]">
              <Field label="Inside">
                <select value={edit.parent_id ?? ''} onChange={(e) => setEdit({ ...edit, parent_id: e.target.value || null })} className={inputCls}>
                  <option value="">Top level</option>
                  {parents.map((p) => <option key={p.id} value={p.id}>{p.parent_id ? '— ' : ''}{p.label}</option>)}
                </select>
              </Field>
              <Field label="Order"><input type="number" min={0} max={9999} value={edit.sort} onChange={(e) => setEdit({ ...edit, sort: Number(e.target.value) || 0 })} className={inputCls} /></Field>
            </div>
            <label className="flex items-center gap-2.5 text-sm font-semibold"><Toggle on={edit.raise} onChange={(v) => setEdit({ ...edit, raise: v })} label="Can send to team" /> Offer “Send this to the BiteChez team” after the answer</label>
            <label className="flex items-center gap-2.5 text-sm font-semibold"><Toggle on={edit.active} onChange={(v) => setEdit({ ...edit, active: v })} label="Show" /> Show to restaurants</label>
          </div>
        )}
      </Modal>
    </>
  )
}

// ------------------------------------------------------------------------------------------ contact details
function InfoEditor({ value, reload }: { value: ContactInfo; reload: () => void }) {
  const [f, setF] = useState(value)
  useEffect(() => setF(value), [value])
  const mgr = can('manager')
  const inp = (k: keyof ContactInfo, label: string, ph = '', max = 200) => (
    <Field label={label}><input value={f[k]} maxLength={max} disabled={!mgr} onChange={(e) => setF({ ...f, [k]: e.target.value })} placeholder={ph} className={inputCls} /></Field>
  )
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
      <div className="card p-4">
        <div className="mb-3 flex items-center gap-2 text-sm font-bold"><ContactIcon size={16} className="text-brand-600" /> Contact details</div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">{inp('title', 'Heading', 'We are here to help', 80)}</div>
          <div className="sm:col-span-2">{inp('subtitle', 'Line under the heading', '', 240)}</div>
          {inp('phone', 'Phone', '+91 98xxxxxxx', 30)}
          {inp('whatsapp', 'WhatsApp number', 'Same as phone if empty', 30)}
          {inp('email', 'Email', 'support@bitechez.com', 120)}
          {inp('website', 'Website', 'https://bitechez.com')}
          {inp('hours', 'Support hours', 'Mon to Sun, 9 AM to 10 PM', 120)}
          {inp('mapUrl', 'Google Maps link', 'https://maps.google.com/…', 400)}
          <div className="sm:col-span-2"><Field label="Address"><textarea rows={2} value={f.address} maxLength={300} disabled={!mgr} onChange={(e) => setF({ ...f, address: e.target.value })} className={cn(inputCls, 'h-auto py-2')} /></Field></div>
          {inp('instagram', 'Instagram link')}
          {inp('facebook', 'Facebook link')}
          {inp('youtube', 'YouTube link')}
          {inp('note', 'Note (e.g. holiday hours)', '', 500)}
        </div>
        <p className="mt-3 text-xs text-ink-400">Empty phone and email fall back to the support phone and email in Settings.</p>
        {mgr && <div className="mt-3 flex justify-end"><Button tone="primary" onClick={() => void act(() => aapi('PUT', '/support/contact', f), 'Contact details saved').then((ok) => { if (ok) reload() })}><Check size={15} /> Save</Button></div>}
      </div>
      <div>
        <div className="mb-2 text-xs font-bold tracking-wide text-ink-400 uppercase">How restaurants see it</div>
        <ContactPreview c={f} />
      </div>
    </div>
  )
}

export function ContactPreview({ c }: { c: ContactInfo }) {
  const items = [
    c.phone && { icon: <Phone size={15} />, label: 'Call', value: c.phone },
    c.whatsapp && { icon: <MessageCircle size={15} />, label: 'WhatsApp', value: c.whatsapp },
    c.email && { icon: <Mail size={15} />, label: 'Email', value: c.email },
    c.website && { icon: <Globe size={15} />, label: 'Website', value: c.website.replace(/^https?:\/\//, '') },
    c.hours && { icon: <Clock size={15} />, label: 'Hours', value: c.hours },
    c.address && { icon: <MapPin size={15} />, label: 'Address', value: c.address }
  ].filter(Boolean) as { icon: React.ReactNode; label: string; value: string }[]
  return (
    <div className="card overflow-hidden">
      <div className="bg-gradient-to-br from-brand-600 to-brand-800 p-4 text-white">
        <Headset size={22} className="mb-2 opacity-90" />
        <div className="text-lg font-extrabold">{c.title || 'We are here to help'}</div>
        {c.subtitle && <div className="mt-0.5 text-sm text-brand-100">{c.subtitle}</div>}
      </div>
      <div className="divide-y divide-ink-100">
        {items.map((i) => <div key={i.label} className="flex items-center gap-3 px-4 py-2.5 text-sm"><span className="text-brand-600">{i.icon}</span><span className="w-20 shrink-0 text-xs text-ink-400">{i.label}</span><span className="min-w-0 truncate font-semibold">{i.value}</span></div>)}
        {(c.instagram || c.facebook || c.youtube) && (
          <div className="flex flex-wrap gap-2 px-4 py-2.5 text-xs font-semibold text-ink-600">{([['Instagram', c.instagram], ['Facebook', c.facebook], ['YouTube', c.youtube]] as const).filter(([, u]) => u).map(([n]) => <span key={n} className="flex items-center gap-1 rounded-full bg-ink-50 px-2.5 py-1 ring-1 ring-ink-100"><Link2 size={12} /> {n}</span>)}</div>
        )}
        {c.note && <div className="bg-saffron-50 px-4 py-2.5 text-xs text-saffron-600">{c.note}</div>}
      </div>
    </div>
  )
}
