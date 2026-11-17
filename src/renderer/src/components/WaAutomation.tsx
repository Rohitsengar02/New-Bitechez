import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { motion } from 'motion/react'
import {
  Plus, Pencil, Trash2, Send, Image as ImageIcon, Video, FileText, Music, X, Receipt, ChefHat, BellRing, UtensilsCrossed, Ban, Star, Gift, UserRoundX, Clock,
  FlaskConical, Link2, CalendarClock, BarChart3, Download, MessageCircle, CheckCheck, AlertTriangle, Smartphone, Megaphone, RefreshCw
} from 'lucide-react'
import { api, apiBase, errMsg } from '@/lib/api'
import { useAccount } from '@/store/account'
import { usePos } from '@/store/pos'
import { useOps } from '@/store/ops'
import { Button, Badge, Modal, Field, Toggle, Segmented, Empty, SectionTitle, inputCls } from '@/components/ui'
import { MediaPicker } from '@/components/MediaLibrary'
import type { LibFile } from '@/lib/media'
import { downloadBlob } from '@/lib/billPdf'
import { cn, ago } from '@/lib/format'

// WhatsApp automations that run on the BiteChez server: flows (order received, ready, served, bill PDF,
// stamps), campaigns with photos, videos or PDFs, and owner reports with the "hi" menu.

type Media = { fileId: string; kind: 'image' | 'video' | 'audio' | 'document'; name: string; mime: string }
type Flow = {
  id: string; builtin: string | null; name: string; trigger: string; delayMin: number; message: string; media: Media | null; attachBill: boolean
  conditions: { minAmount?: number; channels?: string[]; days?: number }; enabled: boolean; sent: number
}
type FlowsRes = { flows: Flow[]; triggers: Record<string, string>; sample: Record<string, string | number>; reviewUrl: string }

const token = () => useAccount.getState().account?.token
const call = <T,>(method: string, path: string, body?: unknown) => api<T>(method, path, { token: token(), body, timeoutMs: 60_000 })
const toast = (title: string, body?: string, tone: 'success' | 'info' | 'warn' = 'success') => usePos.getState().toast({ title, body, tone })
const fill = (t: string, v: Record<string, string | number>) => t.replace(/\{(\w+)\}/g, (m, k: string) => (v[k] !== undefined ? String(v[k]) : m))

const TRIGGER_ICON: Record<string, ReactNode> = {
  order_placed: <ChefHat size={18} />, order_ready: <BellRing size={18} />, order_served: <UtensilsCrossed size={18} />, bill_paid: <Receipt size={18} />,
  order_cancelled: <Ban size={18} />, stamp_earned: <Star size={18} />, reward_unlocked: <Gift size={18} />, inactive: <UserRoundX size={18} />
}
const ORDER_VARS = ['name', 'restaurant', 'items', 'where', 'table', 'bill', 'amount', 'order_no', 'review_link']
const VARS: Record<string, string[]> = {
  order_placed: ORDER_VARS, order_ready: ORDER_VARS, order_served: ORDER_VARS, bill_paid: ORDER_VARS, order_cancelled: ORDER_VARS,
  stamp_earned: ['name', 'restaurant', 'stamps', 'stamps_needed', 'stamps_left', 'reward', 'points', 'review_link'],
  reward_unlocked: ['name', 'restaurant', 'reward', 'reward_code', 'stamps_needed', 'points', 'review_link'],
  inactive: ['name', 'restaurant', 'days']
}
const DELAYS = [{ v: 0, l: 'Right away' }, { v: 5, l: '5 min' }, { v: 30, l: '30 min' }, { v: 60, l: '1 hour' }, { v: 180, l: '3 hours' }, { v: 1440, l: 'Next day' }]
const delayLabel = (m: number) => (m === 0 ? 'right away' : m < 60 ? `after ${m} min` : m < 1440 ? `after ${Math.round(m / 60)} h` : `after ${Math.round(m / 1440)} day`)

const mediaOf = (f: LibFile): Media => ({ fileId: f.id, kind: f.kind === 'image' ? 'image' : f.kind === 'video' ? 'video' : f.kind === 'audio' ? 'audio' : 'document', name: f.name, mime: f.mime })
const MediaIcon = ({ kind, size = 15 }: { kind: Media['kind']; size?: number }) => (kind === 'image' ? <ImageIcon size={size} /> : kind === 'video' ? <Video size={size} /> : kind === 'audio' ? <Music size={size} /> : <FileText size={size} />)

