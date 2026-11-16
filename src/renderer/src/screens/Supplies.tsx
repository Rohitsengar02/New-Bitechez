import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { PackageOpen, Search, ShoppingCart, Plus, Minus, Trash2, Truck, Loader2, CheckCircle2, ClipboardList, X, CreditCard, Banknote, RefreshCw, Package, Box, Printer, Sparkles, ChefHat, Droplets, Coffee, ShieldCheck } from 'lucide-react'
import { useAccount } from '@/store/account'
import { useOps } from '@/store/ops'
import { usePos } from '@/store/pos'
import { api, ApiError } from '@/lib/api'
import { mediaSrc } from '@/lib/media'
import { cloudOutletId } from '@/lib/cloud'
import { openCashfree } from '@/components/Cloud'
import { Page, Button, Badge, Drawer, Empty, Field, Segmented, inputCls, spring } from '@/components/ui'
import { inr, cn, ago } from '@/lib/format'

// Order supplies from BiteChez: products, categories, pack sizes and limits are set by the BiteChez admin.

type Product = { id: string; categoryId: string | null; name: string; description: string; unit: string; price: number; mrp: number | null; gstPct: number; image: string | null; minQty: number; maxQty: number; step: number; stock: number | null; featured: boolean }
type Category = { id: string; name: string; icon: string }
type Catalog = { categories: Category[]; products: Product[]; delivery: { fee: number; freeAbove: number }; cod: boolean; online: boolean; note: string }
type Order = { id: string; no: number; items: { name: string; qty: number; unit: string; amount: number }[]; total: number; status: string; payment_method: string; payment_status: string; tracking: string; created_at: string; history: { at: string; status: string; note: string }[] }

export const storeIcons: Record<string, typeof Package> = { package: Package, box: Box, printer: Printer, sparkles: Sparkles, chef: ChefHat, clean: Droplets, coffee: Coffee }
const steps = ['placed', 'confirmed', 'packed', 'shipped', 'delivered'] as const
const statusTone: Record<string, 'green' | 'amber' | 'blue' | 'gray' | 'violet'> = { placed: 'amber', confirmed: 'blue', packed: 'violet', shipped: 'blue', delivered: 'green', cancelled: 'gray' }

const firstQty = (p: Product) => p.minQty
const nextQty = (p: Product, q: number, dir: 1 | -1) => {
  const n = q + dir * p.step
  if (n < p.minQty) return 0
  return Math.min(p.maxQty, p.stock ?? Infinity, n)
}

