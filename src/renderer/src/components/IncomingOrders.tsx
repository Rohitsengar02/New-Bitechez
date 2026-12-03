import { withWeightSizes } from '@/lib/weight'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { createPortal } from 'react-dom'
import { Globe, QrCode, Bike, Phone, MapPin, StickyNote, Check, X, ChefHat, BellRing, ChevronLeft, ChevronRight, CreditCard, Store, AlertTriangle, Loader2, UtensilsCrossed } from 'lucide-react'
import { usePos, incomingLabel, type Incoming } from '@/store/pos'
import { useOps } from '@/store/ops'
import { printKots, usePrinters } from '@/lib/printing'
import { playAlert } from '@/lib/sound'
import { canSee } from '@/lib/roles'
import { staff as staffList } from '@/data/seed'
import { inr, cn, ago } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { Button, VegDot, softSpring, spring } from './ui'

// New website, QR and delivery-app orders wait here for the team: the full order with Accept and Reject.
// Accept opens the bill, sends the KOTs to the kitchen and prints them. The popup rings until someone decides.
// The list is synced, so every counter shows the same orders and one tap on any of them settles it.

const RING_EVERY = 3000
const REASONS = ['Item not available', 'Kitchen is too busy', 'Closing soon', 'Cannot deliver there', 'Duplicate order']

type View = {
  title: string
  sub: string
  icon: typeof Globe
  tone: string
  name?: string
  phone?: string
  mode?: string
  address?: string
  note?: string
  paid?: number
  payLabel: string
  lines: { name: string; qty: number; price: number; note?: string; veg?: boolean }[]
  total: number
}

function useView(x: Incoming | undefined): View | null {
  const menu = usePos((s) => s.menu)
  const orders = usePos((s) => s.orders)
  return useMemo(() => {
    if (!x) return null
    const e = x.e
    if (e.type === 'online') {
      const web = e.platform === 'website'
      const lines = e.lines.filter((l) => l.itemId !== 'delivery_fee').map((l) => ({ name: l.name, qty: l.qty, price: l.price, note: l.note, veg: menu.find((m) => m.id === l.itemId)?.veg }))
      const fee = e.lines.find((l) => l.itemId === 'delivery_fee')
      if (fee) lines.push({ name: 'Delivery charge', qty: 1, price: fee.price, note: undefined, veg: undefined })
      return {
        title: web ? 'New website order' : `New ${e.platformName} order`,
        sub: `#${e.extId}`,
        icon: web ? Globe : Bike,
        tone: web ? 'bg-saffron-400 text-ink-900' : 'bg-brand-900 text-saffron-300',
        name: e.name,
        phone: e.phone,
        mode: e.mode === 'pickup' || e.channel === 'Takeaway' ? 'Pickup' : 'Delivery',
        address: e.mode === 'pickup' ? undefined : e.address,
        note: e.note?.replace(/^(PICKUP|DELIVERY)( · )?/, '') || undefined,
        paid: e.paid?.amount,
        payLabel: e.paid ? `Paid online${e.paid.provider ? ` · ${e.paid.provider === 'razorpay' ? 'Razorpay' : 'Cashfree'}` : ''}` : e.payment === 'prepaid' || /paid/i.test(e.payment ?? '') ? 'Paid on the app' : e.payment ? e.payment : 'Payment on the app',
        lines,
        total: e.total || lines.reduce((a, l) => a + l.qty * l.price, 0)
      }
    }
    const lines = e.lines.map((q) => {
      const m = menu.find((i) => i.id === q.itemId)
      const v = (m ? withWeightSizes(m) : m)?.variants?.find((vv) => vv.name === q.variant)
      return { name: (m?.name ?? 'Item no longer on the menu') + (q.variant ? ` (${q.variant})` : ''), qty: q.qty, price: v?.price ?? m?.price ?? 0, note: q.note, veg: m?.veg }
    })
    const open = orders.find((o) => o.status === 'open' && o.tableId === e.table)
    return {
      title: `New QR order · Table ${e.table}`,
      sub: open ? `Adds to the open bill #${open.no}` : 'Opens a new bill',
      icon: QrCode,
      tone: 'bg-brand-500 text-white',
      name: e.name,
      phone: e.phone,
      mode: 'Dine-in',
      payLabel: 'Pay at the table',
      lines,
      total: lines.reduce((a, l) => a + l.qty * l.price, 0)
    }
  }, [x, menu, orders])
}

