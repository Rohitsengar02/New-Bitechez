import { useEffect, useRef, useState, type ReactNode } from 'react'
import { motion } from 'motion/react'
import { MapPin, RefreshCw, Plus, X, AlertTriangle, Store, User, Receipt, Target, MessageCircle, Loader2 } from 'lucide-react'
import { api, errMsg, ApiError, BILLING, TYPES, STATUS, INTEREST, type Visit, type Status, type Interest } from '../lib/api'
import { useApp, uid } from '../lib/store'
import { useGeo, freshFix, startTracking, type Fix } from '../lib/geo'
import { TopBar, Field, Input, Chips, Toggle, Button, inputCls, cn } from '../components/ui'
import MapView from '../components/Map'

type Form = {
  restoName: string; businessType: string | null; city: string; address: string; outlets: string
  ownerName: string; ownerMobile: string; contactName: string; contactMobile: string; contactRole: string; extraNumbers: string[]; email: string
  billingSoftware: string | null; billingOther: string; hasSubscription: boolean | null; subscriptionPlan: string; subscriptionCost: string; subscriptionRenewal: string
  interest: Interest | null; status: Status; followUpAt: string; notes: string
}

const fromVisit = (v?: Visit): Form => ({
  restoName: v?.restoName ?? '', businessType: v?.businessType ?? null, city: v?.city ?? '', address: v?.address ?? '', outlets: v?.outlets ? String(v.outlets) : '',
  ownerName: v?.ownerName ?? '', ownerMobile: v?.ownerMobile ?? '', contactName: v?.contactName ?? '', contactMobile: v?.contactMobile ?? '', contactRole: v?.contactRole ?? '',
  extraNumbers: v?.extraNumbers ?? [], email: v?.email ?? '',
  billingSoftware: v?.billingSoftware && !BILLING.includes(v.billingSoftware) ? 'Other' : v?.billingSoftware ?? null,
  billingOther: v?.billingSoftware && !BILLING.includes(v.billingSoftware) ? v.billingSoftware : '',
  hasSubscription: v?.hasSubscription ?? null, subscriptionPlan: v?.subscriptionPlan ?? '', subscriptionCost: v?.subscriptionCost ? String(v.subscriptionCost) : '', subscriptionRenewal: v?.subscriptionRenewal ?? '',
  interest: v?.interest ?? null, status: v?.status ?? 'new', followUpAt: v?.followUpAt ?? '', notes: v?.notes ?? ''
})

const DRAFT = 'bitechez-field-draft'

function Section({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="card mx-4 mt-3 p-4">
      <div className="mb-3 flex items-center gap-2 text-[15px] font-extrabold"><span className="grid size-8 place-items-center rounded-lg bg-brand-50 text-brand-600">{icon}</span>{title}</div>
      <div className="space-y-3.5">{children}</div>
    </motion.section>
  )
}

