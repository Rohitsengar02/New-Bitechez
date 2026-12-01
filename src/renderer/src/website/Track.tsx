import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { X, Check, Phone, Loader2, ChefHat, Bike, PartyPopper, Store, Receipt, AlertCircle, CreditCard, Flame } from 'lucide-react'
import { type SiteData, inr } from './types'
import { siteApi } from './cart'

// Live status of a website order: paid, accepted, cooking, ready, out for delivery, delivered.
// The restaurant moves it along from the POS. The server pushes each change to this page the moment it happens
// (Server-Sent Events); if that connection is not possible, the page checks every few seconds instead.

type OrderView = {
  id: string; code: string; mode: 'delivery' | 'pickup'; name: string
  items: { name: string; variant?: string; addOns: string[]; qty: number; amount: number }[]
  subtotal: number; deliveryFee: number; gst: number; total: number
  payment: 'awaiting_payment' | 'paid' | 'failed'; kitchen: string | null; createdAt: string
}

export default function Track({ id, token, data, phone, onClose, onAll }: { id: string; token: string; data: SiteData; phone: string; onClose: () => void; onAll?: () => void }) {
  const [o, setO] = useState<OrderView | null>(null)
  const [err, setErr] = useState('')
  const [live, setLive] = useState(false)
  useEffect(() => {
    let stop = false
    let timer: ReturnType<typeof setTimeout>
    let es: EventSource | null = null
    const finished = (r: OrderView) => r.payment === 'failed' || ['delivered', 'rejected', 'cancelled'].includes(r.kitchen ?? '')
    const load = async () => {
      try {
        const r = await siteApi<OrderView>('GET', `/api/site/order/${id}?t=${encodeURIComponent(token)}`)
        if (stop) return
        setO(r)
        setErr('')
        // While the live connection is up, a slow check is only a safety net (and settles a payment the guest closed early).
        if (!finished(r)) timer = setTimeout(load, r.payment === 'awaiting_payment' ? 4000 : es && es.readyState === 1 ? 30000 : 6000)
      } catch (e) {
        if (stop) return
        setErr((e as Error).message)
        timer = setTimeout(load, 10000)
      }
    }
    void load()
    if (typeof EventSource !== 'undefined') {
      es = new EventSource(`/api/site/order/${id}/live?t=${encodeURIComponent(token)}`)
      es.addEventListener('order', (ev) => {
        try {
          const r = JSON.parse((ev as MessageEvent).data) as OrderView
          setO(r)
          setErr('')
          setLive(true)
          if (finished(r)) es?.close()
        } catch {
          /* ignore */
        }
      })
      es.onerror = () => setLive(false)
    }
    return () => ((stop = true), clearTimeout(timer), es?.close())
  }, [id, token])

  const pickup = o?.mode === 'pickup'
  const k = o?.kitchen ?? null
  const failed = o?.payment === 'failed'
  const rejected = k === 'rejected' || k === 'cancelled'
  const steps = [
    { key: 'paid', label: 'Payment received', icon: CreditCard },
    { key: 'accepted', label: 'Restaurant accepted', icon: Check },
    { key: 'preparing', label: 'Being prepared', icon: Flame },
    { key: 'ready', label: pickup ? 'Ready for pickup' : 'Packed and ready', icon: ChefHat },
    ...(pickup ? [] : [{ key: 'dispatched', label: 'Out for delivery', icon: Bike }]),
    { key: 'delivered', label: pickup ? 'Picked up' : 'Delivered', icon: PartyPopper }
  ]
  const rank: Record<string, number> = { new: 0, accepted: 1, preparing: 2, ready: 3, dispatched: pickup ? 3 : 4, delivered: pickup ? 4 : 5 }
  const at = !o || o.payment !== 'paid' ? -1 : rank[k ?? 'new'] ?? 0
  const headline = !o ? 'Loading your order…' : failed ? 'Payment failed' : o.payment === 'awaiting_payment' ? 'Confirming your payment…' : rejected ? 'Order could not be accepted' : k === 'delivered' ? (pickup ? 'Enjoy your meal!' : 'Delivered. Enjoy!') : k === 'dispatched' ? 'On the way to you' : k === 'ready' ? (pickup ? 'Ready! Come pick it up' : 'Packed, leaving soon') : k === 'preparing' ? 'Being prepared' : k === 'accepted' ? 'Order accepted' : 'Order placed!'
  const sub = !o ? '' : failed ? 'No money was taken, or it will be returned by your bank automatically.' : o.payment === 'awaiting_payment' ? 'This takes a few seconds. Please keep this page open.' : rejected ? 'Sorry, the restaurant could not take this order. Your payment will be refunded to the same account. Call us if you need help.' : !k || k === 'new' ? 'Waiting for the restaurant to accept it.' : `${data.config.name || data.restaurant.name} is on it.`

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[70] overflow-y-auto" style={{ background: 'var(--bz-bg)' }}>
      <div className="mx-auto max-w-xl px-4 pt-6 pb-16">
        <div className="flex items-center justify-between">
          <div className="bz-h text-xl font-semibold">{data.config.name || data.restaurant.name}</div>
          <button onClick={onClose} className="grid size-10 place-items-center rounded-full" style={{ boxShadow: 'inset 0 0 0 1px var(--bz-line)' }} aria-label="Close"><X size={18} /></button>
        </div>

        <motion.div initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.5 }} className="mt-8 text-center">
          <div className="mx-auto grid size-20 place-items-center rounded-full" style={{ background: failed || rejected ? 'var(--bz-soft-a)' : 'var(--bz-soft)', color: failed || rejected ? 'var(--bz-a)' : 'var(--bz-p)' }}>
            {!o || o.payment === 'awaiting_payment' ? <Loader2 size={34} className="animate-spin" /> : failed || rejected ? <AlertCircle size={36} /> : pickup ? <Store size={34} /> : k === 'dispatched' ? <Bike size={36} /> : <Check size={38} strokeWidth={3} />}
          </div>
          <h1 className="bz-h mt-5 text-[2rem] font-semibold">{headline}</h1>
          <p className="bz-muted mx-auto mt-2 max-w-sm">{sub}</p>
          {o && <div className="mt-4 inline-flex items-center gap-2 rounded-full px-4 py-1.5 font-mono text-sm font-bold" style={{ background: 'var(--bz-soft)' }}><Receipt size={14} /> Order {o.code}</div>}
          {o && live && o.payment === 'paid' && !rejected && k !== 'delivered' && (
            <div className="bz-muted mt-2 flex items-center justify-center gap-1.5 text-xs"><span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full opacity-60" style={{ background: 'var(--bz-p)' }} /><span className="relative inline-flex size-2 rounded-full" style={{ background: 'var(--bz-p)' }} /></span> Live updates on</div>
          )}
        </motion.div>

        {o && !failed && !rejected && o.payment === 'paid' && (
          <ol className="bz-card mt-8 p-5">
            {steps.map((s, i) => {
              const done = i <= at
              const now = i === at + 1
              return (
                <li key={s.key} className="relative flex gap-4 pb-6 last:pb-0">
                  {i < steps.length - 1 && <span className="absolute top-9 left-[17px] h-[calc(100%-2.25rem)] w-0.5" style={{ background: i < at ? 'var(--bz-p)' : 'var(--bz-line)' }} />}
                  <motion.span initial={false} animate={{ scale: done ? 1 : 0.92 }} className="relative grid size-9 shrink-0 place-items-center rounded-full" style={{ background: done ? 'var(--bz-p)' : 'var(--bz-card)', color: done ? 'var(--bz-p-fg)' : 'var(--bz-faint)', boxShadow: done ? undefined : 'inset 0 0 0 1.5px var(--bz-line)' }}>
                    {now ? <Loader2 size={16} className="animate-spin" style={{ color: 'var(--bz-p)' }} /> : <s.icon size={16} />}
                  </motion.span>
                  <div className={`pt-1.5 text-sm font-semibold ${done || now ? '' : 'bz-faint'}`}>{s.label}</div>
                </li>
              )
            })}
          </ol>
        )}

        {o && (
          <div className="bz-card mt-4 p-5 text-sm">
            <div className="mb-2 font-bold">{pickup ? 'Pickup' : 'Delivery'} order for {o.name}</div>
            {o.items.map((l, i) => (
              <div key={i} className="flex justify-between gap-3 py-1"><span className="bz-muted">{l.qty} × {l.name}{l.variant ? ` (${l.variant})` : ''}{l.addOns?.length ? ` + ${l.addOns.join(', ')}` : ''}</span><span>{inr(l.amount)}</span></div>
            ))}
            <div className="mt-2 space-y-1 border-t pt-2" style={{ borderColor: 'var(--bz-line)' }}>
              {o.deliveryFee > 0 && <div className="flex justify-between"><span className="bz-muted">Delivery</span><span>{inr(o.deliveryFee)}</span></div>}
              <div className="flex justify-between"><span className="bz-muted">GST</span><span>₹{o.gst.toFixed(2)}</span></div>
              <div className="flex justify-between text-base font-bold"><span>{o.payment === 'paid' ? 'Paid online' : 'Total'}</span><span>{inr(o.total)}</span></div>
            </div>
          </div>
        )}
        {err && <p className="bz-muted mt-3 text-center text-sm">{err}</p>}
        {phone && <a href={`tel:${phone.replace(/[^\d+]/g, '')}`} className="bz-btn bz-btn-o mt-6 w-full"><Phone size={16} /> Call the restaurant</a>}
        <button onClick={onClose} className="bz-btn bz-btn-p mt-3 w-full">Back to the menu</button>
        {onAll && <button onClick={onAll} className="bz-muted mt-4 flex w-full items-center justify-center gap-1.5 text-sm font-semibold underline-offset-4 hover:underline"><Receipt size={14} /> All my orders</button>}
      </div>
    </motion.div>
  )
}
