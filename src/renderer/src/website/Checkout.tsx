import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Minus, Plus, Bike, Store, ShieldCheck, Loader2, AlertCircle, ShoppingBag, Clock, Lock } from 'lucide-react'
import { runCheckout, type Checkout as GwCheckout } from '@/lib/gatewayCheckout'
import { type SiteData, inr } from './types'
import { useCart, cartTotals, linePrice, siteApi, rememberOrder, SiteError } from './cart'
import { Sheet, Dish } from './blocks'

// Cart and checkout on a restaurant website. Online payment only: there is no cash on delivery.

type Placed = { id: string; token: string }
const GUEST_KEY = 'bz-guest'
const readGuest = () => {
  try {
    return JSON.parse(localStorage.getItem(GUEST_KEY) ?? '{}') as { name?: string; phone?: string; address?: string; landmark?: string }
  } catch {
    return {}
  }
}

export default function Checkout({ open, onClose, data, preview, hoursOpen, hoursLabel, onPlaced }: { open: boolean; onClose: () => void; data: SiteData; preview: boolean; hoursOpen: boolean; hoursLabel: string; onPlaced: (o: Placed) => void }) {
  const o = data.config.ordering
  const cart = useCart()
  const [mode, setMode] = useState<'delivery' | 'pickup'>(o.delivery ? 'delivery' : 'pickup')
  const [g, setG] = useState(readGuest)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => {
    if (!o.delivery && mode === 'delivery') setMode('pickup')
    if (!o.pickup && mode === 'pickup' && o.delivery) setMode('delivery')
  }, [o.delivery, o.pickup, mode])
  useEffect(() => setErr(''), [open])

  const t = cartTotals(data.menu, cart.lines, { gstRate: data.outlet?.gstRate ?? 5, mode, deliveryFee: o.deliveryFee, freeAbove: o.freeDeliveryAbove })
  const short = o.minOrder && t.subtotal < o.minOrder ? o.minOrder - t.subtotal : 0
  const phoneOk = /^[6-9]\d{9}$/.test((g.phone ?? '').replace(/\D/g, '').slice(-10))
  const formOk = (g.name ?? '').trim().length >= 2 && phoneOk && (mode === 'pickup' || (g.address ?? '').trim().length >= 8)
  const set = (k: keyof typeof g, v: string) => setG((x) => ({ ...x, [k]: v }))

  const pay = async () => {
    if (preview) return
    setBusy(true)
    setErr('')
    try {
      localStorage.setItem(GUEST_KEY, JSON.stringify(g))
    } catch {
      /* ignore */
    }
    try {
      const res = await siteApi<{ orderId: string; code: string; token: string; total: number; checkout: GwCheckout }>('POST', '/api/site/order', {
        slug: data.slug, mode, note,
        items: cart.lines.map((l) => ({ id: l.id, variant: l.variant, addOns: l.addOns, qty: l.qty, note: l.note })),
        customer: { name: g.name ?? '', phone: g.phone ?? '', address: g.address ?? '', landmark: g.landmark ?? '' }
      })
      rememberOrder(data.slug, { id: res.orderId, token: res.token, code: res.code, total: res.total, at: Date.now() })
      const r = await runCheckout(
        async () => res.checkout,
        (c, extra) => siteApi('POST', `/api/site/order/${res.orderId}/verify`, { token: res.token, payId: c.payId, ...extra })
      )
      if (r.status === 'cancelled') {
        setErr('Payment was not completed, so the order was not placed. You can try again.')
        return
      }
      cart.clear()
      onPlaced({ id: res.orderId, token: res.token })
    } catch (e) {
      setErr(e instanceof SiteError || e instanceof Error ? e.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} onClose={() => !busy && onClose()} preview={preview} wide>
      <div className="flex items-center gap-2 pr-10">
        <ShoppingBag size={20} style={{ color: 'var(--bz-p)' }} />
        <h3 className="bz-h text-2xl font-semibold">Your order</h3>
      </div>

      {!cart.lines.length ? (
        <div className="bz-muted py-12 text-center">Your cart is empty. Add something tasty from the menu.</div>
      ) : (
        <>
          {/* items */}
          <div className="mt-4 divide-y" style={{ borderColor: 'var(--bz-line)' }}>
            <AnimatePresence initial={false}>
              {cart.lines.map((l) => {
                const p = linePrice(data.menu, l)
                if (!p) return null
                return (
                  <motion.div key={l.key} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="flex items-center gap-3 overflow-hidden py-3" style={{ borderColor: 'var(--bz-line)' }}>
                    <div className="size-14 shrink-0 overflow-hidden" style={{ borderRadius: 'var(--bz-r-sm)' }}><Dish m={p.item} /></div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5"><span className="bz-veg" data-veg={p.item.veg} /><span className="truncate text-sm font-semibold">{p.item.name}</span></div>
                      <div className="bz-muted truncate text-xs">{[p.variant?.name, ...p.addOns.map((a) => `+ ${a.name}`), l.note].filter(Boolean).join(' · ') || inr(p.unit)}</div>
                      <div className="mt-0.5 text-sm font-bold">{inr(p.amount)}</div>
                    </div>
                    <div className="inline-flex h-9 items-center rounded-full" style={{ boxShadow: 'inset 0 0 0 1.5px var(--bz-line)' }}>
                      <button onClick={() => cart.setQty(l.key, l.qty - 1)} className="grid size-9 place-items-center" aria-label="Less"><Minus size={14} /></button>
                      <span className="w-5 text-center text-sm font-bold">{l.qty}</span>
                      <button onClick={() => cart.setQty(l.key, l.qty + 1)} className="grid size-9 place-items-center" aria-label="More"><Plus size={14} /></button>
                    </div>
                  </motion.div>
                )
              })}
            </AnimatePresence>
          </div>

          {/* delivery or pickup */}
          {o.delivery && o.pickup && (
            <div className="mt-4 grid grid-cols-2 gap-2 rounded-2xl p-1" style={{ background: 'var(--bz-soft)' }}>
              {([['delivery', 'Delivery', Bike], ['pickup', 'Pickup', Store]] as const).map(([v, label, Icon]) => (
                <button key={v} onClick={() => setMode(v)} className="relative flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-bold">
                  {mode === v && <motion.span layoutId="bz-mode" className="absolute inset-0 rounded-xl shadow" style={{ background: 'var(--bz-bg)' }} transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
                  <span className="relative flex items-center gap-2"><Icon size={16} /> {label}</span>
                </button>
              ))}
            </div>
          )}
          <p className="bz-muted mt-2 flex items-center gap-1.5 text-xs"><Clock size={13} /> {mode === 'delivery' ? `Usually delivered in about ${o.prepMins + 20} minutes${o.area ? ` · We deliver to ${o.area}` : ''}` : `Ready for pickup in about ${o.prepMins} minutes`}</p>

          {/* guest details */}
          <div className="mt-4 grid gap-2.5 @md:grid-cols-2">
            <input value={g.name ?? ''} onChange={(e) => set('name', e.target.value.slice(0, 80))} placeholder="Your name" autoComplete="name" className="bz-input" />
            <input value={g.phone ?? ''} onChange={(e) => set('phone', e.target.value.replace(/[^\d+ ]/g, '').slice(0, 14))} placeholder="Mobile number" inputMode="tel" autoComplete="tel" className="bz-input" />
            {mode === 'delivery' && (
              <>
                <textarea value={g.address ?? ''} onChange={(e) => set('address', e.target.value.slice(0, 400))} rows={2} placeholder="Full address: house, street, area" autoComplete="street-address" className="bz-input @md:col-span-2" />
                <input value={g.landmark ?? ''} onChange={(e) => set('landmark', e.target.value.slice(0, 120))} placeholder="Landmark (optional)" className="bz-input @md:col-span-2" />
              </>
            )}
            <input value={note} onChange={(e) => setNote(e.target.value.slice(0, 300))} placeholder="Note for the restaurant (optional)" className="bz-input @md:col-span-2" />
          </div>

          {/* bill */}
          <div className="bz-card mt-4 space-y-1.5 p-4 text-sm">
            <Row label="Item total" value={inr(t.subtotal)} />
            {mode === 'delivery' && <Row label={o.freeDeliveryAbove && t.fee === 0 && o.deliveryFee ? 'Delivery (free above ' + inr(o.freeDeliveryAbove) + ')' : 'Delivery charge'} value={t.fee ? inr(t.fee) : 'Free'} />}
            <Row label={`GST (${data.outlet?.gstRate ?? 5}%)`} value={`₹${t.gst.toFixed(2)}`} />
            <div className="mt-2 flex justify-between border-t pt-2 text-base font-bold" style={{ borderColor: 'var(--bz-line)' }}><span>To pay</span><span>{inr(t.total)}</span></div>
          </div>

          {mode === 'delivery' && o.freeDeliveryAbove > 0 && t.fee > 0 && <p className="mt-2 text-xs font-semibold" style={{ color: 'var(--bz-p)' }}>Add {inr(o.freeDeliveryAbove - t.subtotal)} more for free delivery.</p>}
          {short > 0 && <Notice>The minimum order is {inr(o.minOrder)}. Add {inr(short)} more.</Notice>}
          {!hoursOpen && <Notice>We are not taking online orders right now ({hoursLabel.toLowerCase()}). You can order then.</Notice>}
          {!data.ordering.available && <Notice>{data.ordering.reason === 'paused' && data.ordering.pausedUntil ? `Online orders are paused for a short while. Back at ${new Date(data.ordering.pausedUntil).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}.` : 'Online ordering is paused right now.'}</Notice>}
          {err && <Notice>{err}</Notice>}

          <button onClick={pay} disabled={preview || busy || !formOk || short > 0 || !hoursOpen || !data.ordering.available || t.total < 1} className="bz-btn bz-btn-p mt-4 h-14 w-full text-base">
            {busy ? <Loader2 size={18} className="animate-spin" /> : <Lock size={17} />} {preview ? 'Payment works on the live website' : `Pay ${inr(t.total)} securely`}
          </button>
          <p className="bz-faint mt-2 flex items-center justify-center gap-1.5 text-center text-xs"><ShieldCheck size={13} /> UPI, cards, wallets and netbanking. Online payment only, no cash on delivery.</p>
        </>
      )}
    </Sheet>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between"><span className="bz-muted">{label}</span><span className="font-semibold">{value}</span></div>
  )
}
function Notice({ children }: { children: React.ReactNode }) {
  return <div className="mt-3 flex items-start gap-2 rounded-xl p-3 text-sm font-semibold" style={{ background: 'var(--bz-soft-a)' }}><AlertCircle size={16} className="mt-0.5 shrink-0" />{children}</div>
}
