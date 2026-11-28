import { useCallback, useEffect, useMemo, useState } from 'react'
import { Show } from '@/lib/access'
import { AnimatePresence, motion } from 'motion/react'
import {
  Users, UserPlus, Repeat, Crown, IndianRupee, Search, Phone, Gift, MessageCircle, Cake, Star, X, Heart, CalendarClock, Stamp, Coins, Plus, Minus,
  Download, KeyRound, Settings2, Ticket, Receipt, Loader2, RefreshCw, Pencil, Check, Gamepad2, Trash2, Share2
} from 'lucide-react'
import { usePos } from '@/store/pos'
import { useAccount } from '@/store/account'
import { useOps, loyaltyDefaults, referralDefaults, type LoyaltySettings, type ReferralSettings } from '@/store/ops'
import { api, ApiError } from '@/lib/api'
import { cloudOutletId } from '@/lib/cloud'
import { billsPdf, downloadBlob, type PdfBill } from '@/lib/billPdf'
import { Page, StatCard, Segmented, Badge, Button, Avatar, Drawer, Modal, Field, Toggle, Empty, inputCls } from '@/components/ui'
import { inr, compactInr, ago, cn } from '@/lib/format'
import { useMedia } from '@/lib/useNow'

// Customers & loyalty, from the BiteChez server: every guest who gave a mobile number on a bill or the table QR,
// with real visits, spend, stamps and points. Staff give and take stamps and points here; the guest's QR page shows the same.

type Row = { phone: string; name: string; birthday: string | null; points: number; stamps: number; cards: number; visits: number; spend: number; created_at: string; last_visit_at: string | null; has_pin: boolean }
type Stats = { total: number; new_month: number; repeat: number; loyal: number; inactive: number; spend: number; points: number; stamps: number; openRewards: number }
type Detail = {
  guest: Row & { note: string; favourites: string[]; favourite: string; lifetime_points: number }
  ledger: { kind: 'points' | 'stamps'; delta: number; note: string; by_name: string; at: string; outlet: string | null }[]
  rewards: { id: string; code: string; label: string; kind: string; used_at: string | null; used_by: string | null; at: string }[]
  bills: (PdfBill & { outlet: string; outlet_address: string | null; outlet_gstin: string | null })[]
  games: { points: number; lifetime: number }
}
type Sort = 'recent' | 'spend' | 'visits' | 'points' | 'stamps' | 'new'

const segmentOf = (r: Row): { label: string; tone: 'violet' | 'green' | 'blue' | 'gray' } => {
  if (r.last_visit_at && Date.now() - new Date(r.last_visit_at).getTime() > 45 * 86400_000) return { label: 'Inactive', tone: 'gray' }
  if (r.visits >= 5) return { label: 'Loyal', tone: 'violet' }
  if (r.visits >= 2) return { label: 'Regular', tone: 'green' }
  return { label: 'New', tone: 'blue' }
}
const fmtPhone = (p: string) => `+91 ${p.slice(0, 5)} ${p.slice(5)}`

function useLoyalty() {
  const outlet = useOps((s) => s.outlet)
  return { ...loyaltyDefaults, ...outlet.loyalty }
}

function StampDots({ n, of, size = 'sm' }: { n: number; of: number; size?: 'sm' | 'lg' }) {
  return (
    <span className={cn('flex', size === 'lg' ? 'gap-2' : 'gap-0.5')}>
      {Array.from({ length: of }).map((_, i) => (
        <motion.span key={i} initial={false} animate={i < n ? { scale: [1.3, 1] } : { scale: 1 }} className={cn('grid place-items-center rounded-full', size === 'lg' ? 'size-9' : 'size-3.5', i < n ? 'bg-saffron-400 text-white' : size === 'lg' ? 'border-2 border-dashed border-saffron-300 text-saffron-300' : 'bg-ink-100')}>
          {size === 'lg' && (i < n ? <Stamp size={16} /> : i === of - 1 ? <Gift size={15} /> : <span className="text-[11px] font-extrabold">{i + 1}</span>)}
        </motion.span>
      ))}
    </span>
  )
}