export default function VisitForm({ visit }: { visit?: Visit }) {
  const { back, say, refresh, queue, session } = useApp()
  const editing = !!visit
  const [f, setF] = useState<Form>(() => {
    if (!editing) {
      try {
        const d = JSON.parse(localStorage.getItem(DRAFT) ?? 'null') as Form | null
        if (d?.restoName !== undefined) return d
      } catch { /* none */ }
    }
    return fromVisit(visit)
  })
  const [sendWa, setSendWa] = useState(true)
  const [extra, setExtra] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [dupes, setDupes] = useState<{ id: string; restoName: string; agentName: string; visitedAt: string }[]>([])
  const geo = useGeo()
  const [loc, setLoc] = useState<Fix | null>(editing ? null : geo.fix)
  const [locating, setLocating] = useState(false)
  const clientId = useRef(uid())
  const up = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }))

  // Keep an unsaved new visit if the app is closed half-way.
  useEffect(() => {
    if (!editing) localStorage.setItem(DRAFT, JSON.stringify(f))
  }, [f, editing])

  const locate = async () => {
    setLocating(true)
    await startTracking()
    const x = await freshFix()
    if (x) setLoc(x)
    setLocating(false)
  }
  useEffect(() => {
    if (!editing) void locate()
  }, [])
  // Take a better fix while the form is open (GPS gets sharper over the first seconds).
  useEffect(() => {
    if (!editing && geo.fix && (!loc || geo.fix.accuracy < loc.accuracy || Date.now() - loc.at > 120_000)) setLoc(geo.fix)
  }, [geo.fix])

  const checkDupes = async (n: string) => {
    if (editing || n.replace(/\D/g, '').length < 10) return setDupes([])
    const r = await api<{ matches: typeof dupes }>('GET', `/lookup?mobile=${encodeURIComponent(n)}`).catch(() => ({ matches: [] }))
    setDupes(r.matches)
  }

  const save = async () => {
    setErr('')
    if (f.restoName.trim().length < 2) return setErr('Enter the restaurant name')
    if (!f.ownerMobile.trim() && !f.contactMobile.trim()) return setErr('Enter the owner mobile (or a contact mobile)')
    const body: Record<string, unknown> = {
      restoName: f.restoName, businessType: f.businessType, city: f.city, address: f.address, outlets: f.outlets ? Number(f.outlets) : null,
      ownerName: f.ownerName, ownerMobile: f.ownerMobile, contactName: f.contactName, contactMobile: f.contactMobile, contactRole: f.contactRole,
      extraNumbers: f.extraNumbers, email: f.email,
      billingSoftware: f.billingSoftware === 'Other' ? f.billingOther || 'Other' : f.billingSoftware,
      hasSubscription: f.hasSubscription, subscriptionPlan: f.hasSubscription ? f.subscriptionPlan : null, subscriptionCost: f.hasSubscription && f.subscriptionCost ? Number(f.subscriptionCost.replace(/\D/g, '')) : null,
      subscriptionRenewal: f.hasSubscription ? f.subscriptionRenewal : null, interest: f.interest, status: f.status, followUpAt: f.followUpAt || null, notes: f.notes
    }
    setBusy(true)
    try {
      if (editing) {
        await api('PATCH', `/visits/${visit!.id}`, body)
        say('Visit updated')
      } else {
        Object.assign(body, { clientId: clientId.current, sendWhatsApp: sendWa, visitedAt: Date.now(), location: loc ? { lat: loc.lat, lng: loc.lng, accuracy: loc.accuracy, at: loc.at } : null })
        try {
          const r = await api<{ whatsapp: { queued: boolean; error?: string }[] }>('POST', '/visits', body)
          const waErr = r.whatsapp.find((w) => w.error)?.error
          say(waErr ? `Saved. WhatsApp not sent: ${waErr}` : r.whatsapp.length ? `Saved ✓ WhatsApp intro is on its way` : 'Visit saved ✓', waErr ? 'err' : 'ok')
        } catch (e) {
          if (!(e instanceof ApiError) || e.status !== 0) throw e
          queue({ clientId: clientId.current, body, savedAt: Date.now() })
          say('No internet: saved on the phone, it uploads when you are online')
        }
        localStorage.removeItem(DRAFT)
      }
      refresh()
      back()
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="pb-32">
      <TopBar title={editing ? 'Edit visit' : 'New visit'} right={!editing && (f.restoName || f.ownerMobile) ? <button onClick={() => (localStorage.removeItem(DRAFT), setF(fromVisit()))} className="px-3 text-sm font-bold text-ink-400">Clear</button> : undefined} />

      {!editing && (
        <section className="card mx-4 mt-3 overflow-hidden">
          <div className="relative h-40 bg-ink-100">
            {loc ? <MapView me={loc} fitKey={`${loc.lat.toFixed(4)},${loc.lng.toFixed(4)}`} /> : (
              <div className="grid h-full place-items-center text-sm text-ink-400">{locating ? <span className="flex items-center gap-2"><Loader2 size={16} className="animate-spin" /> Getting your location…</span> : geo.error || 'No location yet'}</div>
            )}
          </div>
          <div className="flex items-center gap-3 p-3.5">
            <MapPin size={18} className={loc ? 'text-brand-500' : 'text-ink-300'} />
            <div className="min-w-0 flex-1 text-xs">
              {loc ? <><b className="text-sm">Location captured</b><div className="text-ink-500">±{loc.accuracy} m · {loc.lat.toFixed(5)}, {loc.lng.toFixed(5)}</div></> : <b className="text-sm text-saffron-700">Location needed: stand inside the restaurant and tap Refresh</b>}
            </div>
            <Button size="sm" busy={locating} onClick={locate}><RefreshCw size={14} /> Refresh</Button>
          </div>
        </section>
      )}

      <Section icon={<Store size={17} />} title="Restaurant">
        <Field label="Restaurant name" required><Input value={f.restoName} onChange={(e) => up('restoName', e.target.value)} placeholder="Spice Garden" autoCapitalize="words" /></Field>
        <Field label="Type"><Chips options={TYPES} value={f.businessType} onChange={(v) => up('businessType', v)} /></Field>
        <div className="grid grid-cols-[1fr_96px] gap-3">
          <Field label="City / area"><Input value={f.city} onChange={(e) => up('city', e.target.value)} placeholder="Delhi" autoCapitalize="words" /></Field>
          <Field label="Outlets"><Input value={f.outlets} onChange={(e) => up('outlets', e.target.value.replace(/\D/g, '').slice(0, 3))} inputMode="numeric" placeholder="1" /></Field>
        </div>
        <Field label="Address / landmark"><Input value={f.address} onChange={(e) => up('address', e.target.value)} placeholder="Shop 12, MG Road" /></Field>
      </Section>

      <Section icon={<User size={17} />} title="Owner & contacts">
        <Field label="Owner name"><Input value={f.ownerName} onChange={(e) => up('ownerName', e.target.value)} autoCapitalize="words" placeholder="Mr Sharma" /></Field>
        <Field label="Owner mobile" required>
          <Input value={f.ownerMobile} onChange={(e) => up('ownerMobile', e.target.value)} onBlur={(e) => void checkDupes(e.target.value)} inputMode="tel" placeholder="98765 43210" />
        </Field>
        {dupes.length > 0 && (
          <div className="flex gap-2 rounded-xl bg-saffron-50 p-3 text-xs text-saffron-800 ring-1 ring-saffron-100">
            <AlertTriangle size={16} className="shrink-0" />
            <div>Already visited: {dupes.map((d) => `${d.restoName} by ${d.agentName} (${new Date(d.visitedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })})`).join(', ')}. You can still save this visit.</div>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Contact person"><Input value={f.contactName} onChange={(e) => up('contactName', e.target.value)} autoCapitalize="words" placeholder="Name" /></Field>
          <Field label="Role"><Input value={f.contactRole} onChange={(e) => up('contactRole', e.target.value)} placeholder="Manager" /></Field>
        </div>
        <Field label="Contact mobile"><Input value={f.contactMobile} onChange={(e) => up('contactMobile', e.target.value)} inputMode="tel" placeholder="98765 43210" /></Field>
        <Field label="More numbers" hint="Partner, accountant, other outlet">
          <div className="flex gap-2">
            <Input value={extra} onChange={(e) => setExtra(e.target.value)} inputMode="tel" placeholder="Add a number" />
            <Button type="button" onClick={() => { if (extra.replace(/\D/g, '').length >= 10) { up('extraNumbers', [...f.extraNumbers, extra.trim()]); setExtra('') } }}><Plus size={16} /></Button>
          </div>
          {f.extraNumbers.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {f.extraNumbers.map((n, i) => (
                <span key={n + i} className="flex items-center gap-1 rounded-full bg-ink-100 py-1 pr-1 pl-3 text-xs font-bold">{n}<button type="button" onClick={() => up('extraNumbers', f.extraNumbers.filter((_, j) => j !== i))} className="grid size-6 place-items-center rounded-full hover:bg-ink-200" aria-label="Remove"><X size={12} /></button></span>
              ))}
            </div>
          )}
        </Field>
        <Field label="Email"><Input value={f.email} onChange={(e) => up('email', e.target.value)} type="email" autoCapitalize="none" placeholder="owner@example.com" /></Field>
      </Section>

      <Section icon={<Receipt size={17} />} title="Billing software today">
        <Chips options={BILLING} value={f.billingSoftware} onChange={(v) => up('billingSoftware', v)} />
        {f.billingSoftware === 'Other' && <Input value={f.billingOther} onChange={(e) => up('billingOther', e.target.value)} placeholder="Software name" />}
        <Field label="Paid subscription before?">
          <Chips options={['Yes', 'No'] as const} value={f.hasSubscription == null ? null : f.hasSubscription ? 'Yes' : 'No'} onChange={(v) => up('hasSubscription', v == null ? null : v === 'Yes')} />
        </Field>
        {f.hasSubscription && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Plan"><Input value={f.subscriptionPlan} onChange={(e) => up('subscriptionPlan', e.target.value)} placeholder="Annual" /></Field>
              <Field label="Cost per year (₹)"><Input value={f.subscriptionCost} onChange={(e) => up('subscriptionCost', e.target.value.replace(/\D/g, '').slice(0, 8))} inputMode="numeric" placeholder="12000" /></Field>
            </div>
            <Field label="Renews / expires"><Input value={f.subscriptionRenewal} onChange={(e) => up('subscriptionRenewal', e.target.value)} placeholder="March 2027" /></Field>
          </>
        )}
      </Section>

      <Section icon={<Target size={17} />} title="Lead">
        <Field label="Interest">
          <Chips options={['hot', 'warm', 'cold'] as const} value={f.interest} onChange={(v) => up('interest', v)} labels={{ hot: '🔥 Hot', warm: 'Warm', cold: 'Cold' }} render={(v, on) => (on ? cn(INTEREST[v].cls, 'ring-2') : 'bg-white text-ink-600 ring-ink-200')} />
        </Field>
        <Field label="Status">
          <Chips options={Object.keys(STATUS) as Status[]} value={f.status} onChange={(v) => up('status', v ?? 'new')} labels={Object.fromEntries(Object.entries(STATUS).map(([k, s]) => [k, s.label]))} />
        </Field>
        <Field label="Follow-up date"><input type="date" value={f.followUpAt} onChange={(e) => up('followUpAt', e.target.value)} className={inputCls} /></Field>
        <Field label="Notes"><textarea value={f.notes} onChange={(e) => up('notes', e.target.value)} rows={4} placeholder="What did they say? Pain points, budget, best time to call…" className={cn(inputCls, 'h-auto py-3')} /></Field>
      </Section>

      {!editing && (
        <section className="card mx-4 mt-3 p-4">
          <Toggle on={sendWa} onChange={setSendWa} label="Send WhatsApp intro to the owner" sub={`From the BiteChez number, signed by ${session!.agent.name}`} />
          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-ink-400"><MessageCircle size={12} /> The message text is set by your admin.</div>
        </section>
      )}

      {err && <div className="mx-4 mt-3 rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 ring-1 ring-rose-100">{err}</div>}

      <div className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-ink-100 bg-white/95 px-4 pt-3 backdrop-blur">
        <Button tone="primary" size="lg" busy={busy} onClick={save} className="mb-3 w-full">{editing ? 'Save changes' : loc ? 'Save visit with location' : 'Save visit'}</Button>
      </div>
    </div>
  )
}
