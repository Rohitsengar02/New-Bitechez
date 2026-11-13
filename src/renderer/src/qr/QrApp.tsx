import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Search, Plus, Minus, ShoppingBag, ChevronUp, X, BellRing, Receipt, GlassWater, CheckCircle2, ChefHat, Flame, UtensilsCrossed, Star, Sparkles, Clock } from 'lucide-react'
import { menu as seedMenu, categories, GST_RATE, type MenuItem, type CategoryId } from '@/data/seed'
import { sendQr, fetchStatus, onStatus, servedByCounter, fetchMenuFromCounter, type QrStage } from '@/lib/qr'
import { VegDot, Badge, Button, spring, softSpring, inputCls } from '@/components/ui'
import { Logo } from '@/components/Shell'
import { inr, cn } from '@/lib/format'

interface CartLine {
  key: string
  item: MenuItem
  variant?: string
  price: number
  qty: number
}

interface Placed {
  ref: string
  at: number
  lines: { name: string; qty: number; price: number }[]
}

const STORE = (t: string) => `bitechez-qr-session-${t}`

function loadMenu(): MenuItem[] {
  try {
    const st = JSON.parse(localStorage.getItem('bitechez-pos') ?? 'null')
    if (st?.state?.menu?.length) return st.state.menu
  } catch {
    /* ignore */
  }
  return seedMenu
}

const stages: { id: QrStage; label: string; icon: typeof ChefHat }[] = [
  { id: 'received', label: 'Order received', icon: CheckCircle2 },
  { id: 'preparing', label: 'Being prepared', icon: Flame },
  { id: 'ready', label: 'Ready', icon: ChefHat },
  { id: 'served', label: 'Served', icon: UtensilsCrossed }
]

function Tracker({ order, stage }: { order: Placed; stage: QrStage | null }) {
  const idx = stage === 'paid' ? 3 : Math.max(0, stages.findIndex((s) => s.id === (stage ?? 'received')))
  return (
    <div className="rounded-3xl bg-white p-4 shadow-(--shadow-card) ring-1 ring-ink-100">
      <div className="mb-3 flex items-center justify-between">
        <div className="text-sm font-bold">Order #{order.ref.slice(-4).toUpperCase()}</div>
        <span className="flex items-center gap-1 text-[11px] text-ink-400"><Clock size={11} />{new Date(order.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</span>
      </div>
      <div className="relative flex justify-between">
        <div className="absolute top-4 right-4 left-4 h-1 rounded-full bg-ink-100" />
        <motion.div className="absolute top-4 left-4 h-1 rounded-full bg-brand-500" initial={{ width: 0 }} animate={{ width: `calc(${(idx / 3) * 100}% - ${idx === 3 ? 32 : 0}px)` }} transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }} />
        {stages.map((s, i) => {
          const done = i <= idx
          const Icon = s.icon
          return (
            <div key={s.id} className="relative flex w-16 flex-col items-center gap-1.5 text-center">
              <motion.span animate={{ scale: i === idx ? [1, 1.15, 1] : 1 }} transition={{ duration: 1.4, repeat: i === idx && idx < 3 ? Infinity : 0 }} className={cn('grid size-9 place-items-center rounded-full ring-4 ring-white', done ? 'bg-brand-500 text-white' : 'bg-ink-100 text-ink-400')}>
                <Icon size={16} />
              </motion.span>
              <span className={cn('text-[10.5px] leading-tight font-semibold', done ? 'text-ink-800' : 'text-ink-400')}>{s.label}</span>
            </div>
          )
        })}
      </div>
      <div className="mt-3 space-y-0.5 border-t border-dashed border-ink-100 pt-2 text-[12.5px] text-ink-600">
        {order.lines.map((l, i) => (
          <div key={i} className="flex justify-between"><span>{l.qty}× {l.name}</span><span className="tabular">{inr(l.qty * l.price)}</span></div>
        ))}
      </div>
    </div>
  )
}