export function IncomingOrders() {
  const incoming = usePos((s) => s.incoming)
  const locked = usePos((s) => s.locked)
  const role = usePos((s) => staffList.find((x) => x.id === s.staffId) ?? ('Owner' as const))
  const pending = useMemo(() => incoming.filter((x) => x.status === 'pending').sort((a, b) => a.at - b.at), [incoming])
  const allowed = canSee(role, 'pos') || canSee(role, 'orders')
  const [open, setOpen] = useState(true)
  const [idx, setIdx] = useState(0)
  const seen = useRef(pending.length)

  // A new order always brings the popup back up.
  useEffect(() => {
    if (pending.length > seen.current) setOpen(true)
    seen.current = pending.length
    if (idx >= pending.length) setIdx(Math.max(0, pending.length - 1))
  }, [pending.length, idx])

  // Rings until every waiting order is accepted or rejected (also behind the PIN screen, so someone comes).
  const ringing = allowed && pending.length > 0
  useEffect(() => {
    if (!ringing) return
    playAlert()
    const t = setInterval(() => playAlert(), RING_EVERY)
    return () => clearInterval(t)
  }, [ringing])

  if (!allowed || !pending.length) return null
  const cur = pending[Math.min(idx, pending.length - 1)]
  return createPortal(
    <>
      <AnimatePresence>{open && !locked && <Popup key="popup" x={cur} index={Math.min(idx, pending.length - 1)} count={pending.length} setIdx={setIdx} onHide={() => setOpen(false)} />}</AnimatePresence>
      <AnimatePresence>
        {(!open || locked) && (
          <motion.button
            key="pill"
            initial={{ y: -30, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -30, opacity: 0 }}
            transition={spring}
            onClick={() => setOpen(true)}
            className="fixed top-3 left-1/2 z-[66] flex -translate-x-1/2 items-center gap-2 rounded-full bg-saffron-400 py-2 pr-4 pl-2 text-sm font-extrabold text-ink-900 shadow-[0_14px_30px_-10px_rgb(11_61_42/0.45)] ring-2 ring-white"
          >
            <motion.span animate={{ rotate: [0, -14, 12, -8, 0] }} transition={{ duration: 0.9, repeat: Infinity, repeatDelay: 0.6 }} className="grid size-8 place-items-center rounded-full bg-white/70"><BellRing size={16} /></motion.span>
            {pending.length} order{pending.length > 1 ? 's' : ''} waiting · Open
          </motion.button>
        )}
      </AnimatePresence>
    </>,
    document.body
  )
}