/** WhatsApp-style bubble used for previews. */
function Bubble({ text, media, bill }: { text: string; media?: Media | null; bill?: boolean }) {
  return (
    <div className="max-w-full rounded-xl rounded-tl-sm bg-[#dcf8c6] p-2.5 text-[13px] text-ink-800 shadow-sm">
      {media && (
        <div className="mb-1.5 flex items-center gap-2 rounded-lg bg-white/70 px-2.5 py-2 text-xs font-semibold text-ink-700">
          <MediaIcon kind={media.kind} /> <span className="truncate">{media.name || media.kind}</span>
        </div>
      )}
      {bill && (
        <div className="mb-1.5 flex items-center gap-2 rounded-lg bg-white/70 px-2.5 py-2 text-xs font-semibold text-ink-700">
          <FileText size={15} className="text-rose-500" /> Bill-T1-26-27-000123.pdf
        </div>
      )}
      {text && <div className="break-words whitespace-pre-line">{text}</div>}
    </div>
  )
}

function MediaField({ media, onChange }: { media: Media | null; onChange: (m: Media | null) => void }) {
  const [pick, setPick] = useState(false)
  return (
    <>
      {media ? (
        <div className="flex items-center gap-2 rounded-xl bg-ink-50 px-3 py-2 text-sm ring-1 ring-ink-100">
          <span className="grid size-8 place-items-center rounded-lg bg-white text-brand-600 ring-1 ring-ink-100"><MediaIcon kind={media.kind} /></span>
          <span className="min-w-0 flex-1 truncate font-semibold">{media.name}</span>
          <button onClick={() => setPick(true)} className="text-xs font-semibold text-brand-600">Change</button>
          <button onClick={() => onChange(null)} aria-label="Remove attachment" className="grid size-7 place-items-center rounded-lg text-ink-400 hover:bg-white hover:text-ink-700"><X size={15} /></button>
        </div>
      ) : (
        <button onClick={() => setPick(true)} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-ink-200 text-sm font-semibold text-ink-500 transition hover:border-brand-300 hover:text-brand-600">
          <ImageIcon size={16} /> <Video size={16} /> <FileText size={16} /> Add photo, video or PDF
        </button>
      )}
      <MediaPicker open={pick} onClose={() => setPick(false)} accept={['image', 'video', 'pdf', 'audio']} title="Pick a file to send" onPick={(f) => onChange(mediaOf(f))} />
    </>
  )
}

function VarChips({ vars, onPick }: { vars: string[]; onPick: (v: string) => void }) {
  return (
    <div className="mt-1.5 flex flex-wrap gap-1">
      {vars.map((v) => (
        <button key={v} type="button" onClick={() => onPick(`{${v}}`)} className="rounded-md bg-ink-50 px-1.5 py-0.5 font-mono text-[11px] text-ink-600 ring-1 ring-ink-100 hover:bg-brand-50 hover:text-brand-700">{`{${v}}`}</button>
      ))}
    </div>
  )
}

function useInsert(value: string, set: (v: string) => void) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const insert = (t: string) => {
    const el = ref.current
    const at = el?.selectionStart ?? value.length
    const next = value.slice(0, at) + t + value.slice(el?.selectionEnd ?? at)
    set(next)
    requestAnimationFrame(() => el?.setSelectionRange(at + t.length, at + t.length))
  }
  return { ref, insert }
}

// ------------------------------------------------------------------ flows

const blankFlow = (): Flow => ({ id: '', builtin: null, name: '', trigger: 'bill_paid', delayMin: 0, message: 'Hi {name}, thank you for visiting {restaurant}! ', media: null, attachBill: false, conditions: {}, enabled: true, sent: 0 })

