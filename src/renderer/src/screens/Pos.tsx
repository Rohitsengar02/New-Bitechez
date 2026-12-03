import { createPortal } from 'react-dom'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Search, Heart, Plus, Minus, UtensilsCrossed, ShoppingBag, Bike, Armchair, Users, ChevronDown, StickyNote, BadgePercent, Split, PauseCircle,
  ChefHat, CreditCard, FileText, Receipt, Trash2, LayoutGrid, Banknote, Smartphone, CheckCircle2, Printer, RotateCcw, X, ChevronUp, Star, Globe, Loader2, AlertCircle, UserRound, PlusCircle, Scale, Ticket, Check
} from 'lucide-react'
import { usePos, totals, couponPct, discountLabel, type Channel, type PayMode, type Order, type BillCoupon } from '@/store/pos'
import type { MenuItem, CategoryId } from '@/data/seed'
import { sortedCategories, floorNames, openOrderOf, orderLabel } from '@/store/pos'
import { ItemPhoto } from '@/components/ItemPhoto'
import { Button, Badge, VegDot, AnimatedNumber, Modal, Segmented, Empty, Field, spring, softSpring, inputCls } from '@/components/ui'
import { inr, cn } from '@/lib/format'
import { tableState } from '@/store/pos'
import { useOps, couponCheck, couponOff, portionsLeft, inventoryDefaults, type Coupon } from '@/store/ops'
import { fmtWeight, priceFor, smallUnit, WEIGHT_PRESETS } from '@/lib/weight'
import { useOnlineGateway, payOrderOnline, providerName } from '@/lib/onlinePay'
import { errMsg } from '@/lib/api'
import { showNow, useShow, Show } from '@/lib/access'
import { isGstin, stateOf } from '@/lib/gst'

type Cat = CategoryId | 'all' | 'fav'

const tagTone = { Bestseller: 'green', Popular: 'amber', New: 'blue', 'Chef special': 'violet' } as const

function ItemCard({ item, onAdd, fav, onFav, qtyInCart, index, noStock }: { item: MenuItem; onAdd: () => void; fav: boolean; onFav: () => void; qtyInCart: number; index: number; noStock?: boolean }) {
  const [pops, setPops] = useState<number[]>([])
  const out = !item.available || item.stock <= 0 || !!noStock
  const add = () => {
    if (out) return
    onAdd()
    const id = Date.now()
    setPops((p) => [...p, id])
    setTimeout(() => setPops((p) => p.filter((x) => x !== id)), 600)
  }
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ ...softSpring, delay: Math.min(index * 0.015, 0.2) }}
      whileHover={out ? undefined : { y: -3 }}
      whileTap={out ? undefined : { scale: 0.97 }}
      onClick={add}
      className={cn('group relative cursor-pointer overflow-hidden rounded-2xl bg-white p-2 shadow-(--shadow-card) ring-1 transition-shadow hover:shadow-(--shadow-lift)', qtyInCart ? 'ring-2 ring-brand-400' : 'ring-ink-100', out && 'cursor-not-allowed opacity-50 grayscale')}
    >
      <div className="relative grid aspect-[4/3] place-items-center overflow-hidden rounded-xl" style={{ background: item.image ? undefined : `linear-gradient(150deg, hsl(${item.hue} 70% 94%), hsl(${item.hue} 60% 97%) 55%, hsl(${(item.hue + 40) % 360} 70% 93%))` }}>
        {item.image ? (
          <ItemPhoto item={item} fill className="transition-transform duration-300 group-hover:scale-105" rounded="rounded-none" />
        ) : (
          <motion.span className="line-clamp-3 px-3 text-center text-[15px] leading-snug font-extrabold tracking-tight text-ink-800 select-none sm:text-base" style={{ color: `hsl(${item.hue} 45% 22%)` }} whileHover={{ scale: 1.04 }} transition={spring}>
            {item.name}
          </motion.span>
        )}
        {item.tag && <Badge tone={tagTone[item.tag]} className="absolute top-1.5 left-1.5 !text-[10px]">{item.tag}</Badge>}
        <button onClick={(e) => (e.stopPropagation(), onFav())} className="absolute top-1.5 right-1.5 grid size-7 place-items-center rounded-full bg-white/80 backdrop-blur" aria-label="Favourite">
          <motion.span animate={{ scale: fav ? [1, 1.35, 1] : 1 }} transition={{ duration: 0.3 }}>
            <Heart size={14} className={fav ? 'fill-rose-500 text-rose-500' : 'text-ink-400'} />
          </motion.span>
        </button>
        {item.soldBy ? (
          <span className="absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded-md bg-saffron-400 px-1.5 py-0.5 text-[9.5px] font-bold text-ink-900"><Scale size={10} /> By weight</span>
        ) : (item.variants || item.addOns) && <span className="absolute bottom-1.5 left-1.5 rounded-md bg-white/85 px-1.5 py-0.5 text-[9.5px] font-bold text-ink-600 backdrop-blur">Customisable</span>}
        {item.stock <= 6 && !out && <span className={cn('absolute bottom-1.5 rounded-md', qtyInCart > 0 ? 'right-9' : 'right-1.5', ' bg-rose-500 px-1.5 py-0.5 text-[9.5px] font-bold text-white')}>{item.stock} left</span>}
        {out && <span className="absolute inset-x-0 bottom-0 bg-ink-900/70 py-1 text-center text-[10px] font-bold text-white">OUT OF STOCK</span>}
        <AnimatePresence>
          {qtyInCart > 0 && (
            <motion.span key="q" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={spring} className="tabular absolute right-1.5 bottom-1.5 grid size-6 place-items-center rounded-full bg-brand-500 text-[11px] font-bold text-white shadow-(--shadow-glow)">
              {qtyInCart}
            </motion.span>
          )}
        </AnimatePresence>
      </div>
      <div className="px-1 pt-2 pb-0.5">
        {item.image ? (
          <div className="flex items-start gap-1.5">
            <VegDot veg={item.veg} className="mt-0.5" />
            <div className="line-clamp-2 min-h-[2.4em] text-[13px] leading-tight font-semibold">{item.name}</div>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-400"><VegDot veg={item.veg} /> {item.veg ? 'Veg' : 'Non-veg'}{item.prepMins ? ` · ${item.prepMins} min` : ''}</div>
        )}
        <div className="mt-1.5 flex items-center justify-between">
          <span className="text-[13.5px] font-bold text-brand-700 tabular">{inr(item.price)}{item.soldBy && <span className="text-[11px] font-semibold text-ink-400">/{item.soldBy}</span>}</span>
          <span className="hidden rounded-md bg-ink-50 px-1.5 py-0.5 text-[10px] font-bold text-ink-400 ring-1 ring-ink-100 sm:inline">{item.code}</span>
          <span className="relative grid size-7 place-items-center rounded-full bg-brand-50 text-brand-600 transition-colors group-hover:bg-brand-500 group-hover:text-white">
            <Plus size={15} strokeWidth={2.6} />
            <AnimatePresence>
              {pops.map((p) => (
                <motion.span key={p} initial={{ opacity: 1, y: 0, scale: 0.8 }} animate={{ opacity: 0, y: -28, scale: 1.1 }} exit={{ opacity: 0 }} transition={{ duration: 0.55 }} className="pointer-events-none absolute text-xs font-extrabold text-brand-600">
                  +1
                </motion.span>
              ))}
            </AnimatePresence>
          </span>
        </div>
      </div>
    </motion.div>
  )
}