function Profile({ phone, onClose, onChanged }: { phone: string; onClose: () => void; onChanged: () => void }) {
  const token = useAccount((s) => s.account?.token)
  const toast = usePos((s) => s.toast)
  const rules = useLoyalty()
  const [d, setD] = useState<Detail | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState('')
  const [pts, setPts] = useState('')
  const [note, setNote] = useState('')
  const [edit, setEdit] = useState(false)
  const [form, setForm] = useState({ name: '', birthday: '', note: '' })
  const [tab, setTab] = useState<'bills' | 'history' | 'gifts'>('bills')
  const [delAsk, setDelAsk] = useState(false)

  const load = useCallback(() => {
    if (!token) return
    api<Detail>('GET', `/api/me/guests/${phone}`, { token }).then((x) => (setD(x), setErr(''), setForm({ name: x.guest.name, birthday: x.guest.birthday ?? '', note: x.guest.note ?? '' }))).catch((e) => setErr(e.message))
  }, [phone, token])
  useEffect(load, [load])

  const act = async (key: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(key)
    try {
      await fn()
      toast({ title: done, tone: 'success' })
      load()
      onChanged()
    } catch (e) {
      toast({ title: 'Could not save', body: e instanceof ApiError ? e.message : 'Check the connection and try again', tone: 'warn' })
    } finally {
      setBusy('')
    }
  }
  const adjust = (kind: 'points' | 'stamps', delta: number, label: string) =>
    act(`${kind}${delta}`, () => api('POST', `/api/me/guests/${phone}/adjust`, { token, body: { kind, delta, note: note.trim(), outletId: cloudOutletId() || undefined } }).then(() => setNote('')), label)

  if (err && !d) return <div className="grid h-full place-items-center p-6 text-center text-sm text-ink-500">{err}<Button className="mt-3" onClick={load}><RefreshCw size={15} /> Try again</Button></div>
  if (!d) return <div className="grid h-full place-items-center"><Loader2 className="animate-spin text-brand-500" /></div>
  const g = d.guest
  const seg = segmentOf(g)
  const openGifts = d.rewards.filter((r) => !r.used_at)
  const amount = Math.abs(parseInt(pts, 10) || 0)
  const pdf = (list: Detail['bills']) => downloadBlob(billsPdf(list, { name: list[0]?.outlet ?? 'Restaurant', address: list[0]?.outlet_address ?? '', gstin: list[0]?.outlet_gstin ?? '' }, { name: g.name, phone: g.phone }), `${(g.name || g.phone).replace(/[^a-z0-9]+/gi, '-')}-bills.pdf`)

  return (
    <div className="flex h-full flex-col">
      <div className="relative overflow-hidden bg-gradient-to-br from-brand-500 to-brand-700 p-5 text-white">
        <div className="absolute -top-10 -right-10 size-40 rounded-full bg-white/10" />
        <button onClick={onClose} className="absolute top-3 right-3 grid size-8 place-items-center rounded-lg bg-white/15 hover:bg-white/25" aria-label="Close"><X size={16} /></button>
        <Avatar name={g.name || 'Guest'} className="size-14 text-base ring-4 ring-white/30" />
        <div className="mt-3 flex items-center gap-2 text-lg font-extrabold">{g.name || 'Guest'}<button onClick={() => setEdit(!edit)} className="grid size-7 place-items-center rounded-lg bg-white/15" aria-label="Edit"><Pencil size={13} /></button></div>
        <div className="flex items-center gap-1.5 text-sm opacity-90"><Phone size={13} />{fmtPhone(g.phone)}</div>
        <div className="mt-3 flex flex-wrap gap-2">
          <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-bold">{seg.label}</span>
          {g.has_pin ? <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-bold">Uses the QR app</span> : <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-semibold">No QR PIN yet</span>}
          {openGifts.length > 0 && <span className="rounded-full bg-saffron-400 px-2.5 py-0.5 text-xs font-bold text-ink-900">{openGifts.length} gift{openGifts.length > 1 ? 's' : ''} to use</span>}
        </div>
      </div>

      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-4">
        <AnimatePresence initial={false}>
          {edit && (
            <motion.form initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="mb-3 space-y-2 overflow-hidden" onSubmit={(e) => (e.preventDefault(), act('edit', () => api('PATCH', `/api/me/guests/${phone}`, { token, body: { name: form.name.trim(), birthday: form.birthday || null, note: form.note } }), 'Customer saved').then(() => setEdit(false)))}>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Name" className={inputCls} />
              <input type="date" value={form.birthday} onChange={(e) => setForm({ ...form, birthday: e.target.value })} className={inputCls} />
              <textarea value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Note for staff, e.g. allergies or favourite table" rows={2} className={cn(inputCls, 'h-auto py-2')} />
              <Button tone="primary" type="submit" className="w-full" disabled={busy === 'edit'}><Check size={15} /> Save</Button>
            </motion.form>
          )}
        </AnimatePresence>

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-white p-2.5 ring-1 ring-ink-100"><div className="text-[11px] text-ink-400">Visits</div><div className="font-extrabold tabular">{g.visits}</div></div>
          <div className="rounded-xl bg-white p-2.5 ring-1 ring-ink-100"><div className="text-[11px] text-ink-400">Spend</div><div className="font-extrabold tabular">{compactInr(g.spend)}</div></div>
          <div className="rounded-xl bg-white p-2.5 ring-1 ring-ink-100"><div className="text-[11px] text-ink-400">Points</div><div className="font-extrabold text-saffron-600 tabular">{g.points}</div></div>
        </div>

        {/* stamp card */}
        <div className="mt-3 rounded-2xl bg-gradient-to-br from-saffron-50 to-white p-3.5 ring-1 ring-saffron-100">
          <div className="flex items-center justify-between">
            <div><div className="text-sm font-extrabold">Stamp card</div><div className="text-[11px] text-ink-500">{rules.stampsForGift - g.stamps} more for “{rules.gift}” · {g.cards} card{g.cards === 1 ? '' : 's'} done</div></div>
          </div>
          <div className="mt-3 flex justify-center"><StampDots n={g.stamps} of={rules.stampsForGift} size="lg" /></div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button tone="soft" disabled={!g.stamps || !!busy} onClick={() => adjust('stamps', -1, 'Stamp taken off')}><Minus size={15} /> Take stamp</Button>
            <Button tone="primary" disabled={!!busy} onClick={() => adjust('stamps', 1, g.stamps + 1 >= rules.stampsForGift ? 'Card complete! Gift unlocked' : 'Stamp given')}>{busy === 'stamps1' ? <Loader2 size={15} className="animate-spin" /> : <Stamp size={15} />} Give stamp</Button>
          </div>
        </div>

        {/* points */}
        <div className="mt-3 rounded-2xl bg-white p-3.5 ring-1 ring-ink-100">
          <div className="flex items-center gap-2 text-sm font-extrabold"><Coins size={16} className="text-saffron-500" /> Points <span className="ml-auto text-xs font-semibold text-ink-400">{g.lifetime_points} earned in all</span></div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {rules.redeem.map((o) => (
              <button key={o.points} disabled={g.points < o.points || !!busy} onClick={() => adjust('points', -o.points, `${o.points} points redeemed for ${inr(o.value)} off`)} className="rounded-xl bg-brand-50 px-2.5 py-1.5 text-left text-xs font-bold text-brand-700 ring-1 ring-brand-100 disabled:opacity-40">
                Redeem {o.points}<span className="block text-[10px] font-semibold text-brand-600">{inr(o.value)} off</span>
              </button>
            ))}
          </div>
          <div className="mt-2 flex gap-2">
            <input inputMode="numeric" value={pts} onChange={(e) => setPts(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="Points" className={cn(inputCls, 'w-24')} />
            <Button className="flex-1" disabled={!amount || amount > g.points || !!busy} onClick={() => adjust('points', -amount, `${amount} points redeemed`).then(() => setPts(''))}><Minus size={14} /> Redeem</Button>
            <Button className="flex-1" tone="soft" disabled={!amount || !!busy} onClick={() => adjust('points', amount, `${amount} points given`).then(() => setPts(''))}><Plus size={14} /> Give</Button>
          </div>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={160} placeholder="Reason (optional), shown to the guest" className={cn(inputCls, 'mt-2 h-9 text-xs')} />
          {d.games.lifetime > 0 && <div className="mt-2 flex items-center gap-1.5 text-[11px] text-ink-500"><Gamepad2 size={12} /> Game Zone: {d.games.points} points left, {d.games.lifetime} won</div>}
        </div>

        <div className="mt-3 space-y-1.5 text-[13px]">
          {g.favourite && <div className="flex items-center gap-2 text-ink-600"><Heart size={14} className="text-rose-400" /> Usually orders <b>{g.favourite}</b></div>}
          {g.last_visit_at && <div className="flex items-center gap-2 text-ink-600"><CalendarClock size={14} className="text-ink-400" /> Last visit {ago(new Date(g.last_visit_at).getTime())}</div>}
          {g.birthday && <div className="flex items-center gap-2 text-ink-600"><Cake size={14} className="text-saffron-500" /> Birthday {new Date(g.birthday).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}</div>}
          {g.note && <div className="rounded-xl bg-ink-50 px-3 py-2 text-ink-600">{g.note}</div>}
        </div>

        <div className="mt-4"><Segmented id={`cust-${phone}`} value={tab} onChange={setTab} options={[{ value: 'bills', label: 'Bills', count: d.bills.length }, { value: 'gifts', label: 'Gifts', count: openGifts.length || undefined }, { value: 'history', label: 'History' }]} /></div>
        {tab === 'bills' && (
          <div className="mt-2">
            {d.bills.length > 0 && <button onClick={() => pdf(d.bills)} className="mb-1 flex items-center gap-1.5 text-xs font-bold text-brand-600"><Download size={13} /> Download all bills (PDF)</button>}
            {!d.bills.length && <p className="py-3 text-sm text-ink-400">No paid bills yet. Add the guest's number on a bill with the Customer button in billing.</p>}
            {d.bills.map((b) => (
              <div key={b.id + b.outlet} className="flex items-center gap-2 border-b border-dashed border-ink-100 py-2 text-[13px]">
                <div className="min-w-0 flex-1"><div className="truncate font-semibold">{b.bill_no || b.channel} · {b.outlet}</div><div className="truncate text-[11px] text-ink-400">{new Date(b.paid_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} · {b.lines.map((l) => `${l.qty}× ${l.name}`).join(', ')}</div></div>
                <span className="font-bold tabular">{inr(b.total)}</span>
                <button onClick={() => pdf([b])} className="grid size-7 place-items-center rounded-lg text-ink-400 hover:bg-ink-100" aria-label="Download bill"><Download size={14} /></button>
              </div>
            ))}
          </div>
        )}
        {tab === 'gifts' && (
          <div className="mt-2 space-y-2">
            {!d.rewards.length && <p className="py-3 text-sm text-ink-400">A gift appears here each time the stamp card fills up.</p>}
            {d.rewards.map((r) => (
              <div key={r.id} className={cn('flex items-center gap-2.5 rounded-xl p-2.5 ring-1', r.used_at ? 'bg-ink-50 ring-ink-100' : 'bg-white ring-saffron-200')}>
                <span className={cn('grid size-9 place-items-center rounded-lg', r.used_at ? 'bg-ink-100 text-ink-400' : 'bg-saffron-100 text-saffron-600')}><Ticket size={17} /></span>
                <div className="min-w-0 flex-1"><div className="truncate text-sm font-bold">{r.label}</div><div className="font-mono text-[11px] text-ink-400">{r.code}{r.used_at && ` · used ${ago(new Date(r.used_at).getTime())}${r.used_by ? ` by ${r.used_by}` : ''}`}</div></div>
                {!r.used_at && <Button size="sm" tone="primary" disabled={!!busy} onClick={() => act(r.id, () => api('POST', `/api/me/guests/${phone}/rewards/${r.id}/use`, { token }), 'Gift marked as given')}>Give</Button>}
              </div>
            ))}
          </div>
        )}
        {tab === 'history' && (
          <div className="mt-2">
            {d.ledger.map((e, i) => (
              <div key={i} className="flex items-center gap-2 border-b border-dashed border-ink-100 py-2 text-[13px]">
                <span className={cn('grid size-7 place-items-center rounded-lg', e.kind === 'stamps' ? 'bg-saffron-50 text-saffron-600' : 'bg-brand-50 text-brand-600')}>{e.kind === 'stamps' ? <Stamp size={13} /> : <Coins size={13} />}</span>
                <div className="min-w-0 flex-1"><div className="truncate font-semibold">{e.note}</div><div className="truncate text-[11px] text-ink-400">{ago(new Date(e.at).getTime())}{e.by_name && ` · ${e.by_name}`}{e.outlet && ` · ${e.outlet}`}</div></div>
                <span className={cn('font-extrabold tabular', e.delta > 0 ? 'text-brand-600' : 'text-ink-500')}>{e.delta > 0 ? '+' : ''}{e.delta}{e.kind === 'stamps' ? ' st' : ''}</span>
              </div>
            ))}
            {!d.ledger.length && <p className="py-3 text-sm text-ink-400">Nothing yet.</p>}
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 border-t border-ink-100 p-4">
        <Button tone="soft" onClick={() => window.open(`https://wa.me/91${g.phone}?text=${encodeURIComponent(`Hi ${g.name.split(' ')[0] || ''}, you have ${g.points} points and ${g.stamps} of ${rules.stampsForGift} stamps with us. See you soon!`)}`, '_blank')}><MessageCircle size={16} /> WhatsApp</Button>
        <Button disabled={!g.has_pin || !!busy} onClick={() => act('pin', () => api('POST', `/api/me/guests/${phone}/reset-pin`, { token }), 'PIN reset. The guest sets a new one on the QR page.')}><KeyRound size={16} /> Reset PIN</Button>
        <AnimatePresence initial={false} mode="wait">
          {delAsk ? (
            <motion.div key="ask" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="col-span-2 rounded-xl bg-rose-50 p-3 ring-1 ring-rose-100">
              <div className="text-sm font-bold text-rose-800">Delete {g.name || 'this customer'}?</div>
              <p className="mt-0.5 text-xs text-rose-700">Their {g.points} points, {g.stamps} stamps, gifts and saved bills are removed. Your sales reports stay the same. This cannot be undone.</p>
              <div className="mt-2 flex gap-2">
                <Button size="sm" onClick={() => setDelAsk(false)} className="flex-1">Keep</Button>
                <Button size="sm" tone="danger" className="flex-1" disabled={!!busy} onClick={async () => {
                  setBusy('del')
                  try {
                    await api('DELETE', `/api/me/guests/${phone}`, { token })
                    toast({ title: `${g.name || 'Customer'} deleted`, tone: 'info' })
                    onChanged()
                    onClose()
                  } catch (e) {
                    toast({ title: 'Could not delete', body: e instanceof ApiError ? e.message : 'Check the connection and try again', tone: 'warn' })
                  } finally {
                    setBusy('')
                  }
                }}>{busy === 'del' ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />} Delete</Button>
              </div>
            </motion.div>
          ) : (
            <motion.button key="btn" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setDelAsk(true)} className="col-span-2 flex items-center justify-center gap-1.5 rounded-xl py-1.5 text-xs font-semibold text-ink-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={13} /> Delete customer</motion.button>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

function LoyaltyModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const outlet = useOps((s) => s.outlet)
  const setOutlet = useOps((s) => s.setOutlet)
  const toast = usePos((s) => s.toast)
  const [l, setL] = useState<LoyaltySettings>({ ...loyaltyDefaults, ...outlet.loyalty })
  useEffect(() => setL({ ...loyaltyDefaults, ...outlet.loyalty }), [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const n = (k: keyof LoyaltySettings, lo: number, hi: number) => (e: React.ChangeEvent<HTMLInputElement>) => setL({ ...l, [k]: Math.min(hi, Math.max(lo, Number(e.target.value.replace(/\D/g, '')) || lo)) })
  const save = () => {
    setOutlet({ loyalty: { ...l, redeem: l.redeem.filter((r) => r.points > 0 && r.value > 0).sort((a, b) => a.points - b.points) } })
    toast({ title: 'Loyalty rules saved', body: `1 point per ${inr(l.rupeesPerPoint)} · ${l.stampsForGift} stamps for a gift`, tone: 'success' })
    onClose()
  }
  return (
    <Modal open={open} onClose={onClose} title="Loyalty rules" wide footer={<><Button onClick={onClose}>Cancel</Button><Button tone="primary" onClick={save}>Save rules</Button></>}>
      <div className="flex items-center justify-between rounded-2xl bg-brand-50 p-3.5"><div><div className="font-bold">Loyalty programme</div><div className="text-xs text-ink-500">Guests see their stamp card and points on the table QR page.</div></div><Toggle on={l.on} onChange={(on) => setL({ ...l, on })} label="Loyalty" /></div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label="Spend for 1 point (₹)" hint={`A ₹500 bill earns ${Math.floor(500 / l.rupeesPerPoint)} points`}><input inputMode="numeric" value={l.rupeesPerPoint} onChange={n('rupeesPerPoint', 1, 1000)} className={inputCls} /></Field>
        <Field label="Welcome points" hint="Given once, when a guest joins on the QR page"><input inputMode="numeric" value={l.welcome} onChange={n('welcome', 0, 1000)} className={inputCls} /></Field>
        <Field label="Stamps for a gift"><input inputMode="numeric" value={l.stampsForGift} onChange={n('stampsForGift', 2, 20)} className={inputCls} /></Field>
        <Field label="Smallest bill for a stamp (₹)" hint="One stamp a day at most"><input inputMode="numeric" value={l.stampMin} onChange={n('stampMin', 0, 100000)} className={inputCls} /></Field>
        <div className="sm:col-span-2"><Field label="Gift for a full card"><input value={l.gift} maxLength={80} onChange={(e) => setL({ ...l, gift: e.target.value })} className={inputCls} /></Field></div>
      </div>
      <div className="mt-4 space-y-2">
        <label className="flex items-center justify-between gap-3 rounded-xl p-2.5 ring-1 ring-ink-100"><span className="text-sm font-semibold">Add points by itself when a bill is paid</span><Toggle on={l.autoPoints} onChange={(v) => setL({ ...l, autoPoints: v })} /></label>
        <label className="flex items-center justify-between gap-3 rounded-xl p-2.5 ring-1 ring-ink-100"><span className="text-sm font-semibold">Add a stamp by itself when a bill is paid</span><Toggle on={l.autoStamp} onChange={(v) => setL({ ...l, autoStamp: v })} /></label>
      </div>
      <div className="mt-4 text-sm font-bold">Ways to use points</div>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        {l.redeem.map((r, i) => (
          <div key={i} className="flex items-center gap-1.5 rounded-xl bg-ink-50 p-2">
            <input inputMode="numeric" value={r.points} onChange={(e) => setL({ ...l, redeem: l.redeem.map((x, j) => (j === i ? { ...x, points: Number(e.target.value.replace(/\D/g, '')) || 0 } : x)) })} className={cn(inputCls, 'h-9 w-full')} aria-label="Points" />
            <span className="text-xs text-ink-400">pts =</span>
            <input inputMode="numeric" value={r.value} onChange={(e) => setL({ ...l, redeem: l.redeem.map((x, j) => (j === i ? { ...x, value: Number(e.target.value.replace(/\D/g, '')) || 0 } : x)) })} className={cn(inputCls, 'h-9 w-full')} aria-label="Rupees off" />
            <span className="text-xs text-ink-400">₹</span>
          </div>
        ))}
      </div>
      {l.redeem.length < 6 && <button onClick={() => setL({ ...l, redeem: [...l.redeem, { points: 1000, value: 400 }] })} className="mt-2 text-xs font-bold text-brand-600">+ Add another</button>}
      <ReferralRules value={{ ...referralDefaults, ...l.referral }} onChange={(referral) => setL({ ...l, referral })} open={open} />
    </Modal>
  )
}

type RefStats = { allowed: boolean; addonPrice: number; includedIn: string[]; stats: { total: number; rewarded: number; pending: number; rejected: number; friendSpend: number }; top: { phone: string; name: string | null; friends: number }[] }

/** Refer-a-friend campaign: part of the Growth plan, or a paid add-on. */
function ReferralRules({ value: r, onChange, open }: { value: ReferralSettings; onChange: (r: ReferralSettings) => void; open: boolean }) {
  const token = useAccount((s) => s.account?.token)
  const [st, setSt] = useState<RefStats | null>(null)
  useEffect(() => {
    if (open && token) void api<RefStats>('GET', '/api/me/referrals', { token }).then(setSt).catch(() => {})
  }, [open, token])
  const n = (k: keyof ReferralSettings, lo: number, hi: number) => (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...r, [k]: Math.min(hi, Math.max(lo, Number(e.target.value.replace(/\D/g, '')) || 0)) })
  const locked = !!st && !st.allowed
  return (
    <div className="mt-5 rounded-2xl ring-1 ring-ink-100">
      <div className="flex items-center justify-between gap-3 border-b border-ink-100 p-3.5">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-saffron-50 text-saffron-600"><Share2 size={18} /></span>
          <div><div className="font-bold">Refer a friend</div><div className="text-xs text-ink-500">Guests share a code from the QR page. Friends get money off their first order, and the guest earns points.</div></div>
        </div>
        {!locked && <Toggle on={r.on} onChange={(on) => onChange({ ...r, on })} label="Referrals" />}
      </div>
      {locked ? (
        <div className="p-3.5 text-sm text-ink-600">Referrals come with the {st!.includedIn.map((p) => p[0].toUpperCase() + p.slice(1)).join(' and ')} plan, or as an add-on for {inr(st!.addonPrice)} a month. Ask BiteChez support to switch it on.</div>
      ) : (
        <div className="p-3.5">
          {st && (
            <div className="mb-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-brand-50 p-2"><div className="text-lg font-extrabold text-brand-700">{st.stats.rewarded}</div><div className="text-[11px] text-ink-500">friends came</div></div>
              <div className="rounded-xl bg-ink-50 p-2"><div className="text-lg font-extrabold">{st.stats.pending}</div><div className="text-[11px] text-ink-500">yet to order</div></div>
              <div className="rounded-xl bg-ink-50 p-2"><div className="text-lg font-extrabold">{inr(st.stats.friendSpend)}</div><div className="text-[11px] text-ink-500">friends spent</div></div>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-3"><Field label="Campaign name"><input value={r.campaign} maxLength={60} onChange={(e) => onChange({ ...r, campaign: e.target.value })} className={inputCls} /></Field></div>
            <Field label="Friend's first order off (₹)"><input inputMode="numeric" value={r.friendOff} onChange={n('friendOff', 0, 5000)} className={inputCls} /></Field>
            <Field label="Points for the guest who shared"><input inputMode="numeric" value={r.referrerPoints} onChange={n('referrerPoints', 0, 10000)} className={inputCls} /></Field>
            <Field label="Smallest first bill (₹)"><input inputMode="numeric" value={r.minBill} onChange={n('minBill', 0, 100000)} className={inputCls} /></Field>
            <Field label="Rewards per guest a month"><input inputMode="numeric" value={r.perReferrerMonth} onChange={n('perReferrerMonth', 1, 500)} className={inputCls} /></Field>
            <Field label="Sign-ups per network a day" hint="Stops one phone making many accounts"><input inputMode="numeric" value={r.perIpDay} onChange={n('perIpDay', 1, 50)} className={inputCls} /></Field>
            <Field label="Ends on (optional)"><input type="date" value={r.endsAt ? r.endsAt.slice(0, 10) : ''} onChange={(e) => onChange({ ...r, endsAt: e.target.value ? new Date(`${e.target.value}T23:59:00`).toISOString() : null })} className={inputCls} /></Field>
          </div>
          {!!st?.top.length && (
            <div className="mt-3"><div className="text-xs font-bold text-ink-500">Top sharers</div><div className="mt-1 flex flex-wrap gap-1.5">{st.top.filter((t) => t.friends).slice(0, 6).map((t) => <span key={t.phone} className="rounded-full bg-ink-50 px-2.5 py-1 text-xs font-semibold">{t.name || t.phone.slice(-4)} · {t.friends}</span>)}</div></div>
          )}
        </div>
      )}
    </div>
  )
}

function AddCustomer({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: (phone: string) => void }) {
  const token = useAccount((s) => s.account?.token)
  const [f, setF] = useState({ name: '', phone: '', birthday: '' })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const ok = f.name.trim().length >= 2 && /^[6-9]\d{9}$/.test(f.phone)
  const save = async () => {
    setBusy(true)
    setErr('')
    try {
      const r = await api<{ phone: string }>('POST', '/api/me/guests', { token, body: { ...f, name: f.name.trim() } })
      setF({ name: '', phone: '', birthday: '' })
      onAdded(r.phone)
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Could not save')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal open={open} onClose={onClose} title="Add customer" footer={<><Button onClick={onClose}>Cancel</Button><Button tone="primary" disabled={!ok || busy} onClick={save}>Add customer</Button></>}>
      <div className="space-y-3">
        <Field label="Mobile number"><input autoFocus inputMode="numeric" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value.replace(/\D/g, '').slice(-10) })} placeholder="98100 00000" className={inputCls} /></Field>
        <Field label="Name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={inputCls} /></Field>
        <Field label="Birthday (optional)"><input type="date" value={f.birthday} onChange={(e) => setF({ ...f, birthday: e.target.value })} className={inputCls} /></Field>
        {err && <p className="text-sm font-semibold text-rose-600">{err}</p>}
      </div>
    </Modal>
  )
}

export default function Customers() {
  const account = useAccount((s) => s.account)
  const rules = useLoyalty()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [stats, setStats] = useState<Stats | null>(null)
  const [err, setErr] = useState('')
  const [sort, setSort] = useState<Sort>('recent')
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<string | null>(null)
  const [rulesOpen, setRulesOpen] = useState(false)
  const [adding, setAdding] = useState(false)
  const wide = useMedia('(min-width: 1280px)')

  const load = useCallback(() => {
    if (!account) return
    api<{ rows: Row[]; stats: Stats }>('GET', `/api/me/guests?sort=${sort}&q=${encodeURIComponent(q.trim())}`, { token: account.token })
      .then((r) => (setRows(r.rows), setStats(r.stats), setErr('')))
      .catch((e) => setErr(e.message))
  }, [account, sort, q])
  useEffect(() => {
    const t = setTimeout(load, q ? 250 : 0)
    return () => clearTimeout(t)
  }, [load, q])

  const list = useMemo(() => rows ?? [], [rows])

  if (!account)
    return (
      <Page title="Customers & loyalty">
        <div className="card"><Empty icon={<Users size={26} />} title="Customers live in your BiteChez account" body="Sign in to a BiteChez account to see real guests, their bills, stamps and points. Nothing is shown from sample data." /></div>
      </Page>
    )

  return (
    <div className="flex h-full">
      <div className="min-w-0 flex-1">
        <Page
          title="Customers & loyalty"
          toolbar={
            <>
              <Segmented id="cust-sort" value={sort} onChange={setSort} options={[{ value: 'recent', label: 'Recent' }, { value: 'spend', label: 'Top spend' }, { value: 'visits', label: 'Visits' }, { value: 'stamps', label: 'Stamps' }, { value: 'points', label: 'Points' }, { value: 'new', label: 'New' }]} />
              <div className="relative w-full sm:w-56"><Search size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or phone" className={cn(inputCls, 'pl-9')} /></div>
            </>
          }
          actions={
            <>
              <Show id="customers.rules"><Button onClick={() => setRulesOpen(true)}><Settings2 size={16} /> Loyalty rules</Button></Show>
              <Show id="customers.add"><Button tone="primary" onClick={() => setAdding(true)}><UserPlus size={16} /> Add customer</Button></Show>
            </>
          }
        >
          <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-6 [&>*:last-child]:col-span-2 lg:[&>*:last-child]:col-span-1">
            <StatCard index={0} label="Customers" value={stats?.total ?? 0} icon={<Users size={20} />} />
            <StatCard index={1} label="New this month" value={stats?.new_month ?? 0} icon={<UserPlus size={20} />} tone="blue" />
            <StatCard index={2} label="Regulars" value={stats?.repeat ?? 0} icon={<Repeat size={20} />} tone="amber" sub="2 to 4 visits" />
            <StatCard index={3} label="Loyal" value={stats?.loyal ?? 0} icon={<Crown size={20} />} tone="violet" sub="5+ visits" />
            <StatCard index={4} label="Gifts to give" value={stats?.openRewards ?? 0} icon={<Gift size={20} />} tone="amber" sub={`${stats?.stamps ?? 0} stamps on cards`} />
            <StatCard index={5} label="Lifetime sales" value={Number(stats?.spend ?? 0)} format={(n) => compactInr(Math.round(n))} icon={<IndianRupee size={20} />} />
          </div>

          {err && !rows && <div className="card p-6 text-center text-sm text-ink-500">{err} <button onClick={load} className="font-bold text-brand-600">Try again</button></div>}
          {!rows && !err && <div className="card grid h-40 place-items-center"><Loader2 className="animate-spin text-brand-500" /></div>}
          {rows && list.length === 0 && (
            <div className="card">
              <Empty icon={<Users size={26} />} title={q ? 'No customer matches' : 'No customers yet'} body={q ? 'Try another name or number.' : 'Guests appear here when they join on the table QR page, or when you add their mobile number to a bill with the Customer button in billing.'} action={!q && <Button tone="primary" onClick={() => setAdding(true)}><UserPlus size={16} /> Add customer</Button>} />
            </div>
          )}
          {rows && list.length > 0 && (
            <div className="card overflow-hidden">
              <div className="hidden grid-cols-[2fr_0.8fr_0.6fr_0.9fr_0.9fr_1fr_0.7fr] gap-3 border-b border-ink-100 px-4 py-2.5 text-[11px] font-bold tracking-wide text-ink-400 uppercase md:grid">
                <span>Customer</span><span>Type</span><span>Visits</span><span>Spend</span><span>Last visit</span><span>Stamps</span><span className="text-right">Points</span>
              </div>
              {list.map((c, i) => {
                const seg = segmentOf(c)
                return (
                  <motion.button
                    key={c.phone}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: Math.min(i * 0.015, 0.2) }}
                    onClick={() => setSel(c.phone)}
                    className={cn('grid w-full grid-cols-[1fr_auto] items-center gap-3 border-b border-ink-50 px-4 py-3 text-left text-[13px] transition-colors hover:bg-ink-50 md:grid-cols-[2fr_0.8fr_0.6fr_0.9fr_0.9fr_1fr_0.7fr]', sel === c.phone && 'bg-brand-50/60')}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <Avatar name={c.name || 'Guest'} />
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5 truncate font-semibold">{c.name || 'Guest'}{c.birthday && new Date(c.birthday).getMonth() === new Date().getMonth() && <Cake size={13} className="text-saffron-500" />}</span>
                        <span className="block truncate text-[11px] text-ink-400">{fmtPhone(c.phone)}</span>
                      </span>
                    </span>
                    <span className="hidden md:block"><Badge tone={seg.tone}>{seg.label}</Badge></span>
                    <span className="hidden font-semibold tabular md:block">{c.visits}</span>
                    <span className="hidden font-semibold tabular md:block">{inr(c.spend)}</span>
                    <span className="hidden text-ink-500 md:block">{c.last_visit_at ? ago(new Date(c.last_visit_at).getTime()) : 'Not yet'}</span>
                    <span className="hidden md:flex"><StampDots n={c.stamps} of={rules.stampsForGift} /></span>
                    <span className="flex flex-col items-end gap-1 text-right">
                      <span className="flex items-center gap-1 font-bold text-saffron-600 tabular"><Star size={12} className="fill-saffron-400 text-saffron-400" />{c.points}</span>
                      <span className="flex items-center gap-1.5 md:hidden"><StampDots n={c.stamps} of={rules.stampsForGift} /></span>
                    </span>
                  </motion.button>
                )
              })}
            </div>
          )}
          {rows && list.length > 0 && <p className="mt-2 flex items-center gap-1.5 text-xs text-ink-400"><Receipt size={13} /> Paid bills with a mobile number add visits, points and a stamp by themselves.</p>}
        </Page>
      </div>
      {wide ? (
        <AnimatePresence>
          {sel && (
            <motion.aside initial={{ width: 0, opacity: 0 }} animate={{ width: 400, opacity: 1 }} exit={{ width: 0, opacity: 0 }} className="shrink-0 overflow-hidden py-5 pr-5">
              <div className="card h-full w-[380px] overflow-hidden bg-ink-50"><Profile key={sel} phone={sel} onClose={() => setSel(null)} onChanged={load} /></div>
            </motion.aside>
          )}
        </AnimatePresence>
      ) : (
        <Drawer open={!!sel} onClose={() => setSel(null)}>{sel && <Profile key={sel} phone={sel} onClose={() => setSel(null)} onChanged={load} />}</Drawer>
      )}
      <LoyaltyModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
      <AddCustomer open={adding} onClose={() => setAdding(false)} onAdded={(p) => (setAdding(false), load(), setSel(p))} />
    </div>
  )
}