export function WaFlows() {
  const [data, setData] = useState<FlowsRes | null>(null)
  const [err, setErr] = useState('')
  const [edit, setEdit] = useState<Flow | null>(null)
  const [test, setTest] = useState<Flow | null>(null)
  const outlet = useOps((s) => s.outlet)
  const setOutlet = useOps((s) => s.setOutlet)
  const load = useCallback(async () => {
    try {
      setData(await call<FlowsRes>('GET', '/api/wa/flows'))
      setErr('')
    } catch (e) {
      setErr(errMsg(e))
    }
  }, [])
  useEffect(() => void load(), [load])

  const toggle = async (f: Flow, on: boolean) => {
    setData((d) => (d ? { ...d, flows: d.flows.map((x) => (x.id === f.id ? { ...x, enabled: on } : x)) } : d))
    try {
      await call('PUT', `/api/wa/flows/${f.id}`, { enabled: on })
    } catch (e) {
      toast('Could not save', errMsg(e), 'warn')
      void load()
    }
  }
  const remove = async (f: Flow) => {
    try {
      await call('DELETE', `/api/wa/flows/${f.id}`)
      toast(f.builtin ? 'Automation turned off' : 'Automation deleted')
      void load()
    } catch (e) {
      toast('Could not delete', errMsg(e), 'warn')
    }
  }

  if (err) return <div className="card"><Empty icon={<AlertTriangle size={26} />} title="Could not load automations" body={err} action={<Button onClick={load}><RefreshCw size={15} /> Try again</Button>} /></div>
  if (!data) return <div className="grid gap-3 md:grid-cols-2">{[0, 1, 2, 3].map((i) => <div key={i} className="card h-44 animate-pulse bg-ink-50/60" />)}</div>
  const sample = { ...data.sample, review_link: outlet.googleReviewUrl || data.sample.review_link }
  return (
    <>
      <div className="mb-3 flex flex-col gap-3 lg:flex-row lg:items-end">
        <div className="card flex-1 p-3">
          <Field label="Google review link (sent when an order is served)" hint="Google Business Profile › Ask for reviews › copy the link.">
            <div className="relative">
              <Link2 size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-400" />
              <input className={cn(inputCls, 'pl-9')} placeholder="https://g.page/r/…/review" value={outlet.googleReviewUrl ?? ''} onChange={(e) => setOutlet({ googleReviewUrl: e.target.value.trim() })} />
            </div>
          </Field>
        </div>
        <Button tone="primary" className="h-11" onClick={() => setEdit(blankFlow())}><Plus size={16} /> New automation</Button>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {data.flows.map((f, i) => (
          <motion.div key={f.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 10) * 0.03 }} className={cn('card flex flex-col p-4', !f.enabled && 'opacity-70')}>
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#e7f8ee] text-[#16a34a]">{TRIGGER_ICON[f.trigger] ?? <MessageCircle size={18} />}</span>
              <div className="min-w-0 flex-1">
                <div className="truncate font-bold">{f.name}</div>
                <div className="text-xs text-ink-400">
                  When: {data.triggers[f.trigger] ?? f.trigger}
                  {f.trigger === 'inactive' ? ` ${f.conditions.days ?? 30} days` : ''} · {delayLabel(f.delayMin)}
                  {f.conditions.minAmount ? ` · bills over ₹${f.conditions.minAmount}` : ''}
                </div>
              </div>
              <Toggle on={f.enabled} onChange={(v) => toggle(f, v)} label={f.name} />
            </div>
            <div className="mt-3 flex-1"><Bubble text={fill(f.message, sample)} media={f.media} bill={f.attachBill} /></div>
            <div className="mt-3 flex flex-wrap items-center gap-1 text-xs">
              <span className="mr-auto text-ink-400">{f.sent} sent</span>
              <Button size="sm" tone="ghost" onClick={() => setTest(f)}><FlaskConical size={13} /> Test</Button>
              <Button size="sm" tone="ghost" onClick={() => setEdit(f)}><Pencil size={13} /> Edit</Button>
              {!f.builtin && <Button size="sm" tone="ghost" aria-label={`Delete ${f.name}`} onClick={() => remove(f)}><Trash2 size={13} /></Button>}
            </div>
          </motion.div>
        ))}
      </div>
      <FlowEditor flow={edit} triggers={data.triggers} sample={sample} onClose={() => setEdit(null)} onSaved={() => (setEdit(null), void load())} />
      <TestSend flow={test} onClose={() => setTest(null)} />
    </>
  )
}

