import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { X, Loader2, Receipt, ChevronRight, ShoppingBag, Bike, Store, Check, AlertCircle, PartyPopper, Flame, ChefHat } from 'lucide-react'
import { type SiteData, inr } from './types'
import { siteApi, myOrders } from './cart'

// "My orders" on a restaurant website: every order this phone or browser placed here, newest first, with where
// each one has got to. Running orders refresh by themselves and open the live tracking page.

export type MineOrder = {
  id: string; code: string; mode: 'delivery' | 'pickup'; total: number
  payment: 'awaiting_payment' | 'paid' | 'failed'; kitchen: string | null; createdAt: string; updatedAt: string
  items: { name: string; qty: number }[]
}

export const isRunning = (o: MineOrder) => o.payment === 'paid' && !['delivered', 'rejected', 'cancelled'].includes(o.kitchen ?? '')

export function orderState(o: MineOrder) {
  const pickup = o.mode === 'pickup'
  const k = o.kitchen ?? 'new'
  if (o.payment === 'failed' || (o.payment === 'awaiting_payment' && Date.now() - new Date(o.createdAt).getTime() > 30 * 60_000)) return { label: 'Payment not completed', step: -1, bad: true, icon: AlertCircle }
  if (o.payment === 'awaiting_payment') return { label: 'Confirming payment', step: 0, bad: false, icon: Loader2 }
  if (k === 'rejected' || k === 'cancelled') return { label: 'Not accepted · refund on the way', step: -1, bad: true, icon: AlertCircle }
  if (k === 'delivered') return { label: pickup ? 'Picked up' : 'Delivered', step: 4, bad: false, icon: PartyPopper }
  if (k === 'dispatched') return { label: 'Out for delivery', step: 3, bad: false, icon: Bike }
  if (k === 'ready') return { label: pickup ? 'Ready for pickup' : 'Packed, leaving soon', step: 3, bad: false, icon: ChefHat }
  if (k === 'preparing') return { label: 'Being prepared', step: 2, bad: false, icon: Flame }
  if (k === 'accepted') return { label: 'Accepted', step: 1, bad: false, icon: Check }
  return { label: 'Waiting for the restaurant', step: 0, bad: false, icon: Loader2 }
}

/** Loads this browser's orders on this site; keeps refreshing while one of them is still running. */
export function useMyOrders(slug: string, enabled: boolean) {
  const [orders, setOrders] = useState<MineOrder[] | null>(null)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!enabled) return
    const mine = myOrders(slug)
    if (!mine.length) return void setOrders([])
    let stop = false
    let timer: ReturnType<typeof setTimeout>
    const load = async () => {
      try {
        const r = await siteApi<{ orders: MineOrder[] }>('POST', '/api/site/orders/mine', { slug, orders: mine.map((m) => ({ id: m.id, token: m.token })) })
        if (stop) return
        setOrders(r.orders)
        if (r.orders.some((o) => isRunning(o) || o.payment === 'awaiting_payment')) timer = setTimeout(load, 15_000)
      } catch {
        if (!stop) timer = setTimeout(load, 30_000)
      }
    }
    void load()
    return () => ((stop = true), clearTimeout(timer))
  }, [slug, enabled, tick])
  return { orders, reload: () => setTick((t) => t + 1) }
}

export default function MyOrders({ data, onClose, onTrack }: { data: SiteData; onClose: () => void; onTrack: (id: string) => void }) {
  const { orders } = useMyOrders(data.slug, true)
  const name = data.config.name || data.restaurant.name
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[70] overflow-y-auto" style={{ background: 'var(--bz-bg)' }}>
      <div className="mx-auto max-w-xl px-4 pt-6 pb-16">
        <div className="flex items-center justify-between">
          <div className="bz-h text-xl font-semibold">{name}</div>
          <button onClick={onClose} className="grid size-10 place-items-center rounded-full" style={{ boxShadow: 'inset 0 0 0 1px var(--bz-line)' }} aria-label="Close"><X size={18} /></button>
        </div>
        <h1 className="bz-h mt-8 text-[2rem] font-semibold">My orders</h1>
        <p className="bz-muted mt-1 text-sm">Orders placed from this phone or browser. Tap one to see it live.</p>

        {!orders ? (
          <div className="grid h-48 place-items-center"><Loader2 className="animate-spin" style={{ color: 'var(--bz-p)' }} /></div>
        ) : !orders.length ? (
          <div className="bz-card mt-6 p-8 text-center">
            <div className="mx-auto grid size-16 place-items-center rounded-full" style={{ background: 'var(--bz-soft)', color: 'var(--bz-p)' }}><Receipt size={28} /></div>
            <div className="mt-4 font-semibold">No orders yet</div>
            <p className="bz-muted mx-auto mt-1 max-w-xs text-sm">Your orders from this website show up here, with live updates from the kitchen.</p>
            <button onClick={onClose} className="bz-btn bz-btn-p mt-5"><ShoppingBag size={16} /> See the menu</button>
          </div>
        ) : (
          <ul className="mt-6 space-y-3">
            {orders.map((o, i) => {
              const st = orderState(o)
              const running = isRunning(o)
              return (
                <motion.li key={o.id} initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: i * 0.04 }}>
                  <button onClick={() => onTrack(o.id)} className="bz-card flex w-full items-start gap-3 p-4 text-left transition-transform active:scale-[0.99]">
                    <span className="grid size-11 shrink-0 place-items-center rounded-full" style={{ background: st.bad ? 'var(--bz-soft-a)' : 'var(--bz-soft)', color: st.bad ? 'var(--bz-a)' : 'var(--bz-p)' }}>
                      {o.mode === 'pickup' ? <Store size={18} /> : <Bike size={18} />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-sm font-bold">#{o.code}</span>
                        <span className="text-sm font-bold">{inr(o.total)}</span>
                      </div>
                      <div className="bz-muted mt-0.5 truncate text-sm">{o.items.map((x) => `${x.qty} × ${x.name}`).join(', ')}</div>
                      <div className="mt-2 flex items-center gap-1.5 text-xs font-semibold" style={{ color: st.bad ? 'var(--bz-a)' : running ? 'var(--bz-p)' : undefined }}>
                        {running && <span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full opacity-60" style={{ background: 'var(--bz-p)' }} /><span className="relative inline-flex size-2 rounded-full" style={{ background: 'var(--bz-p)' }} /></span>}
                        {st.label}
                        <span className="bz-faint ml-auto shrink-0 pl-2 font-normal whitespace-nowrap">{new Date(o.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>
                      </div>
                      {running && (
                        <div className="mt-2 flex gap-1">
                          {Array.from({ length: 4 }, (_, s) => (
                            <span key={s} className="h-1 flex-1 rounded-full" style={{ background: s < st.step ? 'var(--bz-p)' : 'var(--bz-line)' }} />
                          ))}
                        </div>
                      )}
                    </div>
                    <ChevronRight size={18} className="bz-faint mt-3 shrink-0" />
                  </button>
                </motion.li>
              )
            })}
          </ul>
        )}
        <button onClick={onClose} className="bz-btn bz-btn-o mt-6 w-full">Back to the menu</button>
      </div>
    </motion.div>
  )
}