export default function Supplies() {
  const account = useAccount((s) => s.account)
  const outlet = useOps((s) => s.outlet)
  const toast = usePos((s) => s.toast)
  const [cat, setCat] = useState<Catalog | null>(null)
  const [err, setErr] = useState('')
  const [view, setView] = useState<'shop' | 'orders'>('shop')
  const [c, setC] = useState('all')
  const [q, setQ] = useState('')
  const [cart, setCart] = useState<Record<string, number>>(() => {
    try {
      return JSON.parse(localStorage.getItem('bitechez-supplies-cart') ?? '{}')
    } catch {
      return {}
    }
  })
  const [open, setOpen] = useState(false)
  const [orders, setOrders] = useState<Order[] | null>(null)
  const [done, setDone] = useState<{ no: number; total: number; paid?: boolean } | null>(null)

  useEffect(() => {
    try {
      localStorage.setItem('bitechez-supplies-cart', JSON.stringify(cart))
    } catch {
      /* ignore */
    }
  }, [cart])
  const load = () => {
    if (!account) return
    api<Catalog>('GET', '/api/store/catalog', { token: account.token }).then((x) => (setCat(x), setErr(''))).catch((e) => setErr(e.message))
    api<Order[]>('GET', '/api/store/orders', { token: account.token }).then(setOrders).catch(() => {})
  }
  useEffect(load, [account]) // eslint-disable-line react-hooks/exhaustive-deps

  const products = useMemo(() => (cat?.products ?? []).filter((p) => (c === 'all' || p.categoryId === c) && (!q || (p.name + p.description).toLowerCase().includes(q.toLowerCase()))), [cat, c, q])
  const lines = useMemo(() => (cat?.products ?? []).filter((p) => cart[p.id]).map((p) => ({ p, qty: cart[p.id] })), [cat, cart])
  const subtotal = lines.reduce((a, l) => a + l.p.price * l.qty, 0)
  const gst = lines.reduce((a, l) => a + Math.round((l.p.price * l.qty * l.p.gstPct) / 100), 0)
  const delivery = !cat || !lines.length ? 0 : cat.delivery.freeAbove && subtotal >= cat.delivery.freeAbove ? 0 : cat.delivery.fee
  const count = lines.length
  const set = (p: Product, qty: number) => setCart((x) => {
    const n = { ...x }
    if (qty > 0) n[p.id] = qty
    else delete n[p.id]
    return n
  })

  if (!account)
    return (
      <Page title="Order supplies">
        <div className="card"><Empty icon={<PackageOpen size={26} />} title="Sign in to order supplies" body="The BiteChez supplies store is part of your BiteChez account." /></div>
      </Page>
    )

  return (
    <Page
      title="Order supplies"
      toolbar={<Segmented id="sup-view" value={view} onChange={setView} options={[{ value: 'shop', label: <><PackageOpen size={14} /> Shop</> }, { value: 'orders', label: <><ClipboardList size={14} /> My orders</>, count: orders?.filter((o) => !['delivered', 'cancelled'].includes(o.status)).length || undefined }]} />}
      actions={
        <Button tone="primary" onClick={() => setOpen(true)} className="relative">
          <ShoppingCart size={16} /> Cart
          <AnimatePresence>{count > 0 && <motion.span key={count} initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={spring} className="grid h-5 min-w-5 place-items-center rounded-full bg-saffron-400 px-1 text-[11px] font-extrabold text-ink-900">{count}</motion.span>}</AnimatePresence>
        </Button>
      }
    >
      {view === 'shop' && (
        <>
          <div className="relative mb-4 overflow-hidden rounded-3xl bg-gradient-to-br from-brand-600 via-brand-700 to-brand-900 p-5 text-white sm:p-6">
            <div className="pointer-events-none absolute -top-12 -right-10 size-52 rounded-full border-[28px] border-white/10" />
            <div className="pointer-events-none absolute -bottom-20 left-1/3 size-48 rounded-full bg-saffron-400/20 blur-2xl" />
            <div className="relative flex flex-wrap items-center gap-4">
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold tracking-wider text-white/60 uppercase">BiteChez supplies</div>
                <div className="mt-1 text-2xl font-extrabold tracking-tight">Everything your counter and kitchen need</div>
                <div className="mt-1 text-sm text-white/75">{cat?.delivery.freeAbove ? `Free delivery above ${inr(cat.delivery.freeAbove)}` : 'Delivered to your outlet'} · GST invoice with every order{cat?.note ? ` · ${cat.note}` : ''}</div>
              </div>
              <div className="relative w-full sm:w-64">
                <Search size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-400" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search supplies" className={cn(inputCls, 'h-11 pl-9 text-ink-900')} />
              </div>
            </div>
          </div>

          {cat && cat.categories.length > 0 && (
            <div className="no-scrollbar mb-4 flex gap-2 overflow-x-auto pb-1">
              {[{ id: 'all', name: 'All', icon: 'sparkles' }, ...cat.categories].map((x) => {
                const I = storeIcons[x.icon] ?? Package
                return (
                  <button key={x.id} onClick={() => setC(x.id)} className={cn('flex shrink-0 items-center gap-2 rounded-2xl px-3.5 py-2 text-sm font-bold ring-1 transition', c === x.id ? 'bg-brand-500 text-white ring-brand-500 shadow-(--shadow-glow)' : 'bg-white text-ink-600 ring-ink-200 hover:ring-ink-300')}>
                    <I size={16} /> {x.name}
                  </button>
                )
              })}
            </div>
          )}

          {err && !cat && <div className="card p-6 text-center text-sm text-ink-500">{err} <button onClick={load} className="font-bold text-brand-600">Try again</button></div>}
          {!cat && !err && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-72 animate-pulse rounded-3xl bg-ink-100" />)}</div>}
          {cat && products.length === 0 && <div className="card"><Empty icon={<PackageOpen size={26} />} title={cat.products.length ? 'Nothing matches' : 'The store opens soon'} body={cat.products.length ? 'Try another search or category.' : 'BiteChez is adding products. Check back shortly.'} /></div>}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {products.map((p, i) => {
              const qty = cart[p.id] ?? 0
              const out = p.stock !== null && p.stock < p.minQty
              const off = p.mrp && p.mrp > p.price ? Math.round(((p.mrp - p.price) / p.mrp) * 100) : 0
              return (
                <motion.div key={p.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.03, 0.3) }} className="card group flex flex-col overflow-hidden">
                  <div className="relative aspect-[4/3] overflow-hidden bg-gradient-to-br from-brand-50 to-saffron-50">
                    {p.image ? <img src={mediaSrc(p.image)} alt={p.name} loading="lazy" className="size-full object-cover transition-transform duration-500 group-hover:scale-105" /> : <div className="grid size-full place-items-center text-brand-300"><Package size={56} strokeWidth={1.4} /></div>}
                    <div className="absolute top-2.5 left-2.5 flex gap-1.5">
                      {p.featured && <Badge tone="amber">Popular</Badge>}
                      {off > 0 && <Badge tone="green">{off}% off</Badge>}
                    </div>
                  </div>
                  <div className="flex flex-1 flex-col p-3.5">
                    <div className="line-clamp-2 font-bold leading-snug">{p.name}</div>
                    {p.description && <div className="mt-0.5 line-clamp-2 text-xs text-ink-500">{p.description}</div>}
                    <div className="mt-2 flex items-baseline gap-1.5">
                      <span className="text-lg font-extrabold tabular">{inr(p.price)}</span>
                      <span className="text-xs text-ink-400">/ {p.unit}</span>
                      {off > 0 && <span className="text-xs text-ink-400 line-through">{inr(p.mrp!)}</span>}
                    </div>
                    <div className="text-[11px] text-ink-400">+{p.gstPct}% GST · {p.minQty > 1 ? `Min ${p.minQty}` : 'From 1'}{p.step > 1 ? `, packs of ${p.step}` : ''} · Max {p.maxQty}</div>
                    <div className="mt-auto pt-3">
                      {out ? (
                        <div className="rounded-xl bg-ink-50 py-2.5 text-center text-sm font-bold text-ink-400">Out of stock</div>
                      ) : qty ? (
                        <div className="flex items-center justify-between rounded-xl bg-brand-50 p-1 ring-1 ring-brand-200">
                          <button onClick={() => set(p, nextQty(p, qty, -1))} className="grid size-9 place-items-center rounded-lg text-brand-700 hover:bg-white" aria-label="Less">{qty - p.step < p.minQty ? <Trash2 size={15} /> : <Minus size={16} />}</button>
                          <span className="text-sm font-extrabold tabular">{qty} {p.unit}{qty > 1 && !p.unit.endsWith('s') ? 's' : ''}</span>
                          <button disabled={qty >= Math.min(p.maxQty, p.stock ?? Infinity)} onClick={() => set(p, nextQty(p, qty, 1))} className="grid size-9 place-items-center rounded-lg text-brand-700 hover:bg-white disabled:opacity-30" aria-label="More"><Plus size={16} /></button>
                        </div>
                      ) : (
                        <Button tone="soft" className="w-full" onClick={() => set(p, firstQty(p))}><Plus size={15} /> Add {p.minQty > 1 ? `${p.minQty} ${p.unit}s` : ''}</Button>
                      )}
                    </div>
                  </div>
                </motion.div>
              )
            })}
          </div>
        </>
      )}

      {view === 'orders' && (
        <div className="space-y-3">
          <div className="flex justify-end"><Button size="sm" onClick={load}><RefreshCw size={14} /> Refresh</Button></div>
          {!orders?.length && <div className="card"><Empty icon={<ClipboardList size={26} />} title="No orders yet" body="Your supplies orders and their delivery status show here." action={<Button tone="primary" onClick={() => setView('shop')}>Start shopping</Button>} /></div>}
          {orders?.map((o) => {
            const idx = steps.indexOf(o.status as (typeof steps)[number])
            return (
              <div key={o.id} className="card p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-extrabold">Order #{o.no}</span>
                  <Badge tone={statusTone[o.status] ?? 'gray'}>{o.status[0].toUpperCase() + o.status.slice(1)}</Badge>
                  <Badge tone={o.payment_status === 'paid' ? 'green' : 'gray'}>{o.payment_method === 'cod' ? 'Pay on delivery' : 'Online'}{o.payment_status === 'paid' ? ' · paid' : ''}</Badge>
                  <span className="ml-auto text-xs text-ink-400">{ago(new Date(o.created_at).getTime())}</span>
                </div>
                {o.status !== 'cancelled' && (
                  <div className="mt-3 grid grid-cols-5 gap-1">
                    {steps.map((s, i) => (
                      <div key={s} className="text-center">
                        <div className={cn('h-1.5 rounded-full', i <= idx ? 'bg-brand-500' : 'bg-ink-100')} />
                        <div className={cn('mt-1 text-[10px] font-bold capitalize', i <= idx ? 'text-ink-700' : 'text-ink-300')}>{s}</div>
                      </div>
                    ))}
                  </div>
                )}
                <div className="mt-3 text-sm text-ink-600">{o.items.map((x) => `${x.qty} ${x.unit}${x.qty > 1 && !x.unit.endsWith('s') ? 's' : ''} ${x.name}`).join(' · ')}</div>
                <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
                  <span className="font-extrabold tabular">{inr(o.total)}</span>
                  {o.tracking && <span className="flex items-center gap-1 text-xs font-semibold text-brand-700"><Truck size={13} /> {o.tracking}</span>}
                  {o.status === 'placed' && <button onClick={() => api('POST', `/api/store/orders/${o.id}/cancel`, { token: account.token }).then(() => (toast({ title: `Order #${o.no} cancelled`, tone: 'info' }), load())).catch((e) => toast({ title: 'Could not cancel', body: e.message, tone: 'warn' }))} className="ml-auto text-xs font-bold text-ink-500 hover:text-rose-600">Cancel order</button>}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <Drawer open={open} onClose={() => setOpen(false)}>
        <Checkout
          lines={lines} subtotal={subtotal} gst={gst} delivery={delivery} cat={cat}
          defaults={{ name: account.owner.name, phone: account.owner.mobile, address: [outlet.address, account.restaurant.city, account.restaurant.pincode].filter(Boolean).join(', ') }}
          onQty={set} onClose={() => setOpen(false)}
          onPlaced={(r) => (setCart({}), setOpen(false), setDone(r), load())}
        />
      </Drawer>

      <AnimatePresence>
        {done && (
          <div className="fixed inset-0 z-[70] grid place-items-center p-6">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setDone(null)} className="absolute inset-0 bg-ink-900/50" />
            <motion.div initial={{ scale: 0.9, opacity: 0, y: 20 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.9, opacity: 0 }} transition={{ type: 'spring', stiffness: 300, damping: 22 }} className="relative w-full max-w-sm rounded-3xl bg-white p-6 text-center">
              <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 12, delay: 0.1 }} className="mx-auto grid size-16 place-items-center rounded-2xl bg-brand-500 text-white shadow-(--shadow-glow)"><CheckCircle2 size={32} /></motion.span>
              <div className="mt-4 text-xl font-extrabold">Order #{done.no} placed</div>
              <p className="mt-1 text-sm text-ink-500">{done.paid ? `Paid ${inr(done.total)} online.` : `${inr(done.total)} to pay on delivery.`} BiteChez will confirm and ship it soon. Track it under My orders.</p>
              <Button tone="primary" className="mt-5 w-full" onClick={() => (setDone(null), setView('orders'))}>Track order</Button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </Page>
  )
}

function Checkout({ lines, subtotal, gst, delivery, cat, defaults, onQty, onClose, onPlaced }: {
  lines: { p: Product; qty: number }[]; subtotal: number; gst: number; delivery: number; cat: Catalog | null
  defaults: { name: string; phone: string; address: string }
  onQty: (p: Product, q: number) => void; onClose: () => void; onPlaced: (r: { no: number; total: number; paid?: boolean }) => void
}) {
  const token = useAccount((s) => s.account?.token)
  const [ship, setShip] = useState(defaults)
  const [note, setNote] = useState('')
  const [pay, setPay] = useState<'cod' | 'online'>(cat?.online ? 'online' : 'cod')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const total = subtotal + gst + delivery
  const ok = lines.length && ship.name.trim().length >= 2 && /^[6-9]\d{9}$/.test(ship.phone) && ship.address.trim().length >= 10
  const place = async () => {
    setBusy(true)
    setErr('')
    try {
      const r = await api<{ id: string; no: number; total: number; payment?: { mode: string; paymentSessionId: string } }>('POST', '/api/store/orders', { token, body: { items: lines.map((l) => ({ productId: l.p.id, qty: l.qty })), outletId: cloudOutletId() || undefined, ship, note, payment: pay }, timeoutMs: 30_000 })
      if (!r.payment) return onPlaced({ no: r.no, total: r.total })
      await openCashfree(r.payment.paymentSessionId, r.payment.mode).catch(() => false)
      let st = 'pending'
      for (let i = 0; i < 4 && st === 'pending'; i++) {
        st = (await api<{ status: string }>('POST', `/api/store/orders/${r.id}/verify`, { token }).catch(() => ({ status: 'pending' }))).status
        if (st === 'pending') await new Promise((res) => setTimeout(res, 2000))
      }
      onPlaced({ no: r.no, total: r.total, paid: st === 'paid' })
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Could not place the order. Check the connection.')
    } finally {
      setBusy(false)
    }
  }
  const toFree = cat?.delivery.freeAbove ? Math.max(0, cat.delivery.freeAbove - subtotal) : 0
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-ink-100 p-4">
        <span className="grid size-10 place-items-center rounded-xl bg-brand-50 text-brand-600"><ShoppingCart size={19} /></span>
        <div className="flex-1"><div className="font-bold">Your cart</div><div className="text-xs text-ink-400">{lines.length} product{lines.length === 1 ? '' : 's'}</div></div>
        <button onClick={onClose} className="grid size-9 place-items-center rounded-xl text-ink-500 hover:bg-ink-100" aria-label="Close"><X size={18} /></button>
      </div>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-4">
        {!lines.length && <Empty icon={<ShoppingCart size={26} />} title="Cart is empty" body="Add supplies from the store." />}
        {lines.map(({ p, qty }) => (
          <div key={p.id} className="flex items-center gap-3 border-b border-ink-50 py-2.5">
            <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-brand-50 text-brand-300">{p.image ? <img src={mediaSrc(p.image)} alt="" className="size-full object-cover" /> : <Package size={22} />}</span>
            <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{p.name}</div><div className="text-[11px] text-ink-400">{inr(p.price)} / {p.unit}</div></div>
            <div className="flex items-center gap-0.5 rounded-lg ring-1 ring-ink-200">
              <button onClick={() => onQty(p, nextQty(p, qty, -1))} className="grid size-7 place-items-center text-ink-600" aria-label="Less"><Minus size={13} /></button>
              <span className="min-w-8 text-center text-xs font-bold tabular">{qty}</span>
              <button disabled={qty >= Math.min(p.maxQty, p.stock ?? Infinity)} onClick={() => onQty(p, nextQty(p, qty, 1))} className="grid size-7 place-items-center text-brand-600 disabled:opacity-30" aria-label="More"><Plus size={13} /></button>
            </div>
            <span className="w-16 text-right text-sm font-bold tabular">{inr(p.price * qty)}</span>
          </div>
        ))}
        {lines.length > 0 && (
          <>
            {toFree > 0 && <div className="mt-3 rounded-xl bg-saffron-50 px-3 py-2 text-xs font-semibold text-saffron-700">Add {inr(toFree)} more for free delivery</div>}
            <div className="mt-3 space-y-1 rounded-2xl bg-ink-50 p-3 text-sm">
              <div className="flex justify-between text-ink-500"><span>Items</span><span className="tabular">{inr(subtotal)}</span></div>
              <div className="flex justify-between text-ink-500"><span>GST</span><span className="tabular">{inr(gst)}</span></div>
              <div className="flex justify-between text-ink-500"><span>Delivery</span><span className="tabular">{delivery ? inr(delivery) : 'Free'}</span></div>
              <div className="flex justify-between text-base font-extrabold"><span>Total</span><span className="tabular">{inr(total)}</span></div>
            </div>
            <div className="mt-4 space-y-2.5">
              <div className="text-sm font-bold">Deliver to</div>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Name"><input value={ship.name} onChange={(e) => setShip({ ...ship, name: e.target.value })} className={inputCls} /></Field>
                <Field label="Mobile"><input inputMode="numeric" value={ship.phone} onChange={(e) => setShip({ ...ship, phone: e.target.value.replace(/\D/g, '').slice(-10) })} className={inputCls} /></Field>
              </div>
              <Field label="Full address with pincode"><textarea rows={2} value={ship.address} onChange={(e) => setShip({ ...ship, address: e.target.value })} className={cn(inputCls, 'h-auto py-2')} /></Field>
              <Field label="Note (optional)"><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={400} placeholder="Delivery time, landmark…" className={inputCls} /></Field>
            </div>
            <div className="mt-4 text-sm font-bold">Payment</div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {cat?.online && <button onClick={() => setPay('online')} className={cn('rounded-2xl p-3 text-left ring-1', pay === 'online' ? 'bg-brand-50 ring-2 ring-brand-400' : 'ring-ink-200')}><CreditCard size={18} className="text-brand-600" /><div className="mt-1 text-sm font-bold">Pay online</div><div className="text-[11px] text-ink-500">UPI, cards, netbanking</div></button>}
              {cat?.cod && <button onClick={() => setPay('cod')} className={cn('rounded-2xl p-3 text-left ring-1', pay === 'cod' ? 'bg-brand-50 ring-2 ring-brand-400' : 'ring-ink-200')}><Banknote size={18} className="text-brand-600" /><div className="mt-1 text-sm font-bold">Pay on delivery</div><div className="text-[11px] text-ink-500">Cash or UPI at the door</div></button>}
            </div>
            {err && <div className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{err}</div>}
          </>
        )}
      </div>
      {lines.length > 0 && (
        <div className="border-t border-ink-100 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Button tone="primary" size="lg" disabled={!ok || busy} onClick={place} className="w-full justify-between">
            <span className="flex items-center gap-2">{busy ? <Loader2 size={17} className="animate-spin" /> : pay === 'online' ? <CreditCard size={17} /> : <Truck size={17} />}{pay === 'online' ? 'Pay & place order' : 'Place order'}</span>
            <span className="font-extrabold tabular">{inr(total)}</span>
          </Button>
          <p className="mt-2 flex items-center justify-center gap-1.5 text-[11px] text-ink-400"><ShieldCheck size={12} /> Secure payment by Cashfree. GST invoice included.</p>
        </div>
      )}
    </div>
  )
}