function CustomiseModal({ item, onClose }: { item: MenuItem | null; onClose: () => void }) {
  const addItem = usePos((s) => s.addItem)
  const [variant, setVariant] = useState<string | undefined>()
  const [addOns, setAddOns] = useState<string[]>([])
  const [qty, setQty] = useState(1)
  useEffect(() => {
    if (item) {
      setVariant(item.variants?.[item.variants.length - 1]?.id)
      setAddOns([])
      setQty(1)
    }
  }, [item])
  if (!item) return <Modal open={false} onClose={onClose} title="">{null}</Modal>
  const v = item.variants?.find((x) => x.id === variant)
  const ao = (item.addOns ?? []).filter((a) => addOns.includes(a.id))
  const unit = (v?.price ?? item.price) + ao.reduce((s, a) => s + a.price, 0)
  return (
    <Modal
      open={!!item}
      onClose={onClose}
      title={
        <span className="flex items-center gap-2">
          <ItemPhoto item={item} className="size-9" emojiClass="text-xl" />
          {item.name}
        </span>
      }
      footer={
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 rounded-xl bg-white p-1 ring-1 ring-ink-200">
            <button className="grid size-8 place-items-center rounded-lg hover:bg-ink-100" onClick={() => setQty(Math.max(1, qty - 1))}><Minus size={15} /></button>
            <span className="w-6 text-center font-bold tabular">{qty}</span>
            <button className="grid size-8 place-items-center rounded-lg hover:bg-ink-100" onClick={() => setQty(qty + 1)}><Plus size={15} /></button>
          </div>
          <Button tone="primary" size="lg" className="flex-1" onClick={() => (addItem(item, { variant: v, addOns: ao, qty }), onClose())}>
            Add · <AnimatedNumber value={unit * qty} format={(n) => inr(Math.round(n))} />
          </Button>
        </div>
      }
    >
      {item.variants && (
        <div className="mb-4">
          <div className="mb-2 text-xs font-bold tracking-wide text-ink-400 uppercase">Choose size</div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {item.variants.map((x) => (
              <button key={x.id} onClick={() => setVariant(x.id)} className={cn('relative rounded-xl p-3 text-left ring-1 transition', variant === x.id ? 'bg-brand-50 ring-2 ring-brand-400' : 'ring-ink-200 hover:ring-ink-300')}>
                <div className="text-sm font-semibold">{x.name}</div>
                <div className="text-xs font-bold text-brand-700">{inr(x.price)}</div>
                {variant === x.id && <motion.span layoutId="var-check" className="absolute top-2 right-2"><CheckCircle2 size={16} className="text-brand-500" /></motion.span>}
              </button>
            ))}
          </div>
        </div>
      )}
      {item.addOns && (
        <div>
          <div className="mb-2 text-xs font-bold tracking-wide text-ink-400 uppercase">Add-ons</div>
          <div className="space-y-2">
            {item.addOns.map((a) => {
              const on = addOns.includes(a.id)
              return (
                <button key={a.id} onClick={() => setAddOns(on ? addOns.filter((x) => x !== a.id) : [...addOns, a.id])} className={cn('flex w-full items-center gap-3 rounded-xl p-3 text-left ring-1 transition', on ? 'bg-brand-50 ring-brand-300' : 'ring-ink-200 hover:ring-ink-300')}>
                  <span className={cn('grid size-5 place-items-center rounded-md border-2 transition', on ? 'border-brand-500 bg-brand-500 text-white' : 'border-ink-300')}>{on && <CheckCircle2 size={12} />}</span>
                  <span className="flex-1 text-sm font-medium">{a.name}</span>
                  <span className="text-xs font-bold text-ink-500">{a.price ? `+${inr(a.price)}` : 'Free'}</span>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </Modal>
  )
}

/** Items sold by weight: the cashier types grams (or ml), or taps a preset. The price is worked out from the per-kg rate. */
function WeightModal({ item, onClose }: { item: MenuItem | null; onClose: () => void }) {
  const addItem = usePos((s) => s.addItem)
  const [text, setText] = useState('')
  const [big, setBig] = useState(false)
  const [packs, setPacks] = useState(1)
  useEffect(() => {
    if (item) (setText(''), setBig(false), setPacks(1))
  }, [item])
  if (!item?.soldBy) return <Modal open={false} onClose={onClose} title="">{null}</Modal>
  const u = item.soldBy
  const sm = smallUnit(u)
  const n = Number(text) || 0
  const w = big ? n : n / 1000
  const price = priceFor(item.price, w)
  const ok = w > 0 && w <= 500
  const add = () => ok && (addItem(item, { weight: Math.round(w * 1000) / 1000, qty: packs }), onClose())
  return (
    <Modal
      open
      onClose={onClose}
      title={<span className="flex items-center gap-2"><ItemPhoto item={item} className="size-9" emojiClass="text-xl" />{item.name}<span className="text-sm font-semibold text-ink-400">{inr(item.price)}/{u}</span></span>}
      footer={
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 rounded-xl bg-white p-1 ring-1 ring-ink-200" title="Number of packs of this weight">
            <button className="grid size-8 place-items-center rounded-lg hover:bg-ink-100" onClick={() => setPacks(Math.max(1, packs - 1))} aria-label="Fewer packs"><Minus size={15} /></button>
            <span className="w-8 text-center text-sm font-bold tabular">{packs}×</span>
            <button className="grid size-8 place-items-center rounded-lg hover:bg-ink-100" onClick={() => setPacks(packs + 1)} aria-label="More packs"><Plus size={15} /></button>
          </div>
          <Button tone="primary" size="lg" className="flex-1" disabled={!ok} onClick={add} data-testid="weight-add">
            {ok ? <>Add {fmtWeight(w, u)}{packs > 1 ? ` × ${packs}` : ''} · <AnimatedNumber value={price * packs} format={(x) => inr(x, 2)} /></> : `Enter the weight in ${big ? u : sm}`}
          </Button>
        </div>
      }
    >
      <div className="mb-3 flex items-stretch gap-2">
        <div className="relative flex-1">
          <Scale size={20} className="absolute top-1/2 left-4 -translate-y-1/2 text-saffron-500" />
          <input
            autoFocus
            inputMode="decimal"
            value={text}
            onChange={(e) => setText(e.target.value.replace(/[^\d.]/g, '').slice(0, 8))}
            onKeyDown={(e) => e.key === 'Enter' && add()}
            placeholder={big ? '0.5' : '250'}
            className={cn(inputCls, 'h-16 pl-12 text-3xl font-extrabold tabular')}
            data-testid="weight-input"
            aria-label={`Weight in ${big ? u : sm}`}
          />
        </div>
        <Segmented id="w-unit" className="self-center" value={big ? 'big' : 'small'} onChange={(v) => { const x = Number(text) || 0; setBig(v === 'big'); if (x) setText(String(v === 'big' ? x / 1000 : Math.round(x * 1000))) }} options={[{ value: 'small', label: sm }, { value: 'big', label: u }]} />
      </div>
      <div className="grid grid-cols-5 gap-2">
        {WEIGHT_PRESETS.map((p) => {
          const on = Math.abs(w - p) < 0.0005
          return (
            <motion.button key={p} whileTap={{ scale: 0.94 }} onClick={() => setText(String(big ? p : Math.round(p * 1000)))} className={cn('rounded-xl px-1 py-2.5 text-center ring-1 transition', on ? 'bg-saffron-50 ring-2 ring-saffron-400' : 'ring-ink-200 hover:ring-ink-300')}>
              <div className="text-sm font-extrabold">{fmtWeight(p, u)}</div>
              <div className="text-[11px] font-semibold text-ink-400 tabular">{inr(priceFor(item.price, p), p < 1 ? 2 : 0)}</div>
            </motion.button>
          )
        })}
      </div>
      <p className="mt-3 text-xs text-ink-400">Weigh it on the scale and type the reading. The KOT and the bill show the weight, and stock goes down by it.</p>
    </Modal>
  )
}

function TablePicker({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { tables, orders, setDraft } = usePos()
  const floorList = usePos((s) => s.floors)
  const floors = useMemo(() => floorNames(floorList, tables).filter((f) => tables.some((t) => t.floor === f)), [floorList, tables])
  const [floor, setFloor] = useState(floors[0] ?? '')
  useEffect(() => {
    if (floors.length && !floors.includes(floor)) setFloor(floors[0])
  }, [floors, floor])
  const list = tableState(tables, orders).filter((t) => t.floor === floor)
  const color = { available: 'bg-brand-50 text-brand-700 ring-brand-200', occupied: 'bg-saffron-50 text-saffron-600 ring-saffron-100', reserved: 'bg-ink-50 text-ink-700 ring-ink-100', cleaning: 'bg-brand-50 text-brand-700 ring-brand-100' }
  return (
    <Modal open={open} onClose={onClose} title="Select table" wide>
      <Segmented id="tp-floor" value={floor} onChange={setFloor} options={floors.map((f) => ({ value: f, label: f }))} className="mb-4" />
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {list.map((t, i) => (
          <motion.button
            key={t.id}
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: i * 0.02 }}
            whileTap={{ scale: 0.94 }}
            onClick={() => (setDraft({ tableId: t.id, channel: 'Dine In', guests: t.order?.guests ?? Math.min(t.seats, 2), customer: t.order?.customer, phone: t.order?.phone }), onClose())}
            className={cn('rounded-2xl p-3 text-center ring-1', color[t.status])}
          >
            <div className="text-lg font-extrabold">{t.name}</div>
            <div className="text-[11px] font-semibold capitalize opacity-80">{t.status}</div>
            <div className="text-[10px] opacity-60">{t.seats} seats</div>
          </motion.button>
        ))}
      </div>
    </Modal>
  )
}

function PayModal({ open, onClose, total }: { open: boolean; onClose: () => void; total: number }) {
  const pay = usePos((s) => s.pay)
  const gw = useOnlineGateway()
  const [mode, setMode] = useState<PayMode>('UPI')
  const [tendered, setTendered] = useState('')
  const [done, setDone] = useState<Order | null>(null)
  // Online: the order is sent first (KOT goes to the kitchen), then the gateway collects the money.
  const [held, setHeld] = useState<Order | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => {
    if (open) (setDone(null), setTendered(''), setMode(([...(gw ? ['Online'] : []), 'UPI', 'Cash', 'Card'] as PayMode[]).find((m) => showNow(({ Online: 'pos.online', UPI: 'pos.upi', Cash: 'pos.cash', Card: 'pos.card' } as const)[m])) ?? 'Cash'), setHeld(null), setErr(''), setBusy(false))
  }, [open])
  const due = held ? totals(held.lines, held.discountPct).total : total
  const change = Number(tendered || 0) - due
  const confirm = async () => {
    if (mode !== 'Online') {
      if (held) {
        usePos.getState().settleOrder(held.id, mode)
        return setDone(usePos.getState().orders.find((o) => o.id === held.id) ?? null)
      }
      const o = pay(mode)
      if (o) setDone(o)
      return
    }
    const o = held ?? usePos.getState().prepareBill()
    if (!o) return
    setHeld(o)
    setBusy(true)
    setErr('')
    try {
      const r = await payOrderOnline(o)
      if (r.status === 'paid') return setDone(usePos.getState().orders.find((x) => x.id === o.id) ?? null)
      setErr(r.status === 'pending' ? r.message : 'Payment was not completed. Try again, or take Cash, UPI or Card instead. The order is saved and the kitchen has it.')
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  const modeKey: Record<PayMode, string> = { Online: 'pos.online', UPI: 'pos.upi', Cash: 'pos.cash', Card: 'pos.card' }
  const modeList = ([...(gw ? [['Online', Globe]] : []), ['UPI', Smartphone], ['Cash', Banknote], ['Card', CreditCard]] as [PayMode, typeof Globe][]).filter(([m]) => showNow(modeKey[m]))
  return (
    <Modal open={open} onClose={() => !busy && onClose()} title={done ? 'Payment received' : 'Collect payment'} wide={!!done}>
      <AnimatePresence mode="wait">
        {done ? (
          <motion.div key="done" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="grid gap-5 sm:grid-cols-2">
            <div className="flex flex-col items-center justify-center py-4 text-center">
              <motion.div initial={{ scale: 0, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 14 }} className="grid size-20 place-items-center rounded-full bg-brand-500 text-white shadow-(--shadow-glow)">
                <CheckCircle2 size={44} />
              </motion.div>
              <div className="mt-4 text-2xl font-extrabold tabular">{inr(totals(done.lines, done.discountPct).total)}</div>
              <div className="text-sm text-ink-500">Paid by {done.payMode} · Bill {done.billNo}</div>
              <div className="mt-5 flex gap-2">
                <Button tone="secondary" onClick={() => usePos.getState().print({ kind: 'bill', orderId: done.id })}><Printer size={16} /> Print bill</Button>
                <Button tone="primary" onClick={onClose}>New order</Button>
              </div>
            </div>
            <Receipt80 order={done} />
          </motion.div>
        ) : (
          <motion.div key="pay" exit={{ opacity: 0 }}>
            <div className="mb-4 rounded-2xl bg-ink-900 p-4 text-white">
              <div className="text-xs text-ink-300">Amount due</div>
              <div className="text-3xl font-extrabold tabular">{inr(due)}</div>
            </div>
            <div className={cn('mb-4 grid gap-2', modeList.length === 4 ? 'grid-cols-4' : modeList.length === 3 ? 'grid-cols-3' : 'grid-cols-2')}>
              {modeList.map(([m, Icon]) => (
                <button key={m} disabled={busy} onClick={() => (setMode(m), setErr(''))} className={cn('relative flex flex-col items-center gap-1.5 rounded-2xl p-3 ring-1 transition', mode === m ? 'text-brand-700 ring-2 ring-brand-400' : 'text-ink-600 ring-ink-200 hover:ring-ink-300')}>
                  {mode === m && <motion.span layoutId="pay-mode" transition={spring} className="absolute inset-0 rounded-2xl bg-brand-50" />}
                  <Icon size={22} className="relative" />
                  <span className="relative text-sm font-bold">{m}</span>
                </button>
              ))}
            </div>
            <AnimatePresence mode="wait">
              {mode === 'UPI' && (
                <motion.div key="upi" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                  <div className="flex items-center gap-4 rounded-2xl bg-ink-50 p-4 ring-1 ring-ink-100">
                    <FakeQr />
                    <div className="text-sm">
                      <div className="font-bold">Dynamic UPI QR</div>
                      <div className="text-xs text-ink-500">Shown on the customer display too. The bill marks itself paid when the gateway confirms.</div>
                    </div>
                  </div>
                </motion.div>
              )}
              {mode === 'Cash' && (
                <motion.div key="cash" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                  <input autoFocus inputMode="numeric" value={tendered} onChange={(e) => setTendered(e.target.value.replace(/\D/g, ''))} placeholder="Cash received" className={cn(inputCls, 'h-12 text-lg font-bold')} />
                  <div className="mt-2 flex flex-wrap gap-2">
                    {[total, Math.ceil(total / 100) * 100, Math.ceil(total / 500) * 500, 2000].filter((v, i, a) => a.indexOf(v) === i).map((v) => (
                      <button key={v} onClick={() => setTendered(String(v))} className="rounded-lg bg-ink-100 px-3 py-1.5 text-xs font-bold hover:bg-ink-200">{inr(v)}</button>
                    ))}
                  </div>
                  {tendered && <div className={cn('mt-3 rounded-xl p-3 text-sm font-bold', change >= 0 ? 'bg-brand-50 text-brand-700' : 'bg-rose-50 text-rose-600')}>{change >= 0 ? `Return change ${inr(change)}` : `Short by ${inr(-change)}`}</div>}
                </motion.div>
              )}
              {mode === 'Online' && gw && (
                <motion.div key="online" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden rounded-2xl bg-brand-50 p-4 text-sm text-ink-600 ring-1 ring-brand-100">
                  <div className="font-bold text-ink-900">Pay with {providerName(gw.provider)}</div>
                  The customer pays by UPI QR, card, wallet or netbanking on the secure {providerName(gw.provider)} screen. The bill closes by itself once the bank confirms.
                </motion.div>
              )}
              {mode === 'Card' && (
                <motion.div key="card" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden rounded-2xl bg-ink-50 p-4 text-sm text-ink-600 ring-1 ring-ink-100">
                  Amount pushed to the EDC machine. Confirm once the customer taps or swipes.
                </motion.div>
              )}
            </AnimatePresence>
            {err && <div className="mt-3 flex items-start gap-2 rounded-xl bg-saffron-50 p-3 text-sm text-ink-700 ring-1 ring-saffron-100"><AlertCircle size={16} className="mt-0.5 shrink-0 text-saffron-600" />{err}</div>}
            <Button tone="primary" size="lg" className="mt-4 w-full" onClick={confirm} disabled={busy || (mode === 'Cash' && !!tendered && change < 0)}>
              {busy ? <><Loader2 size={18} className="animate-spin" /> Waiting for payment…</> : mode === 'Online' ? <><Globe size={18} /> Pay online {inr(due)}</> : <><CheckCircle2 size={18} /> Confirm {inr(due)}</>}
            </Button>
          </motion.div>
        )}
      </AnimatePresence>
    </Modal>
  )
}

function FakeQr() {
  // decorative QR-like pattern; the real one comes from the payment gateway
  const cells = useMemo(() => Array.from({ length: 121 }, (_, i) => ((i * 7919) % 13) % 3 === 0 || [0, 1, 2, 11, 13, 22, 23, 24, 8, 9, 10, 19, 21, 30, 31, 32, 88, 89, 90, 99, 101, 110, 111, 112].includes(i)), [])
  return (
    <div className="grid size-24 shrink-0 grid-cols-11 gap-[1.5px] rounded-xl bg-white p-2 ring-1 ring-ink-200">
      {cells.map((on, i) => (
        <span key={i} className={on ? 'rounded-[1px] bg-ink-900' : ''} />
      ))}
    </div>
  )
}

export function Receipt80({ order }: { order: Order }) {
  const t = totals(order.lines, order.discountPct)
  // Each outlet prints its own name, address and GSTIN (More tools > Outlets, or Settings).
  const outlet = useOps((s) => s.outlet)
  return (
    <div id="receipt" className="mx-auto w-full max-w-[300px] rounded-xl bg-white p-4 font-mono text-[11px] leading-relaxed text-ink-800 shadow-inner ring-1 ring-ink-200" style={{ backgroundImage: 'repeating-linear-gradient(0deg, transparent, transparent 23px, #f4f6f5 24px)' }}>
      <div className="text-center">
        <div className="font-sans text-base font-extrabold">{outlet.name || 'BiteChez'}</div>
        {outlet.address && <div>{outlet.address}</div>}
        {outlet.phone && <div>Ph {outlet.phone}</div>}
        {outlet.gstin && <div>GSTIN {outlet.gstin}</div>}
      </div>
      <div className="my-2 border-t border-dashed border-ink-300" />
      <div className="flex justify-between"><span>Bill {order.billNo}</span><span>{order.tableId ? `Table ${order.tableId}` : `${order.channel} #${order.no}`}</span></div>
      <div>{new Date(order.paidAt ?? Date.now()).toLocaleString('en-IN')}</div>
      {(order.customer || order.phone) && <div className="flex justify-between gap-2"><span>Customer</span><span className="truncate">{[order.customer, order.phone].filter(Boolean).join(' ')}</span></div>}
      <div className="my-2 border-t border-dashed border-ink-300" />
      {order.lines.map((l) => (
        <div key={l.key} className="flex justify-between gap-2">
          <span className="truncate">{l.qty} × {l.name}{l.variant ? ` (${l.variant})` : ''}</span>
          <span>{(l.unitPrice * l.qty).toFixed(2)}</span>
        </div>
      ))}
      <div className="my-2 border-t border-dashed border-ink-300" />
      <div className="flex justify-between"><span>Subtotal</span><span>{t.subtotal.toFixed(2)}</span></div>
      {t.discount > 0 && <div className="flex justify-between"><span>{discountLabel(order)}</span><span>-{t.discount.toFixed(2)}</span></div>}
      <div className="flex justify-between"><span>CGST 2.5%</span><span>{(t.gst / 2).toFixed(2)}</span></div>
      <div className="flex justify-between"><span>SGST 2.5%</span><span>{(t.gst / 2).toFixed(2)}</span></div>
      <div className="mt-1 flex justify-between text-[13px] font-bold"><span>TOTAL</span><span>₹{t.total.toFixed(2)}</span></div>
      <div className="mt-1">Paid: {order.payMode}</div>
      <div className="my-2 border-t border-dashed border-ink-300" />
      <div className="text-center">{outlet.billFooter || 'Thank you! Come hungry again 🧡'}</div>
    </div>
  )
}

/** Coupons made in Marketing › Coupons, ready to tap. Ones that can't be used on this bill say why. */
function CouponPicker({ subtotal, applied, onApply, onRemove }: { subtotal: number; applied?: BillCoupon; onApply: (c: Coupon) => void; onRemove: () => void }) {
  const coupons = useOps((s) => s.coupons)
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  const list = coupons
    .map((c) => ({ c, chk: couponCheck(c, subtotal), off: couponOff(c, subtotal) }))
    .filter((x) => x.c.active)
    .sort((a, b) => Number(b.chk.ok) - Number(a.chk.ok) || b.off - a.off)
  const byCode = () => {
    const c = coupons.find((x) => x.code.toUpperCase() === code.trim().toUpperCase())
    if (!c) return setErr('No coupon with this code. Make it in Marketing › Coupons.')
    const chk = couponCheck(c, subtotal)
    if (!chk.ok) return setErr(`${c.code}: ${chk.why}`)
    setErr('')
    setCode('')
    onApply(c)
  }
  const terms = (c: Coupon) => [c.kind === 'percent' ? `${c.value}% off` : `₹${c.value} off`, c.maxOff && c.kind === 'percent' ? `up to ₹${c.maxOff}` : '', c.minBill ? `on ₹${c.minBill}+` : 'any bill', c.happyHour ? c.happyHour.replace('-', ' to ') : ''].filter(Boolean).join(' · ')
  return (
    <div data-testid="coupon-picker">
      <div className="mb-3 flex gap-2">
        <div className="relative flex-1">
          <Ticket size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-saffron-500" />
          <input value={code} onChange={(e) => (setCode(e.target.value.toUpperCase().replace(/\s/g, '')), setErr(''))} onKeyDown={(e) => e.key === 'Enter' && code && byCode()} placeholder="Type a coupon code" className={cn(inputCls, 'pl-9 font-mono font-bold tracking-wide uppercase')} />
        </div>
        <Button tone="primary" disabled={!code} onClick={byCode}>Apply</Button>
      </div>
      {err && <div className="mb-3 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-600">{err}</div>}
      {list.length ? (
        <div className="scroll-thin -mx-1 max-h-[46vh] space-y-2 overflow-y-auto px-1 py-0.5">
          {list.map(({ c, chk, off }, i) => {
            const on = applied?.id === c.id
            return (
              <motion.button
                key={c.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i * 0.03, 0.2) }}
                whileTap={chk.ok ? { scale: 0.98 } : undefined}
                onClick={() => (on ? onRemove() : chk.ok && onApply(c))}
                className={cn('relative flex w-full items-center gap-3 overflow-hidden rounded-2xl p-3 text-left ring-1 transition', on ? 'bg-saffron-50 ring-2 ring-saffron-400' : chk.ok ? 'bg-white ring-ink-200 hover:ring-saffron-300' : 'cursor-not-allowed bg-ink-50/60 ring-ink-100')}
              >
                <span className={cn('absolute top-1/2 -left-2 size-4 -translate-y-1/2 rounded-full', 'bg-ink-100')} />
                <span className={cn('rounded-lg border-2 border-dashed px-2 py-1 font-mono text-[13px] font-extrabold tracking-wide', chk.ok ? 'border-saffron-400 text-saffron-600' : 'border-ink-200 text-ink-400')}>{c.code}</span>
                <span className="min-w-0 flex-1">
                  <span className={cn('block truncate text-[13px] font-semibold', !chk.ok && 'text-ink-400')}>{c.note || terms(c)}</span>
                  <span className={cn('block truncate text-[11px]', chk.ok ? 'text-ink-400' : 'font-semibold text-rose-500')}>{chk.ok ? (c.note ? terms(c) : `Used ${c.uses} time${c.uses === 1 ? '' : 's'}`) : chk.why}</span>
                </span>
                {on ? (
                  <span className="flex shrink-0 items-center gap-1 rounded-full bg-saffron-400 px-2 py-1 text-[11px] font-extrabold text-ink-900"><Check size={12} /> Applied</span>
                ) : chk.ok ? (
                  <span className="shrink-0 text-right"><span className="block text-sm font-extrabold text-brand-700 tabular">−{inr(Math.round(off))}</span><span className="block text-[10px] font-semibold text-ink-400">Tap to apply</span></span>
                ) : null}
              </motion.button>
            )
          })}
        </div>
      ) : (
        <div className="rounded-2xl bg-ink-50 p-4 text-center text-sm text-ink-500">No coupons yet. Make them in More tools › Marketing › Coupons and they show up here on every counter.</div>
      )}
    </div>
  )
}

function CartPanel({ onClose }: { onClose?: () => void }) {
  const { draft, setQty, setDraft, clearDraft, holdDraft, placeOrder, orders, setLineNote } = usePos()
  const [pay, setPay] = useState(false)
  const [noteFor, setNoteFor] = useState<string | null>(null)
  const [offer, setOffer] = useState(false)
  const [split, setSplit] = useState(false)
  const [showSent, setShowSent] = useState(false)
  const [splitN, setSplitN] = useState(2)
  const [cust, setCust] = useState(false)
  const existing = openOrderOf(draft, orders)
  const allLines = [...(existing?.lines ?? []), ...draft.lines]
  // The discount set on this cart, or else the one already on the open order it adds to.
  const disc = draft.coupon || draft.discountPct || !existing ? draft : existing
  const t = totals(allLines, disc.discountPct)
  const menu = usePos((s) => s.menu)
  // A coupon's rupees off follow the bill: worked out again as items change, and dropped if the bill falls below its minimum.
  useEffect(() => {
    const c = disc.coupon
    if (!c || !allLines.length) return
    if (t.subtotal < (c.minBill ?? 0)) {
      usePos.getState().setDiscount(0)
      usePos.getState().toast({ title: `Coupon ${c.code} removed`, body: `The bill is below ₹${c.minBill}`, tone: 'warn' })
      return
    }
    const p = couponPct(c, t.subtotal)
    if (Math.abs(p - disc.discountPct) > 0.00005) usePos.getState().setDiscount(p, c)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t.subtotal, disc.coupon?.id])
  const nothing = !draft.lines.length && !existing
  const canKot = useShow('pos.kot')
  const canPay = useShow('pos.pay')
  const canClear = useShow('pos.clear')
  const printPreBill = () =>
    usePos.getState().print({
      kind: 'bill',
      orderId: existing?.id ?? 'draft',
      order: { id: existing?.id ?? 'draft', no: existing?.no ?? 0, channel: existing?.channel ?? draft.channel, tableId: draft.tableId, guests: draft.guests, lines: allLines, status: 'open', discountPct: disc.discountPct, coupon: disc.coupon, createdAt: Date.now(), staff: existing?.staff ?? '', customer: draft.customer ?? existing?.customer, phone: draft.phone ?? existing?.phone, buyer: draft.buyer ?? existing?.buyer }
    })
  const applyOffer = async (p: number) => {
    setOffer(false)
    if (p > 10) {
      const by = await usePos.getState().requestApproval('discount.large', `${p}% discount on ${draft.tableId ? 'Table ' + draft.tableId : 'this order'} (₹${Math.round(t.subtotal * p / 100)} off)`)
      if (!by) return
    }
    usePos.getState().setDiscount(p)
  }
  const applyCoupon = (c: Coupon) => {
    const chk = couponCheck(c, t.subtotal)
    if (!chk.ok) return usePos.getState().toast({ title: `${c.code} can't be used`, body: chk.why, tone: 'warn' })
    const bc: BillCoupon = { id: c.id, code: c.code, kind: c.kind, value: c.value, maxOff: c.maxOff, minBill: c.minBill }
    usePos.getState().setDiscount(couponPct(bc, t.subtotal), bc)
    usePos.getState().log('Coupon applied', `${c.code} · ₹${Math.round(couponOff(c, t.subtotal))} off on ${draft.tableId ? 'Table ' + draft.tableId : existing ? orderLabel(existing) : 'this order'}`)
    usePos.getState().toast({ title: `${c.code} applied`, body: `${inr(Math.round(couponOff(c, t.subtotal)))} off this bill`, tone: 'success' })
    setOffer(false)
  }

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (usePos.getState().screen !== 'pos' || usePos.getState().locked) return
      if (e.key === 'F10' && !nothing && showNow('pos.pay')) (e.preventDefault(), setPay(true))
      if (e.key === 'F9' && draft.lines.length && showNow('pos.kot')) (e.preventDefault(), placeOrder())
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [nothing, draft.lines.length, placeOrder])

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-ink-100 p-4">
        <span className="grid size-10 place-items-center rounded-xl bg-brand-50 text-brand-600"><Receipt size={19} /></span>
        <div className="min-w-0 flex-1">
          <div className="font-bold">{existing && !existing.tableId ? `Adding to ${orderLabel(existing)}` : 'Current order'}</div>
          <div className="truncate text-xs text-ink-400">{draft.channel}{draft.tableId && ` · Table ${draft.tableId}`}{!existing || existing.tableId ? ` · ${draft.guests} guests` : ' · new items go on a fresh KOT'}{(draft.customer || existing?.customer) && <span className="font-semibold text-brand-600"> · {draft.customer ?? existing?.customer}</span>}</div>
        </div>
        {!nothing && canClear && (
          <button onClick={clearDraft} className="grid size-9 place-items-center rounded-xl text-ink-400 hover:bg-rose-50 hover:text-rose-500" title="Clear cart"><Trash2 size={17} /></button>
        )}
        {onClose && <button onClick={onClose} className="grid size-9 place-items-center rounded-xl text-ink-500 hover:bg-ink-100"><X size={18} /></button>}
      </div>

      <CartCustomer name={draft.customer ?? existing?.customer ?? ''} phone={draft.phone ?? existing?.phone ?? ''} />

      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-3 py-2">
        {nothing ? (
          <Empty icon={<UtensilsCrossed size={26} />} title="Cart is empty" body="Tap an item, or type a short code like BC and press Enter." />
        ) : (
          <>
            {existing && (
              <div className="mb-1.5 rounded-xl bg-ink-50 px-2.5 py-1.5 ring-1 ring-ink-100">
                <button onClick={() => setShowSent(!showSent)} className="flex w-full items-center gap-1.5 py-0.5 text-[11px] font-bold tracking-wide text-ink-400 uppercase">
                  <ChefHat size={13} /> Sent to kitchen · {existing.lines.reduce((a, l) => a + l.qty, 0)}
                  <span className="ml-auto font-semibold normal-case tracking-normal tabular">{inr(existing.lines.reduce((a, l) => a + l.unitPrice * l.qty, 0))}</span>
                  <ChevronDown size={13} className={cn('transition-transform', showSent && 'rotate-180')} />
                </button>
                {showSent && existing.lines.map((l) => (
                  <div key={l.key} className="flex items-center gap-2 py-0.5 text-[12.5px] text-ink-500">
                    <VegDot veg={l.veg} />
                    <span className="flex-1 truncate">{l.name}{l.variant && ` · ${l.variant}`}</span>
                    <span className="tabular">×{l.qty}</span>
                    <span className="w-16 text-right font-semibold tabular">{inr(l.unitPrice * l.qty)}</span>
                  </div>
                ))}
              </div>
            )}
            <AnimatePresence initial={false}>
              {draft.lines.map((l) => (
                <motion.div key={l.key} layout initial={{ opacity: 0, x: 24, height: 0 }} animate={{ opacity: 1, x: 0, height: 'auto' }} exit={{ opacity: 0, x: -24, height: 0 }} transition={softSpring} className="overflow-hidden">
                  <div className="flex items-center gap-2.5 rounded-xl px-1.5 py-1.5 hover:bg-ink-50">
                    <VegDot veg={l.veg} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13.5px] font-semibold">{l.name}</div>
                      <div className="flex min-w-0 items-center gap-1.5 text-[11px]">
                        <span className="truncate text-ink-400">{l.weight ? `${l.variant} · ${inr(Math.round(l.unitPrice / l.weight))}/${menu.find((m) => m.id === l.itemId)?.soldBy ?? 'kg'}` : [l.variant, ...l.addOns].filter(Boolean).join(' · ') || inr(l.unitPrice) + ' each'}</span>
                        {l.note ? (
                          <button onClick={() => setNoteFor(l.key)} className="truncate font-medium text-saffron-600">“{l.note}”</button>
                        ) : (
                          <button onClick={() => setNoteFor(l.key)} className="shrink-0 font-semibold text-ink-300 hover:text-brand-600">+ note</button>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5 rounded-lg bg-white p-0.5 ring-1 ring-ink-200">
                      <motion.button whileTap={{ scale: 0.8 }} onClick={() => setQty(l.key, l.qty - 1)} className="grid size-7 place-items-center rounded-md text-ink-600 hover:bg-ink-100">{l.qty === 1 ? <Trash2 size={13} /> : <Minus size={14} />}</motion.button>
                      <AnimatePresence mode="popLayout" initial={false}>
                        <motion.span key={l.qty} initial={{ y: -10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 10, opacity: 0 }} transition={spring} className="w-6 text-center text-sm font-bold tabular">{l.qty}</motion.span>
                      </AnimatePresence>
                      <motion.button whileTap={{ scale: 0.8 }} onClick={() => setQty(l.key, l.qty + 1)} className="grid size-7 place-items-center rounded-md text-brand-600 hover:bg-brand-50"><Plus size={14} /></motion.button>
                    </div>
                    <div className="w-16 text-right text-[13.5px] font-bold tabular">{inr(Math.round(l.unitPrice * l.qty * 100) / 100, Number.isInteger(l.unitPrice * l.qty) ? 0 : 2)}</div>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </>
        )}
      </div>

      <div className="border-t border-ink-100 p-3">
        <div className="mb-2 grid grid-flow-col auto-cols-fr gap-1">
          {([
            ['Note', StickyNote, () => setNoteFor('order'), 'pos.note'],
            ['Offer', BadgePercent, () => setOffer(true), 'pos.offer'],
            ['Split', Split, () => setSplit(true), 'pos.split'],
            ['Hold', PauseCircle, holdDraft, 'pos.hold'],
            ['Pre-bill', FileText, printPreBill, 'pos.prebill'],
            ['Customer', UserRound, () => setCust(true), 'pos.customer']
          ] as const).filter((x) => showNow(x[3])).map(([label, Icon, fn]) => (
            <motion.button key={label} whileTap={{ scale: 0.92 }} disabled={nothing && label !== 'Customer'} onClick={fn} title={label} className={cn('flex h-11 flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-semibold ring-1 ring-ink-100 transition disabled:opacity-40', (label === 'Offer' && disc.discountPct) || (label === 'Customer' && (draft.phone || existing?.phone)) ? 'bg-saffron-50 text-saffron-600 ring-saffron-200' : 'text-ink-600 hover:bg-ink-50')}>
              <Icon size={15} />
              <span className="truncate">{label === 'Offer' && disc.coupon ? disc.coupon.code : label === 'Offer' && disc.discountPct ? `${Math.round(disc.discountPct)}% off` : label === 'Customer' && (draft.customer || existing?.customer) ? (draft.customer ?? existing?.customer)!.split(' ')[0] : label}</span>
            </motion.button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-0.5 text-[11.5px] text-ink-500">
          <span>{t.count} items <AnimatedNumber value={t.subtotal} format={(n) => inr(n, 2)} className="font-semibold text-ink-700" /></span>
          {t.discount > 0 && <span className="flex items-center gap-1 text-saffron-600">{disc.coupon ? <><Ticket size={12} /> {disc.coupon.code}</> : 'Disc'} <span className="font-semibold tabular">-{inr(t.discount, 2)}</span>{disc.coupon && <button onClick={() => usePos.getState().setDiscount(0)} className="grid size-4 place-items-center rounded-full bg-saffron-100 hover:bg-saffron-200" aria-label="Remove coupon"><X size={10} /></button>}</span>}
          <span>GST <AnimatedNumber value={t.gst} format={(n) => inr(n, 2)} className="font-semibold text-ink-700" /></span>
        </div>
        <div className={cn('mt-2 grid gap-2', canKot && canPay ? 'grid-cols-[auto_1fr]' : 'grid-cols-1')}>
          {canKot && <Button tone="soft" disabled={!draft.lines.length} onClick={placeOrder} className="h-12 px-4">
            <ChefHat size={17} /> KOT <kbd className="text-[10px] opacity-60">F9</kbd>
          </Button>}
          {canPay && <Button tone="primary" disabled={nothing} onClick={() => setPay(true)} className="h-12 justify-between px-4">
            <span className="flex items-center gap-2"><CreditCard size={17} /> Pay <kbd className="text-[10px] opacity-70">F10</kbd></span>
            <AnimatedNumber value={t.total} format={(n) => inr(Math.round(n))} className="text-lg font-extrabold" />
          </Button>}
        </div>
      </div>

      <PayModal open={pay} onClose={() => setPay(false)} total={t.total} />

      <Modal open={!!noteFor} onClose={() => setNoteFor(null)} title={noteFor === 'order' ? 'Kitchen note for this order' : 'Note for this item'}>
        <NoteEditor
          initial={noteFor === 'order' ? draft.note ?? '' : draft.lines.find((l) => l.key === noteFor)?.note ?? ''}
          onSave={(v) => {
            if (noteFor === 'order') setDraft({ note: v })
            else if (noteFor) setLineNote(noteFor, v)
            setNoteFor(null)
          }}
        />
      </Modal>

      <Modal open={cust} onClose={() => setCust(false)} title="Customer on this bill">
        <CustomerForm name={draft.customer ?? existing?.customer ?? ''} phone={draft.phone ?? existing?.phone ?? ''} buyer={draft.buyer ?? existing?.buyer} onSave={(n, p, b) => (usePos.getState().setCustomer(n, p), usePos.getState().setBuyer(b), setCust(false))} />
      </Modal>

      <Modal open={offer} onClose={() => setOffer(false)} title="Offers & coupons">
        <CouponPicker subtotal={t.subtotal} applied={disc.coupon} onApply={applyCoupon} onRemove={() => (usePos.getState().setDiscount(0), setOffer(false))} />
        <div className="mt-4 mb-2 text-xs font-bold tracking-wide text-ink-400 uppercase">Or a manual discount</div>
        <div className="grid grid-cols-3 gap-2">
          {[0, 5, 10, 15, 20, 25].map((p) => (
            <button key={p} onClick={() => applyOffer(p)} className={cn('rounded-2xl p-3 text-center ring-1 transition', !disc.coupon && disc.discountPct === p ? 'bg-saffron-50 ring-2 ring-saffron-400' : 'ring-ink-200 hover:ring-ink-300')}>
              <div className="text-lg font-extrabold">{p ? `${p}%` : 'None'}</div>
              <div className="text-[11px] text-ink-400">{p > 10 ? 'Needs manager' : p ? 'Discount' : 'Remove'}</div>
            </button>
          ))}
        </div>
      </Modal>

      <Modal open={split} onClose={() => setSplit(false)} title="Split bill equally">
        <div className="mb-4 flex items-center justify-center gap-4">
          <Button tone="secondary" onClick={() => setSplitN(Math.max(2, splitN - 1))}><Minus size={16} /></Button>
          <div className="text-center"><div className="text-3xl font-extrabold tabular">{splitN}</div><div className="text-xs text-ink-400">people</div></div>
          <Button tone="secondary" onClick={() => setSplitN(Math.min(12, splitN + 1))}><Plus size={16} /></Button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {Array.from({ length: splitN }, (_, i) => (
            <motion.div key={i} layout initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="rounded-xl bg-ink-50 p-3 ring-1 ring-ink-100">
              <div className="text-xs text-ink-400">Guest {i + 1}</div>
              <div className="font-bold tabular">{inr(Math.ceil(t.total / splitN))}</div>
            </motion.div>
          ))}
        </div>
      </Modal>
    </div>
  )
}

/** Mobile and name right in the cart. A known number fills in the name; a new one is saved to Customers. */
function CartCustomer({ name: n0, phone: p0 }: { name: string; phone: string }) {
  const customers = usePos((s) => s.customers)
  const [phone, setPhone] = useState(p0)
  const [name, setName] = useState(n0)
  useEffect(() => setPhone(p0), [p0])
  useEffect(() => setName(n0), [n0])
  const valid = /^[6-9]\d{9}$/.test(phone)
  const known = valid ? customers.find((c) => c.phone.replace(/\D/g, '').slice(-10) === phone) : undefined
  const save = (n = name, p = phone) => {
    if (p && !/^[6-9]\d{9}$/.test(p)) return
    if (n.trim() === n0 && p === p0) return
    usePos.getState().setCustomer(n.trim(), p)
  }
  return (
    <div className="flex gap-2 border-b border-ink-100 px-3 py-2">
      <div className="relative w-[44%] shrink-0">
        <Smartphone size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-400" />
        <input
          inputMode="numeric"
          aria-label="Customer mobile"
          value={phone}
          placeholder="Mobile"
          onChange={(e) => {
            const p = e.target.value.replace(/\D/g, '').slice(-10)
            setPhone(p)
            const k = /^[6-9]\d{9}$/.test(p) ? customers.find((c) => c.phone.replace(/\D/g, '').slice(-10) === p) : undefined
            if (k && !name) (setName(k.name), save(k.name, p))
            else if (/^[6-9]\d{9}$/.test(p)) save(name, p)
            else if (!p) save(name, '')
          }}
          onBlur={() => save()}
          className={cn(inputCls, 'h-9 pl-8 text-[13px]', phone && !valid && 'ring-rose-300 focus:ring-rose-400')}
        />
      </div>
      <div className="relative min-w-0 flex-1">
        <UserRound size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-400" />
        <input aria-label="Customer name" value={name} placeholder={known ? known.name : 'Customer name'} onChange={(e) => setName(e.target.value)} onBlur={() => save()} onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()} className={cn(inputCls, 'h-9 pl-8 text-[13px]')} />
        {known && <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded-full bg-brand-50 px-1.5 text-[10px] font-bold text-brand-700">{known.orders ? `${known.orders} visits` : 'Saved'}</span>}
      </div>
    </div>
  )
}

function CustomerForm({ name: n0, phone: p0, buyer: b0, onSave }: { name: string; phone: string; buyer?: { gstin: string; name: string }; onSave: (name: string, phone: string, buyer?: { gstin: string; name: string }) => void }) {
  const [name, setName] = useState(n0)
  const [phone, setPhone] = useState(p0)
  const [b2b, setB2b] = useState(!!b0)
  const [gstin, setGstin] = useState(b0?.gstin ?? '')
  const [legal, setLegal] = useState(b0?.name ?? '')
  const gstOk = !b2b || (isGstin(gstin) && legal.trim().length > 1)
  const ok = (!phone || /^[6-9]\d{9}$/.test(phone)) && gstOk
  const own = useOps((s) => s.outlet.gstin)
  const inter = b2b && isGstin(gstin) && stateOf(own) && stateOf(gstin) !== stateOf(own)
  return (
    <form onSubmit={(e) => (e.preventDefault(), ok && onSave(name.trim(), phone, b2b ? { gstin: gstin.trim().toUpperCase(), name: legal.trim() } : undefined))} className="space-y-3">
      <p className="text-sm text-ink-500">With a mobile number the guest gets this bill on their phone and earns loyalty points and a stamp when it is paid.</p>
      <Field label="Mobile number"><input autoFocus inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(-10))} placeholder="98100 00000" className={inputCls} /></Field>
      <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Guest name" className={inputCls} /></Field>
      <label className="flex items-center justify-between gap-2 rounded-xl bg-ink-50 p-3 text-sm font-bold ring-1 ring-ink-100">
        <span>Business bill (B2B)<span className="block text-[11px] font-medium text-ink-400">Prints the guest's GSTIN on the bill for their input tax credit.</span></span>
        <input type="checkbox" checked={b2b} onChange={(e) => setB2b(e.target.checked)} className="size-5 accent-brand-500" />
      </label>
      {b2b && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Guest's GSTIN"><input value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 15))} placeholder="07ABCDE1234F1Z5" className={cn(inputCls, 'font-mono uppercase', gstin.length === 15 && !isGstin(gstin) && 'ring-rose-300')} /></Field>
          <Field label="Legal / trade name"><input value={legal} onChange={(e) => setLegal(e.target.value)} placeholder="Company name" className={inputCls} /></Field>
          {inter && <p className="text-xs font-semibold text-saffron-600 sm:col-span-2">Different state: this bill will carry IGST instead of CGST + SGST.</p>}
        </div>
      )}
      {phone && !/^[6-9]\d{9}$/.test(phone) && <p className="text-xs font-semibold text-rose-600">Enter a 10-digit Indian mobile number.</p>}
      {!gstOk && gstin.length === 15 && <p className="text-xs font-semibold text-rose-600">Check the GSTIN and enter the business name.</p>}
      <div className="flex gap-2">
        {(n0 || p0 || b0) && <Button type="button" onClick={() => onSave('', '', undefined)}>Remove</Button>}
        <Button tone="primary" type="submit" disabled={!ok} className="flex-1">Save</Button>
      </div>
    </form>
  )
}

function NoteEditor({ initial, onSave }: { initial: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(initial)
  const chips = ['Less spicy', 'Extra spicy', 'No onion', 'No garlic', 'Jain', 'Pack separately']
  return (
    <div>
      <textarea autoFocus value={v} onChange={(e) => setV(e.target.value)} rows={3} className={cn(inputCls, 'h-auto py-2')} placeholder="Type a note for the kitchen" />
      <div className="mt-2 flex flex-wrap gap-1.5">
        {chips.map((c) => (
          <button key={c} onClick={() => setV(v ? `${v}, ${c}` : c)} className="rounded-full bg-ink-100 px-2.5 py-1 text-xs font-semibold text-ink-600 hover:bg-ink-200">{c}</button>
        ))}
      </div>
      <Button tone="primary" className="mt-4 w-full" onClick={() => onSave(v.trim())}>Save note</Button>
    </div>
  )
}

export default function Pos() {
  const { menu, favourites, toggleFav, addItem, draft, setDraft, held, resumeHeld, reorderLast, screen } = usePos()
  const addingTo = usePos((s) => (s.draft.orderId ? openOrderOf(s.draft, s.orders) : undefined))
  const rawCats = usePos((s) => s.categories)
  const categories = useMemo(() => sortedCategories(rawCats), [rawCats])
  const [cat, setCat] = useState<Cat>('all')
  const [q, setQ] = useState('')
  const [custom, setCustom] = useState<MenuItem | null>(null)
  const [tablePick, setTablePick] = useState(false)
  const [heldOpen, setHeldOpen] = useState(false)
  const [mobileCart, setMobileCart] = useState(false)
  // Opening an order from Orders to add items starts on the menu, not on a cart left open earlier.
  useEffect(() => {
    if (draft.orderId) setMobileCart(false)
  }, [draft.orderId])
  // Phone and tablet: the whole page scrolls as one, and the app's top header scrolls away with it.
  const setHeaderShift = (y: number) => document.documentElement.style.setProperty('--hdr-shift', `${window.innerWidth < 1024 ? Math.min(Math.max(0, y), 64) : 0}px`)
  useEffect(() => () => setHeaderShift(0), [])
  const searchRef = useRef<HTMLInputElement>(null)

  const items = useMemo(() => {
    const s = q.trim().toLowerCase()
    return menu.filter((m) => {
      if (s) return m.code.toLowerCase().startsWith(s) || m.name.toLowerCase().includes(s)
      if (cat === 'all') return true
      if (cat === 'fav') return favourites.includes(m.id)
      return m.category === cat
    })
  }, [menu, cat, q, favourites])

  const inCart = useMemo(() => {
    const m = new Map<string, number>()
    for (const l of draft.lines) m.set(l.itemId, (m.get(l.itemId) ?? 0) + l.qty)
    return m
  }, [draft.lines])

  const [weighing, setWeighing] = useState<MenuItem | null>(null)
  // Inventory › Alerts can make dishes sold out when an ingredient can't make one more plate.
  const ops = useOps()
  const blockOut = ops.outlet.inventory?.blockWhenOut ?? inventoryDefaults.blockWhenOut
  const noStock = useMemo(() => {
    if (!blockOut) return new Set<string>()
    return new Set(menu.filter((m) => portionsLeft(m.id, ops) < (m.soldBy ? 0.05 : 1)).map((m) => m.id))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blockOut, menu, ops.rawMaterials, ops.recipes, ops.recipeMeta])
  const onAdd = (m: MenuItem) => {
    if (noStock.has(m.id)) return usePos.getState().toast({ title: `${m.name} is sold out`, body: 'An ingredient ran out. Restock it in Inventory.', tone: 'warn' })
    if (m.soldBy) setWeighing(m)
    else if (m.variants || m.addOns) setCustom(m)
    else addItem(m)
  }

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (screen !== 'pos' || usePos.getState().locked) return
      const target = e.target as HTMLElement
      if (e.key === '/' && target.tagName !== 'INPUT' && target.tagName !== 'TEXTAREA') (e.preventDefault(), searchRef.current?.focus())
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [screen])

  const t = totals(draft.lines, draft.discountPct)
  const channelIcon = { 'Dine In': UtensilsCrossed, Takeaway: ShoppingBag, Delivery: Bike }

  return (
    <div className="flex h-full gap-3 p-0 lg:p-3">
      {/* categories: sidebar on desktop */}
      <aside className="card hidden w-52 shrink-0 flex-col overflow-hidden p-2 xl:flex">
        <div className="scroll-thin -mr-1 min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-1">
        {([{ id: 'all', name: 'All items', emoji: '🍽️' }, { id: 'fav', name: 'Favourites', emoji: '❤️' }, ...categories] as { id: Cat; name: string; emoji: string }[]).map((c) => {
          const count = c.id === 'all' ? menu.length : c.id === 'fav' ? favourites.length : menu.filter((m) => m.category === c.id).length
          const active = cat === c.id && !q
          return (
            <button key={c.id} onClick={() => (setCat(c.id), setQ(''))} className={cn('relative flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13.5px] font-semibold transition-colors', active ? 'text-brand-800' : 'text-ink-600 hover:bg-ink-50')}>
              {active && <motion.span layoutId="cat-pill" transition={spring} className="absolute inset-0 rounded-xl bg-brand-50 ring-1 ring-brand-100" />}
              <span className="relative text-lg">{c.emoji}</span>
              <span className="relative flex-1 truncate">{c.name}</span>
              <span className={cn('relative text-xs tabular', active ? 'text-brand-600' : 'text-ink-300')}>{count}</span>
            </button>
          )
        })}
        </div>
        <div className="mt-2 shrink-0 rounded-2xl bg-gradient-to-br from-brand-500 to-brand-700 p-3 text-white">
          <div className="text-xs font-bold opacity-80">Keyboard billing</div>
          <div className="mt-1 space-y-0.5 text-[11px] opacity-90">
            <div><kbd className="font-bold">/</kbd> search · <kbd className="font-bold">Enter</kbd> add</div>
            <div><kbd className="font-bold">F9</kbd> KOT · <kbd className="font-bold">F10</kbd> Pay</div>
            <div><kbd className="font-bold">Ctrl K</kbd> anything</div>
          </div>
        </div>
      </aside>

      {/* item area */}
      <div className="scroll-thin flex min-w-0 flex-1 flex-col max-lg:overflow-y-auto max-lg:overscroll-contain" onScroll={(e) => setHeaderShift(e.currentTarget.scrollTop)}>
        <div className="space-y-2 px-3 pt-3 lg:px-0 lg:pt-0">
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              id="pos-channel"
              className="flex w-full sm:inline-flex sm:w-auto [&>button]:flex-1 sm:[&>button]:flex-none [&>button>span]:justify-center"
              value={(['Dine In', 'Takeaway', 'Delivery'].includes(draft.channel) ? draft.channel : 'Dine In') as 'Dine In' | 'Takeaway' | 'Delivery'}
              onChange={(c: Channel) => setDraft({ channel: c, tableId: c === 'Dine In' ? draft.tableId : undefined, orderId: undefined })}
              options={(['Dine In', 'Takeaway', 'Delivery'] as const).map((c) => {
                const I = channelIcon[c]
                return { value: c, label: <><I size={14} /><span className="hidden sm:inline">{c}</span><span className="sm:hidden">{c.split(' ')[0]}</span></> }
              })}
            />
            <AnimatePresence>
              {addingTo && (
                <motion.div key="adding" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} transition={softSpring} className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-xl bg-brand-500 pr-1 pl-3 text-[13px] font-bold text-white shadow-(--shadow-glow) sm:flex-none" data-testid="adding-to">
                  <PlusCircle size={15} className="shrink-0" />
                  <span className="truncate whitespace-nowrap">Adding to {orderLabel(addingTo)}{addingTo.customer && <span className="font-semibold opacity-85"> · {addingTo.customer}</span>}</span>
                  <button aria-label="Start a new order instead" title="Start a new order instead" onClick={() => setDraft({ orderId: undefined })} className="ml-auto grid size-8 shrink-0 place-items-center rounded-lg hover:bg-white/20"><X size={15} /></button>
                </motion.div>
              )}
              {draft.channel === 'Dine In' && !addingTo && (
                <motion.button initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} onClick={() => setTablePick(true)} className={cn('flex h-10 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl px-3 sm:flex-none text-[13px] font-bold ring-1 transition', draft.tableId ? 'bg-brand-500 text-white ring-brand-500' : 'bg-saffron-50 text-saffron-600 ring-saffron-400/60')}>
                  <Armchair size={15} className="shrink-0" /> <span className="truncate whitespace-nowrap">{draft.tableId ? `Table ${draft.tableId}` : <><span className="sm:hidden">Table</span><span className="hidden sm:inline">Select table</span></>}</span> <ChevronDown size={14} className="shrink-0" />
                </motion.button>
              )}
            </AnimatePresence>
            <div className={cn('flex h-10 items-center gap-1 rounded-xl bg-white px-1 ring-1 ring-ink-200', addingTo && 'hidden')}>
              <Users size={15} className="ml-2 text-ink-400" />
              <button onClick={() => setDraft({ guests: Math.max(1, draft.guests - 1) })} className="grid size-7 place-items-center rounded-lg hover:bg-ink-100"><Minus size={13} /></button>
              <span className="w-5 text-center text-sm font-bold tabular">{draft.guests}</span>
              <button onClick={() => setDraft({ guests: draft.guests + 1 })} className="grid size-7 place-items-center rounded-lg hover:bg-ink-100"><Plus size={13} /></button>
            </div>
            <div className="ml-auto flex shrink-0 gap-2 xl:order-last xl:ml-0">
              <Show id="pos.held"><Button tone="secondary" onClick={() => setHeldOpen(true)} className="relative">
                <PauseCircle size={16} /> <span className="hidden sm:inline">Held</span>
                {held.length > 0 && <span className="grid size-5 place-items-center rounded-full bg-saffron-400 text-[10px] font-bold text-ink-900">{held.length}</span>}
              </Button></Show>
              <Show id="pos.lastbill"><Button tone="secondary" onClick={reorderLast} title="Re-order last bill"><RotateCcw size={16} /> <span className="hidden md:inline">Last bill</span></Button></Show>
            </div>
          <div className="relative w-full xl:order-none xl:w-auto xl:min-w-56 xl:flex-1">
            <Search size={17} className="absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-400" />
            <input
              ref={searchRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && items[0]) (onAdd(items[0]), setQ(''))
                if (e.key === 'Escape') (setQ(''), searchRef.current?.blur())
              }}
              placeholder="Search name or code (BC, PT…)  press /"
              className={cn(inputCls, 'h-10 pl-10 shadow-(--shadow-card)')}
            />
            {q && items[0] && <span className="pointer-events-none absolute top-1/2 right-3 hidden -translate-y-1/2 rounded-md bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand-700 sm:block">Enter → {items[0].name}</span>}
          </div>
          </div>
          {/* categories: chips on tablet/phone */}
          <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3 xl:hidden">
            {([{ id: 'all', name: 'All', emoji: '🍽️' }, { id: 'fav', name: 'Favourites', emoji: '❤️' }, ...categories] as { id: Cat; name: string; emoji: string }[]).map((c) => {
              const active = cat === c.id && !q
              return (
                <button key={c.id} onClick={() => (setCat(c.id), setQ(''))} className={cn('relative flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold ring-1 transition-colors', active ? 'text-white ring-brand-500' : 'bg-white text-ink-600 ring-ink-200')}>
                  {active && <motion.span layoutId="cat-chip" transition={spring} className="absolute inset-0 rounded-full bg-brand-500" />}
                  <span className="relative">{c.emoji}</span>
                  <span className="relative">{c.name}</span>
                </button>
              )
            })}
          </div>
        </div>

        <div className="scroll-thin mt-3 px-3 pt-1.5 pb-[calc(var(--bb-h)+6rem)] lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-1.5 lg:pb-3">
          <motion.div layout className="grid grid-cols-2 gap-2.5 sm:grid-cols-[repeat(auto-fill,minmax(165px,1fr))]">
            <AnimatePresence mode="popLayout">
              {items.map((m, i) => (
                <ItemCard key={m.id} index={i} item={m} fav={favourites.includes(m.id)} onFav={() => toggleFav(m.id)} onAdd={() => onAdd(m)} qtyInCart={inCart.get(m.id) ?? 0} noStock={noStock.has(m.id)} />
              ))}
            </AnimatePresence>
          </motion.div>
          {items.length === 0 && <Empty icon={cat === 'fav' ? <Star size={26} /> : <Search size={26} />} title={cat === 'fav' ? 'No favourites yet' : 'No items match'} body={cat === 'fav' ? 'Tap the heart on any item to pin it here.' : 'Try another name or short code.'} />}
        </div>
      </div>

      {/* cart: side panel on desktop */}
      <aside className="card hidden w-[380px] shrink-0 overflow-hidden lg:block 2xl:w-[420px]">
        <CartPanel />
      </aside>

      {/* cart: floating bar + sheet on phone/tablet */}
      <AnimatePresence>
        {!mobileCart && (
          <motion.button
            initial={{ y: 100, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 100, opacity: 0 }}
            transition={softSpring}
            onClick={() => setMobileCart(true)}
            className="fixed inset-x-3 bottom-[calc(var(--bb-h)+0.6rem)] z-30 mx-auto flex max-w-lg items-center gap-3 rounded-2xl bg-brand-500 px-4 py-3 text-white shadow-(--shadow-glow) lg:hidden"
          >
            <span className="relative grid size-9 place-items-center rounded-xl bg-white/20">
              <ShoppingBag size={18} />
              <AnimatePresence mode="popLayout">
                <motion.span key={t.count} initial={{ scale: 0.4 }} animate={{ scale: 1 }} transition={spring} className="tabular absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-saffron-400 text-[10px] font-extrabold text-ink-900">{t.count}</motion.span>
              </AnimatePresence>
            </span>
            <span className="flex-1 text-left">
              <span className="block truncate text-[11px] font-semibold opacity-80">{addingTo ? `Adding to ${orderLabel(addingTo)}` : <>{draft.channel}{draft.tableId && ` · ${draft.tableId}`}</>}</span>
              <AnimatedNumber value={t.total} format={(n) => inr(Math.round(n))} className="text-lg font-extrabold" />
            </span>
            <span className="flex items-center gap-1 text-sm font-bold">View cart <ChevronUp size={16} /></span>
          </motion.button>
        )}
      </AnimatePresence>
      {createPortal(<AnimatePresence>
        {mobileCart && (
          <div className="fixed inset-0 z-50 flex items-end lg:hidden">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMobileCart(false)} className="absolute inset-0 bg-ink-900/40" />
            <motion.div initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={softSpring} drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.5 }} onDragEnd={(_, i) => i.offset.y > 120 && setMobileCart(false)} className="relative h-[88dvh] w-full overflow-hidden rounded-t-[28px] bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl">
              <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-ink-200" />
              <CartPanel onClose={() => setMobileCart(false)} />
            </motion.div>
          </div>
        )}
      </AnimatePresence>, document.body)}

      <CustomiseModal item={custom} onClose={() => setCustom(null)} />
      <WeightModal item={weighing} onClose={() => setWeighing(null)} />
      <TablePicker open={tablePick} onClose={() => setTablePick(false)} />
      <Modal open={heldOpen} onClose={() => setHeldOpen(false)} title="Held orders">
        {held.length === 0 ? (
          <Empty icon={<PauseCircle size={26} />} title="Nothing on hold" body="Use Hold in the cart to park an order and serve the next guest." />
        ) : (
          <div className="space-y-2">
            {held.map((h) => (
              <motion.button layout key={h.id} onClick={() => (resumeHeld(h.id), setHeldOpen(false))} className="flex w-full items-center gap-3 rounded-2xl p-3 text-left ring-1 ring-ink-200 hover:bg-ink-50">
                <span className="grid size-10 place-items-center rounded-xl bg-saffron-50 text-saffron-600"><LayoutGrid size={18} /></span>
                <span className="flex-1">
                  <span className="block text-sm font-bold">{h.channel}{h.tableId && ` · ${h.tableId}`}</span>
                  <span className="block truncate text-xs text-ink-400">{h.lines.map((l) => `${l.qty}× ${l.name}`).join(', ')}</span>
                </span>
                <span className="font-bold tabular">{inr(totals(h.lines).total)}</span>
              </motion.button>
            ))}
          </div>
        )}
      </Modal>
    </div>
  )
}