function Popup({ x, index, count, setIdx, onHide }: { x: Incoming; index: number; count: number; setIdx: (n: number) => void; onHide: () => void }) {
  const v = useView(x)
  const accept = usePos((s) => s.acceptIncoming)
  const reject = usePos((s) => s.rejectIncoming)
  const toast = usePos((s) => s.toast)
  const now = useNow(15_000)
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => (setRejecting(false), setReason(''), setBusy(false)), [x.id])
  if (!v) return null
  const Icon = v.icon
  const web = x.e.type === 'online' && x.e.platform === 'website'

  const doAccept = async () => {
    setBusy(true)
    const r = usePos.getState().incoming.find((i) => i.id === x.id)?.status === 'pending' ? accept(x.id) : undefined
    if (!r) {
      setBusy(false)
      toast({ title: 'Already handled', body: 'Another counter took this order.', tone: 'info' })
      return
    }
    // The KOT prints through the printers set up on this device. When they print new KOTs by themselves
    // (Settings › Print KOT automatically) that already happens; otherwise print it now.
    const printers = usePrinters.getState().printers.filter((p) => p.kots)
    const auto = useOps.getState().outlet.autoPrintKot && printers.some((p) => p.autoKot)
    let printed = auto && printers.length > 0
    if (!auto && printers.length && r.kots.length) printed = await printKots(r.kots).catch(() => false)
    toast({ title: `Accepted · ${incomingLabel(x)}`, body: r.kots.length ? `KOT ${r.kots.map((k) => `#${k.no}`).join(', ')} sent to the kitchen${printed ? ' and printed' : ''}` : 'Added to the bill', tone: 'success' })
  }
  const doReject = () => {
    reject(x.id, reason)
    toast({ title: `Rejected · ${incomingLabel(x)}`, body: web ? 'The guest sees it on the website. Refund the payment from your payment dashboard.' : x.kind === 'qr' ? 'The guest sees it on their phone.' : undefined, tone: 'info' })
  }

  return (
    <div className="fixed inset-0 z-[66] flex items-end justify-center sm:items-center sm:p-6">
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-ink-900/45 backdrop-blur-[2px]" onClick={onHide} />
      <motion.div
        role="dialog"
        aria-label={v.title}
        initial={{ opacity: 0, y: 50, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 40, scale: 0.97 }}
        transition={softSpring}
        className="relative flex max-h-[94dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:max-w-lg sm:rounded-3xl"
      >
        {/* header */}
        <div className="relative overflow-hidden bg-brand-900 px-5 pt-4 pb-4 text-white">
          <motion.div aria-hidden animate={{ scale: [1, 1.5], opacity: [0.35, 0] }} transition={{ duration: 1.6, repeat: Infinity }} className="absolute -top-10 -right-10 size-40 rounded-full bg-saffron-400" />
          <div className="relative flex items-start gap-3">
            <motion.span initial={{ rotate: -14, scale: 0.6 }} animate={{ rotate: 0, scale: 1 }} transition={{ ...spring, delay: 0.05 }} className={cn('grid size-12 shrink-0 place-items-center rounded-2xl', v.tone)}>
              <Icon size={22} />
            </motion.span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-[11px] font-bold tracking-wide text-saffron-300 uppercase">
                <motion.span animate={{ rotate: [0, -14, 12, -8, 0] }} transition={{ duration: 0.9, repeat: Infinity, repeatDelay: 0.8 }}><BellRing size={13} /></motion.span>
                Waiting for you · {ago(x.at)}
              </div>
              <div className="truncate text-lg font-extrabold">{v.title}</div>
              <div className="truncate text-xs text-brand-100/80">{v.sub}</div>
            </div>
            <button onClick={onHide} className="grid size-8 place-items-center rounded-lg text-white/70 hover:bg-white/10" aria-label="Hide for now" title="Hide for now (keeps ringing)"><X size={18} /></button>
          </div>
          {count > 1 && (
            <div className="relative mt-3 flex items-center gap-2">
              <button disabled={index === 0} onClick={() => setIdx(index - 1)} className="grid size-7 place-items-center rounded-lg bg-white/10 disabled:opacity-30" aria-label="Previous order"><ChevronLeft size={15} /></button>
              <div className="flex flex-1 justify-center gap-1.5">{Array.from({ length: Math.min(count, 8) }, (_, i) => <span key={i} className={cn('h-1.5 rounded-full transition-all', i === index ? 'w-5 bg-saffron-400' : 'w-1.5 bg-white/30')} />)}</div>
              <span className="text-[11px] font-bold text-white/70 tabular">{index + 1} of {count}</span>
              <button disabled={index >= count - 1} onClick={() => setIdx(index + 1)} className="grid size-7 place-items-center rounded-lg bg-white/10 disabled:opacity-30" aria-label="Next order"><ChevronRight size={15} /></button>
            </div>
          )}
        </div>

        {/* body */}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={x.id} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.18 }} className="scroll-thin min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-2xl bg-ink-50 p-3 ring-1 ring-ink-100">
                <div className="text-[11px] font-bold text-ink-400">Customer</div>
                <div className="truncate text-sm font-extrabold">{v.name || 'Guest'}</div>
                {v.phone ? <a href={`tel:${v.phone}`} className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-brand-700"><Phone size={11} /> {v.phone}</a> : <div className="mt-0.5 text-xs text-ink-400">No phone</div>}
              </div>
              <div className="rounded-2xl bg-ink-50 p-3 ring-1 ring-ink-100">
                <div className="text-[11px] font-bold text-ink-400">{v.mode}</div>
                <div className={cn('flex items-center gap-1 text-sm font-extrabold', v.paid ? 'text-brand-700' : 'text-ink-800')}>{v.paid ? <CreditCard size={14} /> : v.mode === 'Dine-in' ? <UtensilsCrossed size={14} /> : <Store size={14} />} {v.paid ? inr(v.paid) : inr(v.total)}</div>
                <div className="truncate text-xs text-ink-500">{v.payLabel}</div>
              </div>
            </div>
            {v.address && <div className="mt-2 flex items-start gap-2 rounded-2xl p-3 text-[13px] ring-1 ring-ink-100"><MapPin size={15} className="mt-0.5 shrink-0 text-brand-600" /><span className="min-w-0">{v.address}</span></div>}

            <div className="mt-3 overflow-hidden rounded-2xl ring-1 ring-ink-100">
              {v.lines.map((l, i) => (
                <div key={i} className="flex items-start gap-2.5 border-b border-ink-50 px-3 py-2 last:border-0">
                  <span className="grid h-6 min-w-6 place-items-center rounded-md bg-brand-50 px-1 text-xs font-extrabold text-brand-700 tabular">{l.qty}</span>
                  {l.veg !== undefined && <VegDot veg={l.veg} />}
                  <div className="min-w-0 flex-1">
                    <div className="text-[13.5px] leading-tight font-semibold">{l.name}</div>
                    {l.note && <div className="mt-0.5 text-[11.5px] text-saffron-700">{l.note}</div>}
                  </div>
                  <span className="text-[13px] font-bold text-ink-600 tabular">{inr(l.qty * l.price)}</span>
                </div>
              ))}
              <div className="flex items-center justify-between bg-ink-50/70 px-3 py-2 text-sm font-extrabold"><span>Total</span><span className="tabular">{inr(v.total)}</span></div>
            </div>
            {v.note && <div className="mt-2 flex items-start gap-1.5 rounded-xl bg-saffron-50 p-2.5 text-[12.5px] font-medium text-saffron-700"><StickyNote size={14} className="mt-0.5 shrink-0" /> {v.note}</div>}
            {now - x.at > 5 * 60_000 && <div className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-saffron-700"><AlertTriangle size={13} /> Waiting {Math.round((now - x.at) / 60_000)} minutes. The guest is watching.</div>}

            <AnimatePresence>
              {rejecting && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                  <div className="mt-3 rounded-2xl bg-ink-50 p-3 ring-1 ring-ink-100">
                    <div className="text-xs font-bold text-ink-500">Why are you rejecting it?</div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {REASONS.filter((r) => x.kind === 'online' || r !== 'Cannot deliver there').map((r) => (
                        <button key={r} onClick={() => setReason(reason === r ? '' : r)} className={cn('rounded-full px-3 py-1.5 text-xs font-bold ring-1 transition', reason === r ? 'bg-brand-900 text-white ring-brand-900' : 'bg-white text-ink-700 ring-ink-200 hover:ring-ink-300')}>{r}</button>
                      ))}
                    </div>
                    {web && <p className="mt-2 text-[11.5px] text-ink-500">The guest has paid {inr(v.paid ?? v.total)} online. Refund it from your Cashfree or Razorpay dashboard after rejecting.</p>}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </AnimatePresence>

        {/* actions */}
        <div className="grid grid-cols-[auto_1fr] gap-2 border-t border-ink-100 bg-white px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {rejecting ? (
            <>
              <Button size="lg" onClick={() => setRejecting(false)}>Back</Button>
              <Button size="lg" tone="dark" onClick={doReject}><X size={17} /> Reject order</Button>
            </>
          ) : (
            <>
              <Button size="lg" onClick={() => setRejecting(true)} disabled={busy}><X size={17} /> Reject</Button>
              <Button size="lg" tone="primary" onClick={doAccept} disabled={busy}>{busy ? <Loader2 size={17} className="animate-spin" /> : <Check size={18} />} Accept · send KOT <ChefHat size={16} /></Button>
            </>
          )}
        </div>
      </motion.div>
    </div>
  )
}