export default function QrApp({ table }: { table: string }) {
  const [menu, setMenu] = useState<MenuItem[]>(loadMenu)
  const [cat, setCat] = useState<CategoryId | 'all'>('all')
  const [q, setQ] = useState('')
  const [veg, setVeg] = useState(false)
  const [cart, setCart] = useState<CartLine[]>([])
  const [sheet, setSheet] = useState(false)
  const [pick, setPick] = useState<MenuItem | null>(null)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [placed, setPlaced] = useState<Placed[]>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(STORE(table)) ?? '[]')
    } catch {
      return []
    }
  })
  const [statuses, setStatuses] = useState<Record<string, QrStage>>({})
  const [sending, setSending] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [rated, setRated] = useState(0)
  const scroller = useRef<HTMLDivElement>(null)

  useEffect(() => {
    document.title = `BiteChez · Table ${table}`
    if (servedByCounter()) fetchMenuFromCounter().then((m) => Array.isArray(m) && m.length && setMenu(m)).catch(() => {})
  }, [table])

  useEffect(() => {
    try {
      sessionStorage.setItem(STORE(table), JSON.stringify(placed))
    } catch {
      /* ignore */
    }
  }, [placed, table])

  // live order stages
  useEffect(() => {
    if (!placed.length) return
    const poll = async () => {
      const entries = await Promise.all(placed.map(async (p) => [p.ref, await fetchStatus(p.ref)] as const))
      setStatuses((s) => ({ ...s, ...Object.fromEntries(entries.filter(([, v]) => v)) as Record<string, QrStage> }))
    }
    poll()
    const t = setInterval(poll, 4000)
    const off = onStatus((map) => setStatuses((s) => ({ ...s, ...map })))
    return () => (clearInterval(t), off())
  }, [placed])

  const flash = (m: string) => {
    setToast(m)
    setTimeout(() => setToast(null), 2600)
  }

  const list = useMemo(
    () => menu.filter((m) => m.available && (!veg || m.veg) && (cat === 'all' || m.category === cat) && (!q || m.name.toLowerCase().includes(q.toLowerCase()))),
    [menu, cat, q, veg]
  )
  const qtyOf = (id: string) => cart.filter((c) => c.item.id === id).reduce((a, c) => a + c.qty, 0)
  const count = cart.reduce((a, c) => a + c.qty, 0)
  const subtotal = cart.reduce((a, c) => a + c.qty * c.price, 0)
  const gst = Math.round(subtotal * GST_RATE)

  const add = (item: MenuItem, variant?: { name: string; price: number }) =>
    setCart((c) => {
      const ex = c.find((x) => x.item.id === item.id && x.variant === variant?.name)
      return ex ? c.map((x) => (x === ex ? { ...x, qty: x.qty + 1 } : x)) : [...c, { key: `${item.id}-${variant?.name ?? ''}-${Date.now()}`, item, variant: variant?.name, price: variant?.price ?? item.price, qty: 1 }]
    })
  const dec = (id: string) =>
    setCart((c) => {
      const ex = [...c].reverse().find((x) => x.item.id === id)
      if (!ex) return c
      return ex.qty > 1 ? c.map((x) => (x === ex ? { ...x, qty: x.qty - 1 } : x)) : c.filter((x) => x !== ex)
    })

  const placeOrder = async () => {
    if (!cart.length) return
    setSending(true)
    const ref = `qr_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
    const ok = await sendQr({ type: 'order', ref, table, name: name.trim() || undefined, phone: phone.trim() || undefined, at: Date.now(), lines: cart.map((c) => ({ itemId: c.item.id, qty: c.qty, variant: c.variant })) }).catch(() => false)
    setSending(false)
    if (!ok) return flash('Could not reach the counter. Please call a waiter.')
    setPlaced((p) => [{ ref, at: Date.now(), lines: cart.map((c) => ({ name: c.item.name + (c.variant ? ` (${c.variant})` : ''), qty: c.qty, price: c.price })) }, ...p])
    setStatuses((s) => ({ ...s, [ref]: 'received' }))
    setCart([])
    setSheet(false)
    scroller.current?.scrollTo({ top: 0, behavior: 'smooth' })
    flash('Order sent to the kitchen 🎉')
  }

  const request = async (kind: 'Service' | 'Bill' | 'Refill', note: string) => {
    await sendQr({ type: 'request', table, kind, note, at: Date.now() }).catch(() => false)
    flash(kind === 'Bill' ? 'Your bill is on its way' : 'A waiter is coming to your table')
  }

  const allServed = placed.length > 0 && placed.every((p) => ['served', 'paid'].includes(statuses[p.ref] ?? ''))

  return (
    <div ref={scroller} className="scroll-thin h-dvh overflow-y-auto bg-ink-50">
      <div className="mx-auto max-w-xl pb-40">
        {/* hero */}
        <div className="relative overflow-hidden bg-gradient-to-br from-brand-500 via-brand-600 to-brand-800 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-14 text-white">
          <motion.div animate={{ rotate: 360 }} transition={{ duration: 60, repeat: Infinity, ease: 'linear' }} className="absolute -top-24 -right-24 size-72 rounded-full border-[40px] border-white/5" />
          <div className="absolute -bottom-16 -left-10 size-48 rounded-full bg-saffron-400/20 blur-2xl" />
          <div className="relative flex items-center justify-between">
            <div className="rounded-2xl bg-white/95 px-2.5 py-1.5"><Logo /></div>
            <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={spring} className="rounded-full bg-white/15 px-3 py-1.5 text-sm font-bold ring-1 ring-white/25 backdrop-blur">Table {table}</motion.span>
          </div>
          <motion.h1 initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="relative mt-6 text-[26px] leading-tight font-extrabold">Hungry? Order right<br />from your table.</motion.h1>
          <p className="relative mt-1 text-sm text-white/80">No app, no waiting. Your food goes straight to our kitchen.</p>
        </div>

        <div className="relative -mt-9 space-y-3 px-4">
          {/* quick actions */}
          <div className="grid grid-cols-3 gap-2">
            {([
              ['Call waiter', BellRing, () => request('Service', 'Guest needs assistance')],
              ['Water', GlassWater, () => request('Refill', 'Water please')],
              ['Get bill', Receipt, () => request('Bill', 'Guest requested the bill')]
            ] as const).map(([l, I, fn], i) => (
              <motion.button key={l} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ...softSpring, delay: 0.15 + i * 0.05 }} whileTap={{ scale: 0.94 }} onClick={fn} className="flex flex-col items-center gap-1.5 rounded-2xl bg-white p-3 shadow-(--shadow-lift) ring-1 ring-ink-100">
                <span className="grid size-9 place-items-center rounded-xl bg-brand-50 text-brand-600"><I size={18} /></span>
                <span className="text-xs font-bold">{l}</span>
              </motion.button>
            ))}
          </div>

          {/* order tracking */}
          <AnimatePresence>
            {placed.map((p) => (
              <motion.div key={p.ref} layout initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}>
                <Tracker order={p} stage={statuses[p.ref] ?? null} />
              </motion.div>
            ))}
          </AnimatePresence>

          {allServed && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="rounded-3xl bg-gradient-to-br from-saffron-50 to-white p-4 text-center ring-1 ring-saffron-100">
              <div className="text-sm font-bold">How was your meal?</div>
              <div className="mt-2 flex justify-center gap-1.5">
                {[1, 2, 3, 4, 5].map((n) => (
                  <motion.button key={n} whileTap={{ scale: 0.8 }} onClick={() => (setRated(n), sendQr({ type: 'feedback', table, ref: placed[0].ref, stars: n, at: Date.now() }), flash('Thank you for the rating!'))}>
                    <Star size={30} className={n <= rated ? 'fill-saffron-400 text-saffron-400' : 'text-ink-200'} />
                  </motion.button>
                ))}
              </div>
            </motion.div>
          )}

          {/* search + filters */}
          <div className="sticky top-0 z-10 -mx-4 space-y-2 bg-ink-50/90 px-4 pt-2 pb-2 backdrop-blur-xl">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-400" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the menu" className={cn(inputCls, 'h-11 pl-9')} />
              </div>
              <button onClick={() => setVeg(!veg)} className={cn('flex h-11 items-center gap-1.5 rounded-xl px-3 text-xs font-bold ring-1 transition', veg ? 'bg-brand-500 text-white ring-brand-500' : 'bg-white text-ink-600 ring-ink-200')}>
                <VegDot veg className={veg ? 'border-white [&>span]:bg-white' : ''} /> Veg
              </button>
            </div>
            <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
              {[{ id: 'all' as const, name: 'All', emoji: '✨' }, ...categories].map((c) => (
                <button key={c.id} onClick={() => setCat(c.id)} className={cn('relative flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-semibold ring-1', cat === c.id ? 'text-white ring-ink-900' : 'bg-white text-ink-600 ring-ink-200')}>
                  {cat === c.id && <motion.span layoutId="qr-cat" transition={spring} className="absolute inset-0 rounded-full bg-ink-900" />}
                  <span className="relative">{c.emoji}</span>
                  <span className="relative">{c.name}</span>
                </button>
              ))}
            </div>
          </div>

          {/* menu */}
          <div className="space-y-2.5">
            <AnimatePresence mode="popLayout">
              {list.map((m, i) => {
                const n = qtyOf(m.id)
                return (
                  <motion.div layout key={m.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ ...softSpring, delay: Math.min(i * 0.025, 0.25) }} className="flex gap-3 rounded-3xl bg-white p-3 shadow-(--shadow-card) ring-1 ring-ink-100">
                    <div className="min-w-0 flex-1 py-0.5">
                      <div className="flex items-center gap-1.5"><VegDot veg={m.veg} />{m.tag && <Badge tone={m.tag === 'Bestseller' ? 'amber' : 'green'} className="!text-[10px]">{m.tag === 'Bestseller' ? '★ Bestseller' : m.tag}</Badge>}</div>
                      <div className="mt-1 text-[15px] leading-snug font-bold">{m.name}</div>
                      <div className="mt-0.5 text-sm font-bold text-ink-700">{inr(m.price)}{m.variants && <span className="ml-1 text-[11px] font-medium text-ink-400">onwards</span>}</div>
                      <div className="mt-1 line-clamp-2 text-xs text-ink-400">{m.prepMins} min · {categories.find((c) => c.id === m.category)?.name}{m.variants ? ` · ${m.variants.map((v) => v.name).join(' / ')}` : ''}</div>
                    </div>
                    <div className="relative w-28 shrink-0">
                      <div className="grid aspect-square place-items-center rounded-2xl text-5xl" style={{ background: `radial-gradient(circle at 50% 60%, hsl(${m.hue} 95% 88%), hsl(${m.hue} 80% 95%))` }}>{m.emoji}</div>
                      <div className="absolute inset-x-2 -bottom-2">
                        <AnimatePresence mode="wait" initial={false}>
                          {n === 0 ? (
                            <motion.button key="add" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.8, opacity: 0 }} whileTap={{ scale: 0.9 }} onClick={() => (m.variants ? setPick(m) : add(m))} className="h-9 w-full rounded-xl bg-white text-sm font-extrabold text-brand-600 shadow-(--shadow-lift) ring-1 ring-brand-200">
                              ADD
                            </motion.button>
                          ) : (
                            <motion.div key="qty" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.8, opacity: 0 }} className="flex h-9 items-center justify-between rounded-xl bg-brand-500 px-1 text-white shadow-(--shadow-glow)">
                              <button onClick={() => dec(m.id)} className="grid size-7 place-items-center"><Minus size={15} /></button>
                              <AnimatePresence mode="popLayout" initial={false}>
                                <motion.span key={n} initial={{ y: -10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 10, opacity: 0 }} className="text-sm font-extrabold tabular">{n}</motion.span>
                              </AnimatePresence>
                              <button onClick={() => (m.variants ? setPick(m) : add(m))} className="grid size-7 place-items-center"><Plus size={15} /></button>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    </div>
                  </motion.div>
                )
              })}
            </AnimatePresence>
          </div>
          <p className="pt-6 text-center text-[11px] text-ink-400">Prices exclude 5% GST · Powered by BiteChez</p>
        </div>
      </div>

      {/* cart bar */}
      <AnimatePresence>
        {count > 0 && !sheet && (
          <motion.button initial={{ y: 120 }} animate={{ y: 0 }} exit={{ y: 120 }} transition={softSpring} onClick={() => setSheet(true)} className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-20 mx-auto flex max-w-xl items-center gap-3 rounded-2xl bg-brand-600 px-4 py-3.5 text-white shadow-(--shadow-glow)">
            <span className="grid size-10 place-items-center rounded-xl bg-white/20"><ShoppingBag size={19} /></span>
            <span className="flex-1 text-left">
              <span className="block text-xs opacity-80">{count} item{count > 1 ? 's' : ''} added</span>
              <span className="block text-lg font-extrabold tabular">{inr(subtotal)}</span>
            </span>
            <span className="flex items-center gap-1 font-bold">View order <ChevronUp size={17} /></span>
          </motion.button>
        )}
      </AnimatePresence>

      {/* cart sheet */}
      <AnimatePresence>
        {sheet && (
          <div className="fixed inset-0 z-30 flex items-end justify-center">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSheet(false)} className="absolute inset-0 bg-ink-900/50" />
            <motion.div drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.5 }} onDragEnd={(_, i) => i.offset.y > 100 && setSheet(false)} initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={softSpring} className="relative max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-t-[28px] bg-white px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-ink-200" />
              <div className="mb-3 flex items-center justify-between">
                <div className="text-lg font-extrabold">Your order · Table {table}</div>
                <button onClick={() => setSheet(false)} className="grid size-8 place-items-center rounded-lg text-ink-400"><X size={18} /></button>
              </div>
              <AnimatePresence initial={false}>
                {cart.map((c) => (
                  <motion.div key={c.key} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                    <div className="flex items-center gap-3 py-2.5">
                      <VegDot veg={c.item.veg} />
                      <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{c.item.name}</div>{c.variant && <div className="text-[11px] text-ink-400">{c.variant}</div>}</div>
                      <div className="flex items-center gap-1 rounded-lg ring-1 ring-brand-200">
                        <button className="grid size-7 place-items-center text-brand-600" onClick={() => setCart((x) => (c.qty > 1 ? x.map((y) => (y === c ? { ...y, qty: y.qty - 1 } : y)) : x.filter((y) => y !== c)))}><Minus size={14} /></button>
                        <span className="w-5 text-center text-sm font-bold tabular">{c.qty}</span>
                        <button className="grid size-7 place-items-center text-brand-600" onClick={() => setCart((x) => x.map((y) => (y === c ? { ...y, qty: y.qty + 1 } : y)))}><Plus size={14} /></button>
                      </div>
                      <span className="w-16 text-right text-sm font-bold tabular">{inr(c.qty * c.price)}</span>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name (optional)" className={inputCls} />
                <input value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d+ ]/g, ''))} inputMode="tel" placeholder="Phone for e-bill" className={inputCls} />
              </div>
              <div className="mt-3 space-y-1 rounded-2xl bg-ink-50 p-3 text-sm">
                <div className="flex justify-between text-ink-500"><span>Item total</span><span className="tabular">{inr(subtotal)}</span></div>
                <div className="flex justify-between text-ink-500"><span>GST 5%</span><span className="tabular">{inr(gst)}</span></div>
                <div className="flex justify-between text-base font-extrabold"><span>To pay</span><span className="tabular">{inr(subtotal + gst)}</span></div>
              </div>
              <p className="mt-2 flex items-center gap-1.5 text-[11px] text-ink-400"><Sparkles size={12} className="text-saffron-500" /> Pay at the end, by UPI or at the counter.</p>
              <Button tone="primary" size="lg" className="mt-3 w-full" onClick={placeOrder} disabled={sending || !cart.length}>
                {sending ? 'Sending…' : `Place order · ${inr(subtotal + gst)}`}
              </Button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* variant picker */}
      <AnimatePresence>
        {pick && (
          <div className="fixed inset-0 z-40 flex items-end justify-center">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setPick(null)} className="absolute inset-0 bg-ink-900/50" />
            <motion.div initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={softSpring} className="relative w-full max-w-xl rounded-t-[28px] bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <div className="mb-3 flex items-center gap-3"><span className="text-3xl">{pick.emoji}</span><div className="text-lg font-extrabold">{pick.name}</div></div>
              <div className="space-y-2">
                {pick.variants!.map((v) => (
                  <motion.button key={v.id} whileTap={{ scale: 0.97 }} onClick={() => (add(pick, v), setPick(null))} className="flex w-full items-center justify-between rounded-2xl p-3.5 ring-1 ring-ink-200 hover:bg-brand-50 hover:ring-brand-300">
                    <span className="font-semibold">{v.name}</span>
                    <span className="flex items-center gap-2 font-bold text-brand-700">{inr(v.price)} <Plus size={16} /></span>
                  </motion.button>
                ))}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toast && (
          <motion.div initial={{ y: -40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -40, opacity: 0 }} transition={spring} className="fixed inset-x-4 top-[max(1rem,env(safe-area-inset-top))] z-50 mx-auto max-w-sm rounded-2xl bg-ink-900 px-4 py-3 text-center text-sm font-semibold text-white shadow-2xl">
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