function FlowEditor({ flow, triggers, sample, onClose, onSaved }: { flow: Flow | null; triggers: Record<string, string>; sample: Record<string, string | number>; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<Flow | null>(flow)
  const [busy, setBusy] = useState(false)
  useEffect(() => setF(flow), [flow])
  const msg = useInsert(f?.message ?? '', (message) => setF((x) => (x ? { ...x, message } : x)))
  if (!f) return <Modal open={false} onClose={onClose} title="">{null}</Modal>
  const billish = f.trigger === 'bill_paid' || f.trigger === 'order_served'
  const save = async () => {
    setBusy(true)
    try {
      const body = { name: f.name.trim() || triggers[f.trigger], trigger: f.trigger, delayMin: f.delayMin, message: f.message, media: f.media, attachBill: billish && f.attachBill, conditions: f.conditions, enabled: f.enabled }
      if (f.id) await call('PUT', `/api/wa/flows/${f.id}`, body)
      else await call('POST', '/api/wa/flows', body)
      toast('Automation saved', f.enabled ? 'It runs on every order from now on.' : undefined)
      onSaved()
    } catch (e) {
      toast('Could not save', errMsg(e), 'warn')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal open={!!flow} onClose={onClose} wide title={f.id ? `Edit: ${f.name}` : 'New automation'} footer={<Button tone="primary" className="w-full" disabled={busy || (!f.message.trim() && !f.media && !f.attachBill)} onClick={save}>{busy ? 'Saving…' : 'Save automation'}</Button>}>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_260px]">
        <div className="space-y-3">
          <Field label="Name"><input className={inputCls} value={f.name} placeholder="e.g. Thank-you with menu PDF" onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="When">
            <select className={inputCls} value={f.trigger} disabled={!!f.builtin} onChange={(e) => setF({ ...f, trigger: e.target.value })}>
              {Object.entries(triggers).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          {f.trigger === 'inactive' ? (
            <Field label="Days since the last visit"><input className={inputCls} inputMode="numeric" value={f.conditions.days ?? 30} onChange={(e) => setF({ ...f, conditions: { ...f.conditions, days: Math.max(7, Number(e.target.value.replace(/\D/g, '')) || 30) } })} /></Field>
          ) : (
            <Field label="Send">
              <select className={inputCls} value={f.delayMin} onChange={(e) => setF({ ...f, delayMin: Number(e.target.value) })}>
                {(DELAYS.some((d) => d.v === f.delayMin) ? DELAYS : [...DELAYS, { v: f.delayMin, l: delayLabel(f.delayMin) }]).map((d) => <option key={d.v} value={d.v}>{d.l}</option>)}
              </select>
            </Field>
          )}
          <Field label="Message">
            <textarea ref={msg.ref} rows={5} className={cn(inputCls, 'h-auto py-2')} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} />
            <VarChips vars={VARS[f.trigger] ?? ORDER_VARS} onPick={msg.insert} />
          </Field>
          <Field label="Attachment"><MediaField media={f.media} onChange={(media) => setF({ ...f, media })} /></Field>
          {billish && (
            <label className="flex items-center justify-between gap-3 rounded-xl bg-ink-50 px-3 py-2.5 text-sm ring-1 ring-ink-100">
              <span><b>Attach the bill as a PDF</b><span className="block text-xs text-ink-500">Sent once the bill is paid.</span></span>
              <Toggle on={f.attachBill} onChange={(attachBill) => setF({ ...f, attachBill })} label="Attach bill PDF" />
            </label>
          )}
          {f.trigger !== 'inactive' && f.trigger.startsWith('order') || f.trigger === 'bill_paid' ? (
            <Field label="Only for bills over ₹ (optional)"><input className={inputCls} inputMode="numeric" placeholder="Any amount" value={f.conditions.minAmount ?? ''} onChange={(e) => setF({ ...f, conditions: { ...f.conditions, minAmount: Number(e.target.value.replace(/\D/g, '')) || undefined } })} /></Field>
          ) : null}
        </div>
        <div>
          <div className="mb-1.5 text-xs font-semibold text-ink-500">Preview</div>
          <div className="rounded-2xl bg-[#efeae2] p-3"><Bubble text={fill(f.message, sample)} media={f.media} bill={billish && f.attachBill} /></div>
          <p className="mt-2 text-xs text-ink-400">Goes to the guest's mobile number on the order. Each order gets it once, even if several counters update it.</p>
        </div>
      </div>
    </Modal>
  )
}

function TestSend({ flow, onClose }: { flow: Flow | null; onClose: () => void }) {
  const mobile = useAccount((s) => s.account?.owner.mobile ?? '')
  const [to, setTo] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => setTo(mobile.replace(/\D/g, '').slice(-10)), [flow, mobile])
  const send = async () => {
    if (!flow) return
    setBusy(true)
    try {
      await call('POST', `/api/wa/flows/${flow.id}/test`, { to })
      toast('Test message queued', `Check WhatsApp on +91 ${to} in a few seconds.`)
      onClose()
    } catch (e) {
      toast('Could not send', errMsg(e), 'warn')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal open={!!flow} onClose={onClose} title="Send a test">
      <p className="mb-3 text-sm text-ink-500">Sends <b>{flow?.name}</b> with sample details (guest Aarav, Table T4).</p>
      <Field label="Mobile number"><input className={inputCls} inputMode="numeric" maxLength={10} value={to} onChange={(e) => setTo(e.target.value.replace(/\D/g, '').slice(0, 10))} /></Field>
      <Button tone="primary" className="mt-3 w-full" disabled={busy || to.length !== 10} onClick={send}><Send size={15} /> Send test</Button>
    </Modal>
  )
}

// ------------------------------------------------------------------ campaigns

type Campaign = { id: string; name: string; message: string; media: Media | null; audience: { segment: string }; status: string; scheduledAt: string; total: number; queued: number; delivered: number; failed: number; createdAt: string }
const SEGMENTS = [
  { value: 'all', label: 'All guests' }, { value: 'new', label: 'New' }, { value: 'regular', label: 'Regular' }, { value: 'loyal', label: 'Loyal' }, { value: 'inactive', label: 'Not seen 30 days' }, { value: 'custom', label: 'Paste numbers' }
]

export function WaCampaigns() {
  const [list, setList] = useState<Campaign[] | null>(null)
  const [name, setName] = useState('Weekend special')
  const [seg, setSeg] = useState('all')
  const [phones, setPhones] = useState('')
  const [message, setMessage] = useState('Hi {name}! This weekend only: 20% off on all main course at {restaurant}. Show this message at the counter. 🎉')
  const [media, setMedia] = useState<Media | null>(null)
  const [later, setLater] = useState(false)
  const [when, setWhen] = useState(() => new Date(Date.now() + 3600_000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16))
  const [count, setCount] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const msg = useInsert(message, setMessage)
  const audience = useMemo(() => ({ segment: seg, ...(seg === 'custom' ? { phones: phones.split(/[\s,;]+/).filter(Boolean) } : {}) }), [seg, phones])

  const load = useCallback(async () => {
    try {
      setList((await call<{ campaigns: Campaign[] }>('GET', '/api/wa/campaigns')).campaigns)
    } catch {
      setList([])
    }
  }, [])
  useEffect(() => {
    void load()
    const t = setInterval(load, 15_000)
    return () => clearInterval(t)
  }, [load])
  useEffect(() => {
    setCount(null)
    const t = setTimeout(() => void call<{ count: number }>('POST', '/api/wa/audience', audience).then((r) => setCount(r.count)).catch(() => setCount(null)), 350)
    return () => clearTimeout(t)
  }, [audience])

  const send = async () => {
    setBusy(true)
    try {
      await call('POST', '/api/wa/campaigns', { name, message, media, audience, sendAt: later ? new Date(when).getTime() : undefined })
      toast(later ? 'Campaign scheduled' : 'Campaign is sending', `${count ?? ''} guests · messages go out a few seconds apart`)
      void load()
    } catch (e) {
      toast('Could not start the campaign', errMsg(e), 'warn')
    } finally {
      setBusy(false)
    }
  }
  const cancel = async (c: Campaign) => {
    await call('POST', `/api/wa/campaigns/${c.id}/cancel`).catch(() => {})
    void load()
  }
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[420px_1fr]">
      <div className="card h-fit space-y-3 p-4">
        <SectionTitle icon={<Megaphone size={18} />}>New campaign</SectionTitle>
        <Field label="Name"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Send to"><Segmented id="camp-seg" size="sm" value={seg} onChange={setSeg} options={SEGMENTS} /></Field>
        {seg === 'custom' && <textarea rows={3} className={cn(inputCls, 'h-auto py-2 font-mono text-xs')} placeholder="One mobile number per line" value={phones} onChange={(e) => setPhones(e.target.value)} />}
        <Field label="Message">
          <textarea ref={msg.ref} rows={4} className={cn(inputCls, 'h-auto py-2')} value={message} onChange={(e) => setMessage(e.target.value)} />
          <VarChips vars={['name', 'restaurant']} onPick={msg.insert} />
        </Field>
        <Field label="Photo, video or PDF (optional)"><MediaField media={media} onChange={setMedia} /></Field>
        <div className="flex items-center justify-between gap-3">
          <Segmented id="camp-when" size="sm" value={later ? 'later' : 'now'} onChange={(v) => setLater(v === 'later')} options={[{ value: 'now', label: 'Send now' }, { value: 'later', label: 'Schedule' }]} />
          {later && <input type="datetime-local" className={cn(smallCls, 'text-xs')} value={when} onChange={(e) => setWhen(e.target.value)} />}
        </div>
        <div className="rounded-xl bg-ink-50 p-3 text-xs text-ink-600">
          <b>{count ?? '…'}</b> guests with a mobile number. Guests who replied STOP are left out, and "Reply STOP to stop offers" is added to the end.
        </div>
        <Button tone="primary" className="w-full" disabled={busy || !count || (!message.trim() && !media)} onClick={send}><Send size={16} /> {later ? 'Schedule campaign' : `Send to ${count ?? 0} guests`}</Button>
      </div>
      <div className="space-y-2">
        {list && list.length === 0 && <div className="card"><Empty icon={<Megaphone size={26} />} title="No campaigns yet" body="Win back guests who have not visited, or share a new menu as a PDF." /></div>}
        {list?.map((c) => (
          <motion.div key={c.id} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="card p-4">
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1 truncate font-bold">{c.name}</div>
              <Badge tone={c.status === 'sent' ? 'green' : c.status === 'scheduled' ? 'amber' : 'gray'}>{c.status === 'scheduled' ? `Scheduled ${new Date(c.scheduledAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : c.status}</Badge>
            </div>
            <div className="text-xs text-ink-400">{SEGMENTS.find((s) => s.value === c.audience?.segment)?.label ?? 'Guests'} · {ago(new Date(c.createdAt).getTime())}</div>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-start">
              <div className="min-w-0 flex-1"><Bubble text={c.message} media={c.media} /></div>
              <div className="grid shrink-0 grid-cols-3 gap-2 text-center text-xs sm:w-56">
                <div className="rounded-lg bg-ink-50 p-2"><div className="text-base font-extrabold">{c.queued}</div>queued</div>
                <div className="rounded-lg bg-brand-50 p-2 text-brand-700"><div className="text-base font-extrabold">{c.delivered}</div>sent</div>
                <div className={cn('rounded-lg p-2', c.failed ? 'bg-rose-50 text-rose-600' : 'bg-ink-50')}><div className="text-base font-extrabold">{c.failed}</div>failed</div>
              </div>
            </div>
            {c.status === 'scheduled' && <div className="mt-2 text-right"><Button size="sm" tone="ghost" onClick={() => cancel(c)}>Cancel</Button></div>}
          </motion.div>
        ))}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ outbox

type Msg = { id: number; to_phone: string; body: string; kind: string; status: string; error: string | null; created_at: string; sent_at: string | null }
const KIND: Record<string, string> = { automation: 'Automation', campaign: 'Campaign', report: 'Report', test: 'Test', marketing: 'Offer', otp: 'Code' }

export function WaOutbox() {
  const [list, setList] = useState<Msg[] | null>(null)
  const load = useCallback(async () => {
    try {
      setList((await call<{ messages: Msg[] }>('GET', '/api/wa/messages?limit=100')).messages)
    } catch {
      setList([])
    }
  }, [])
  useEffect(() => {
    void load()
    const t = setInterval(load, 8000)
    return () => clearInterval(t)
  }, [load])
  if (!list) return <div className="card h-60 animate-pulse bg-ink-50/60" />
  return (
    <div className="card overflow-hidden">
      {list.length === 0 && <Empty icon={<MessageCircle size={26} />} title="No messages yet" body="Order updates, bills, campaigns and reports appear here as they go out." />}
      {list.map((m) => (
        <div key={m.id} className="flex items-start gap-3 border-t border-ink-50 px-4 py-3 text-[13px] first:border-0">
          <span className={cn('mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg', m.status === 'sent' ? 'bg-[#e7f8ee] text-[#16a34a]' : m.status === 'failed' ? 'bg-rose-50 text-rose-600' : 'bg-saffron-50 text-saffron-600')}>
            {m.status === 'sent' ? <CheckCheck size={15} /> : m.status === 'failed' ? <AlertTriangle size={15} /> : <Clock size={15} />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">+91 {m.to_phone}</span><Badge tone="gray">{KIND[m.kind] ?? m.kind}</Badge></div>
            <div className="mt-0.5 line-clamp-3 whitespace-pre-line text-ink-600">{m.body || 'Attachment'}</div>
            {m.status === 'failed' && m.error && <div className="mt-0.5 text-xs text-rose-600">{m.error}</div>}
          </div>
          <div className="shrink-0 text-right text-[11px] text-ink-400">
            <Badge tone={m.status === 'sent' ? 'green' : m.status === 'failed' ? 'red' : 'amber'}>{m.status === 'queued' || m.status === 'sending' ? 'sending' : m.status}</Badge>
            <div className="mt-1">{ago(new Date(m.sent_at ?? m.created_at).getTime())}</div>
          </div>
        </div>
      ))}
    </div>
  )
}

// ------------------------------------------------------------------ reports

type Schedule = { id: string; report: string; every: 'day' | 'week' | 'month'; at: string; weekday?: number; monthday?: number; enabled: boolean }
type ReportsRes = { phone: string; extraPhones: string[]; schedules: Schedule[]; botEnabled: boolean; lastSent: Record<string, string>; reports: Record<string, string>; ownerMobile: string }
const smallCls = 'h-9 rounded-xl bg-white px-2.5 text-sm ring-1 ring-ink-200 outline-none transition focus:ring-2 focus:ring-brand-400'
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export function WaReports() {
  const [d, setD] = useState<ReportsRes | null>(null)
  const [busy, setBusy] = useState('')
  const [dirty, setDirty] = useState(false)
  const isOwner = useAccount((s) => s.account?.owner.role === 'owner')
  const waPhone = useAccount((s) => s.account?.wa?.phone ?? '')
  useEffect(() => {
    void call<ReportsRes>('GET', '/api/wa/reports').then((r) => setD({ ...r, phone: r.phone || r.ownerMobile.replace(/\D/g, '').slice(-10) })).catch((e) => toast('Could not load reports', errMsg(e), 'warn'))
  }, [])
  if (!d) return <div className="card h-60 animate-pulse bg-ink-50/60" />
  const set = (p: Partial<ReportsRes>) => (setD({ ...d, ...p }), setDirty(true))
  const setSc = (i: number, p: Partial<Schedule>) => set({ schedules: d.schedules.map((s, j) => (j === i ? { ...s, ...p } : s)) })
  const same = !!waPhone && d.phone && waPhone.endsWith(d.phone)

  const save = async () => {
    setBusy('save')
    try {
      await call('PUT', '/api/wa/reports', { phone: d.phone, extraPhones: d.extraPhones.filter(Boolean), schedules: d.schedules, botEnabled: d.botEnabled })
      setDirty(false)
      toast('Report settings saved')
    } catch (e) {
      toast('Could not save', errMsg(e), 'warn')
    } finally {
      setBusy('')
    }
  }
  const sendNow = async (report: string) => {
    setBusy(report)
    try {
      if (dirty) await save()
      await call('POST', '/api/wa/reports/send', { report })
      toast('Report on its way', `${d.reports[report]} as a PDF to +91 ${d.phone}`)
    } catch (e) {
      toast('Could not send', errMsg(e), 'warn')
    } finally {
      setBusy('')
    }
  }
  const view = async (report: string) => {
    setBusy(`v-${report}`)
    try {
      const r = await fetch(`${apiBase()}/api/wa/reports/pdf?report=${report}`, { headers: { Authorization: `Bearer ${token()}` } })
      if (!r.ok) throw new Error()
      downloadBlob(await r.blob(), `${d.reports[report].replace(/[^\w]+/g, '-')}.pdf`)
    } catch {
      toast('Could not make the PDF', 'Check the internet connection and try again.', 'warn')
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <div className="space-y-4">
        <div className="card space-y-3 p-4">
          <SectionTitle icon={<Smartphone size={18} />}>Where reports go</SectionTitle>
          <Field label="Report number (WhatsApp)" hint="Reports and the hi menu work only for these numbers.">
            <input className={inputCls} inputMode="numeric" maxLength={10} disabled={!isOwner} value={d.phone} onChange={(e) => set({ phone: e.target.value.replace(/\D/g, '').slice(0, 10) })} />
          </Field>
          {same && <div className="rounded-xl bg-saffron-50 p-2.5 text-xs text-saffron-600 ring-1 ring-saffron-100">This is the number linked for sending. WhatsApp cannot message itself, so use a different number (for example the owner's personal number).</div>}
          <Field label="Also send to (optional)">
            <div className="grid grid-cols-2 gap-2">
              {[0, 1].map((i) => (
                <input key={i} className={inputCls} inputMode="numeric" maxLength={10} placeholder="Partner or manager" disabled={!isOwner} value={d.extraPhones[i] ?? ''} onChange={(e) => {
                  const x = [...d.extraPhones]
                  x[i] = e.target.value.replace(/\D/g, '').slice(0, 10)
                  set({ extraPhones: x })
                }} />
              ))}
            </div>
          </Field>
        </div>

        <div className="card space-y-2 p-4">
          <SectionTitle icon={<CalendarClock size={18} />} right={<Button size="sm" tone="ghost" disabled={!isOwner || d.schedules.length >= 10} onClick={() => set({ schedules: [...d.schedules, { id: `s${Date.now().toString(36)}`, report: 'today', every: 'day', at: '22:00', enabled: true }] })}><Plus size={14} /> Add</Button>}>Automatic reports</SectionTitle>
          {d.schedules.map((s, i) => (
            <div key={s.id} className={cn('flex flex-wrap items-center gap-2 rounded-xl bg-ink-50/70 p-2.5 ring-1 ring-ink-100', !s.enabled && 'opacity-60')}>
              <Toggle on={s.enabled} onChange={(enabled) => setSc(i, { enabled })} label="On" />
              <select className={smallCls} value={s.report} onChange={(e) => setSc(i, { report: e.target.value })}>
                {Object.entries(d.reports).filter(([k]) => k !== 'recent').map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <select className={smallCls} value={s.every} onChange={(e) => setSc(i, { every: e.target.value as Schedule['every'], weekday: 1, monthday: 1 })}>
                <option value="day">every day</option><option value="week">every week</option><option value="month">every month</option>
              </select>
              {s.every === 'week' && <select className={smallCls} value={s.weekday ?? 1} onChange={(e) => setSc(i, { weekday: Number(e.target.value) })}>{WEEKDAYS.map((w, k) => <option key={w} value={k}>on {w}</option>)}</select>}
              {s.every === 'month' && <select className={smallCls} value={s.monthday ?? 1} onChange={(e) => setSc(i, { monthday: Number(e.target.value) })}>{Array.from({ length: 28 }, (_, k) => <option key={k} value={k + 1}>on day {k + 1}</option>)}</select>}
              <input type="time" className={smallCls} value={s.at} onChange={(e) => setSc(i, { at: e.target.value })} />
              <button aria-label="Remove schedule" className="ml-auto grid size-8 place-items-center rounded-lg text-ink-400 hover:bg-white hover:text-ink-700" onClick={() => set({ schedules: d.schedules.filter((_, j) => j !== i) })}><Trash2 size={15} /></button>
            </div>
          ))}
          {!d.schedules.length && <p className="text-sm text-ink-400">No automatic reports. Add one to get sales on WhatsApp every day, week or month.</p>}
        </div>
        {isOwner && <Button tone="primary" className="w-full" disabled={!dirty || busy === 'save' || d.phone.length !== 10} onClick={save}>{busy === 'save' ? 'Saving…' : dirty ? 'Save report settings' : 'Saved'}</Button>}
      </div>

      <div className="space-y-4">
        <div className="card p-4">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#e7f8ee] text-[#16a34a]"><MessageCircle size={19} /></span>
            <div className="min-w-0 flex-1">
              <div className="font-bold">Say "hi" for reports</div>
              <div className="text-xs text-ink-500">From the report number, send <b>hi</b> to {waPhone ? <b>+{waPhone}</b> : "the restaurant's WhatsApp"}. A menu comes back; reply with a number and the report arrives as a PDF.</div>
            </div>
            <Toggle on={d.botEnabled} onChange={(botEnabled) => set({ botEnabled })} label="Hi menu" />
          </div>
          <div className="mt-3 rounded-2xl bg-[#efeae2] p-3">
            <div className="ml-auto mb-2 w-fit rounded-xl rounded-tr-sm bg-white px-3 py-1.5 text-[13px] shadow-sm">hi</div>
            <Bubble text={`👋 Hi! Reply with a number:\n${Object.entries(d.reports).map(([, v], i) => `${i + 1}. ${v}`).join('\n')}`} />
          </div>
        </div>
        <div className="card overflow-hidden">
          <div className="px-4 pt-4"><SectionTitle icon={<BarChart3 size={18} />}>Send a report now</SectionTitle></div>
          {Object.entries(d.reports).map(([k, v]) => (
            <div key={k} className="flex items-center gap-2 border-t border-ink-50 px-4 py-2.5 text-sm">
              <span className="min-w-0 flex-1 font-semibold">{v}</span>
              <Button size="sm" tone="ghost" disabled={busy === `v-${k}`} onClick={() => view(k)}><Download size={13} /> PDF</Button>
              <Button size="sm" tone="soft" disabled={!!busy || d.phone.length !== 10} onClick={() => sendNow(k)}><Send size={13} /> {busy === k ? 'Sending…' : 'WhatsApp'}</Button>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
