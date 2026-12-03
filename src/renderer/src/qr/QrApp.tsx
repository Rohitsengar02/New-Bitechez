import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Search, Plus, Minus, ShoppingBag, X, BellRing, Receipt, GlassWater, CheckCircle2, ChefHat, Flame, UtensilsCrossed, Star, Sparkles, Clock,
  UtensilsCrossed as MenuIcon, ClipboardList, Gift, User, Phone, ArrowRight, ArrowLeft, Delete, LogOut, Pencil, KeyRound, RotateCcw, Ticket,
  Crown, Heart, ExternalLink, CreditCard, Loader2, AlertCircle, Cake, Coins, Stamp, ShieldCheck, MessageSquareText, ChevronRight, Utensils, SprayCan, Package, Baby, Check, Send, Gamepad2, Download, Share2
} from 'lucide-react'
import { withWeightSizes } from '@/lib/weight'
import { menu as seedMenu, categories as seedCategories, GST_RATE, type MenuItem, type CategoryId, type Category } from '@/data/seed'
import { mediaSrc } from '@/lib/media'
import { sendQr, fetchStatus, onStatus, servedByCounter, fetchMenuFromCounter, cloudOutlet, fetchCloudMenu, type QrStage } from '@/lib/qr'
import { VegDot, Badge, spring, softSpring } from '@/components/ui'
import { payFromQr, fetchQrBill, providerName, type QrBill } from '@/lib/gatewayCheckout'
import { Logo } from '@/components/Shell'
import { inr, cn } from '@/lib/format'
import {
  findGuest, createGuest, checkPin, resetPin, saveGuest, recordVisit, sessionPhone, setSession, tierOf, code,
  STAMPS_FOR_GIFT, STAMP_MIN_ORDER, STAMP_GIFT, POINTS_PER_RUPEES, redeemOptions, type Guest, type Visit
} from './guest'
import { lp, LpError, pendingRef, type CloudGuest, type Referral } from './loyalty'
import { billsPdf, downloadBlob, type PdfBill } from '@/lib/billPdf'

const GameZone = lazy(() => import('./games/GameZone'))

/** The restaurant's loyalty rules: from the server for internet QR codes, else the built-in demo rules. */
const rulesOf = (g: Guest) =>
  (g as CloudGuest).server?.rules ?? { stampsForGift: STAMPS_FOR_GIFT, stampMin: STAMP_MIN_ORDER, gift: STAMP_GIFT, rupeesPerPoint: POINTS_PER_RUPEES, redeem: redeemOptions, welcome: 50, on: true }
const isCloud = (g: Guest): g is CloudGuest => !!(g as CloudGuest).server

// ------------------------------------------------------------------ helpers

interface CartLine { key: string; item: MenuItem; variant?: string; price: number; qty: number }
interface Placed { ref: string; at: number; total: number; lines: { name: string; qty: number; price: number }[] }

const ease = [0.22, 1, 0.36, 1] as const
type ReqKind = 'Service' | 'Bill' | 'Refill' | 'Assistance' | 'Special'
type RequestFn = (kind: ReqKind, note: string, msg?: string) => void | Promise<void>
const SESSION_ORDERS = (t: string) => `bitechez-qr-session-${t}`
const field = 'h-12 w-full rounded-2xl bg-white px-4 text-[15px] ring-1 ring-ink-200 outline-none transition placeholder:text-ink-300 focus:ring-2 focus:ring-brand-400'

function loadMenu(): MenuItem[] {
  try {
    const st = JSON.parse(localStorage.getItem('bitechez-pos') ?? 'null')
    if (st?.state?.menu?.length) return st.state.menu
  } catch {
    /* ignore */
  }
  return seedMenu
}

function loadCategories(): Category[] {
  try {
    const st = JSON.parse(localStorage.getItem('bitechez-pos') ?? 'null')
    if (Array.isArray(st?.state?.categories)) return st.state.categories
  } catch {
    /* ignore */
  }
  return seedCategories
}

/** The restaurant's categories, in their order. Set once the menu is loaded. */
let categories: Category[] = []
const setCategories = (list: Category[]) => (categories = [...list].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)))

function loadOutlet(): { name: string; googleReviewUrl?: string; address?: string } {
  try {
    const o = JSON.parse(localStorage.getItem('bitechez-ops') ?? 'null')?.state?.outlet
    if (o?.name) return o
  } catch {
    /* ignore */
  }
  return { name: 'BiteChez' }
}

const reviewUrl = (o: { name: string; googleReviewUrl?: string; address?: string }) =>
  o.googleReviewUrl || `https://www.google.com/search?q=${encodeURIComponent(`${o.name} ${o.address ?? ''} reviews`)}`

const greeting = () => {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

function Food({ item, className }: { item: MenuItem; className?: string }) {
  return (
    <div className={cn('grid place-items-center overflow-hidden rounded-2xl', className)} style={{ background: `radial-gradient(circle at 50% 60%, hsl(${item.hue} 95% 88%), hsl(${item.hue} 80% 95%))` }}>
      {item.image ? <img src={mediaSrc(item.image)} alt={item.name} loading="lazy" className="size-full rounded-[inherit] object-cover" /> : item.emoji}
    </div>
  )
}

// ------------------------------------------------------------------ PIN pad

function PinPad({ value, onChange, shake, label }: { value: string; onChange: (v: string) => void; shake?: number; label: string }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) onChange(value.length < 4 ? value + e.key : value)
      if (e.key === 'Backspace') onChange(value.slice(0, -1))
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [value, onChange])
  return (
    <div>
      <div className="mb-1 text-center text-sm font-semibold text-ink-500">{label}</div>
      <motion.div key={shake} animate={shake ? { x: [0, -10, 10, -8, 8, 0] } : {}} transition={{ duration: 0.35 }} className="my-5 flex justify-center gap-3.5">
        {[0, 1, 2, 3].map((i) => (
          <motion.span key={i} animate={{ scale: value.length > i ? 1.15 : 1 }} transition={spring} className={cn('size-4 rounded-full transition-colors', value.length > i ? 'bg-brand-500' : 'bg-ink-200')} />
        ))}
      </motion.div>
      <div className="mx-auto grid max-w-[300px] grid-cols-3 gap-2.5">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((k) =>
          k === '' ? <span key="b" /> : (
            <motion.button key={k} type="button" whileTap={{ scale: 0.9 }} transition={spring} onClick={() => onChange(k === 'del' ? value.slice(0, -1) : value.length < 4 ? value + k : value)} className="grid h-15 place-items-center rounded-2xl bg-white text-2xl font-bold text-ink-800 shadow-(--shadow-card) ring-1 ring-ink-100 active:bg-ink-50" aria-label={k === 'del' ? 'Delete' : k}>
              {k === 'del' ? <Delete size={22} /> : k}
            </motion.button>
          )
        )}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ login gate

function Gate({ table, outlet, onIn }: { table: string; outlet: { name: string }; onIn: (g: Guest) => void }) {
  type Step = 'phone' | 'pin' | 'name' | 'create' | 'confirm' | 'forgot' | 'forgot-pin'
  const [step, setStep] = useState<Step>('phone')
  const [phone, setPhone] = useState('')
  const [pin, setPin] = useState('')
  const [first, setFirst] = useState('')
  const [name, setName] = useState('')
  const [birthday, setBirthday] = useState('')
  const [refCode, setRefCode] = useState(() => pendingRef())
  const [refInfo, setRefInfo] = useState<{ valid: boolean; name?: string; friendOff?: number; minBill?: number } | null>(null)
  const [shake, setShake] = useState(0)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const cloud = !!cloudOutlet()
  const [known, setKnown] = useState<{ exists: boolean; hasPin: boolean; name: string } | null>(null)
  const existing = cloud ? (known?.hasPin ? { name: known.name } : undefined) : findGuest(phone)
  const valid = /^[6-9]\d{9}$/.test(phone)
  const next = async () => {
    if (!valid) return
    if (!cloud) return go(existing ? 'pin' : 'name')
    setBusy(true)
    try {
      const k = await lp.lookup(phone)
      setKnown(k)
      if (k.exists && !k.hasPin && k.name) setName(k.name)
      go(k.hasPin ? 'pin' : 'name')
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const fail = (m: string) => (setErr(m), setShake((s) => s + 1), setTimeout(() => setPin(''), 300))

  // PIN entry finishes on the 4th digit
  useEffect(() => {
    if (pin.length < 4) return
    const run = async () => {
      if (step === 'pin' && cloud) {
        await lp.login(phone, pin).then(onIn).catch((e: Error) => fail(e.message))
      } else if (step === 'pin') {
        if (await checkPin(phone, pin)) (setSession(phone), onIn(findGuest(phone)!))
        else fail('Wrong PIN. Try again.')
      } else if (step === 'create') {
        if (/^(\d)\1{3}$/.test(pin) || pin === '1234') return fail('Pick something harder to guess.')
        setFirst(pin)
        setPin('')
        setErr('')
        setStep('confirm')
      } else if (step === 'confirm') {
        if (pin !== first) return (fail("PINs don't match. Start again."), setTimeout(() => (setFirst(''), setStep('create')), 600))
        if (cloud) await lp.register(phone, name || 'Guest', pin, birthday || undefined, refInfo?.valid ? refCode : undefined).then(onIn).catch((e: Error) => fail(e.message))
        else onIn(await createGuest(phone, name || 'Guest', pin, birthday || undefined))
      } else if (step === 'forgot-pin') {
        await resetPin(phone, pin)
        setSession(phone)
        onIn(findGuest(phone)!)
      }
    }
    void run()
  }, [pin]) // eslint-disable-line react-hooks/exhaustive-deps

  const go = (s: Step) => (setErr(''), setPin(''), setStep(s))
  const back = () => go(step === 'confirm' ? 'create' : step === 'create' ? 'name' : step === 'forgot-pin' ? 'forgot' : step === 'forgot' ? 'pin' : 'phone')

  return (
    <div className="min-h-dvh bg-ink-50">
      <div className="relative overflow-hidden bg-gradient-to-br from-brand-500 via-brand-600 to-brand-800 px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-16 text-white">
        <motion.div animate={{ rotate: 360 }} transition={{ duration: 60, repeat: Infinity, ease: 'linear' }} className="absolute -top-24 -right-24 size-72 rounded-full border-[40px] border-white/5" />
        <div className="absolute -bottom-16 -left-10 size-48 rounded-full bg-saffron-400/25 blur-2xl" />
        <div className="relative flex items-center justify-between">
          {step === 'phone' ? <div className="rounded-2xl bg-white/95 px-2.5 py-1.5 text-ink-900"><Logo /></div> : (
            <button onClick={back} className="grid size-10 place-items-center rounded-xl bg-white/15 ring-1 ring-white/25" aria-label="Back"><ArrowLeft size={20} /></button>
          )}
          <span className="rounded-full bg-white/15 px-3 py-1.5 text-sm font-bold ring-1 ring-white/25 backdrop-blur">Table {table}</span>
        </div>
        <motion.div key={step} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease }} className="relative mt-7">
          <div className="text-sm font-semibold text-white/75">Welcome to {outlet.name}</div>
          <h1 className="mt-1 text-[28px] leading-tight font-extrabold">
            {step === 'phone' && <>Order, earn stamps<br />and collect rewards</>}
            {step === 'pin' && <>Welcome back, {existing?.name.split(' ')[0]}</>}
            {step === 'name' && <>Nice to meet you</>}
            {(step === 'create' || step === 'confirm') && <>Set a 4-digit PIN</>}
            {(step === 'forgot' || step === 'forgot-pin') && <>Reset your PIN</>}
          </h1>
        </motion.div>
      </div>

      <div className="relative -mt-9 px-4 pb-10">
        <motion.div layout className="mx-auto max-w-md rounded-[28px] bg-white p-5 shadow-(--shadow-lift) ring-1 ring-ink-100">
          <AnimatePresence mode="wait">
            <motion.div key={step} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.22 }}>
              {step === 'phone' && (
                <form onSubmit={(e) => (e.preventDefault(), void next())} className="space-y-4">
                  <label className="block">
                    <span className="mb-1.5 block text-sm font-bold text-ink-700">Mobile number</span>
                    <div className="relative">
                      <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-[15px] font-bold text-ink-500">+91</span>
                      <input autoFocus value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} inputMode="numeric" autoComplete="tel-national" placeholder="98100 00000" className={cn(field, 'pl-13 text-lg font-semibold tracking-wide')} />
                    </div>
                  </label>
                  {err && step === 'phone' && <p className="text-center text-sm font-semibold text-rose-500">{err}</p>}
                  <button type="submit" disabled={!valid || busy} className="flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-brand-500 text-base font-bold text-white shadow-(--shadow-glow) transition disabled:opacity-40 disabled:shadow-none">{busy ? <Loader2 size={18} className="animate-spin" /> : <>Continue <ArrowRight size={18} /></>}</button>
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    {[[Stamp, `${STAMPS_FOR_GIFT} stamps`, 'free gift'], [Coins, 'Earn points', 'on every order'], [Gift, 'Birthday', 'treat']].map(([I, a, b], i) => {
                      const Ic = I as typeof Gift
                      return (
                        <div key={i} className="rounded-2xl bg-ink-50 p-2.5 text-center">
                          <Ic size={18} className="mx-auto text-brand-600" />
                          <div className="mt-1 text-[11px] font-bold">{a as string}</div>
                          <div className="text-[10px] text-ink-400">{b as string}</div>
                        </div>
                      )
                    })}
                  </div>
                  <p className="flex items-center justify-center gap-1.5 text-[11px] text-ink-400"><ShieldCheck size={13} /> Your number is only used for bills and rewards.</p>
                </form>
              )}
              {step === 'name' && (
                <form onSubmit={(e) => (e.preventDefault(), name.trim().length >= 2 && go('create'))} className="space-y-4">
                  <p className="text-sm text-ink-500">{known?.exists ? <>Welcome back with <b className="text-ink-800">+91 {phone}</b>. Set a PIN to see your stamps, points and bills.</> : <>First visit with <b className="text-ink-800">+91 {phone}</b>. Tell us your name and we'll start your stamp card.</>}</p>
                  <label className="block"><span className="mb-1.5 block text-sm font-bold text-ink-700">Your name</span><input autoFocus value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" placeholder="Your name" className={field} /></label>
                  <label className="block"><span className="mb-1.5 flex items-center gap-1.5 text-sm font-bold text-ink-700">Birthday <span className="text-xs font-semibold text-ink-400">optional · for a treat</span></span><input type="date" value={birthday} onChange={(e) => setBirthday(e.target.value)} className={field} /></label>
                  {cloud && !known?.exists && <FriendCode value={refCode} onChange={setRefCode} info={refInfo} setInfo={setRefInfo} />}
                  <button type="submit" disabled={name.trim().length < 2} className="flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-brand-500 text-base font-bold text-white shadow-(--shadow-glow) disabled:opacity-40">Next <ArrowRight size={18} /></button>
                </form>
              )}
              {(step === 'pin' || step === 'create' || step === 'confirm' || step === 'forgot-pin') && (
                <div>
                  <PinPad value={pin} onChange={(v) => (setPin(v), setErr(''))} shake={shake} label={step === 'pin' ? `Enter the PIN for +91 ${phone}` : step === 'confirm' ? 'Enter the same PIN again' : step === 'forgot-pin' ? 'Choose a new PIN' : "You'll use it to log in next time"} />
                  <AnimatePresence>{err && <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-3 text-center text-sm font-semibold text-rose-500">{err}</motion.p>}</AnimatePresence>
                  {step === 'pin' && <button onClick={() => go('forgot')} className="mx-auto mt-4 block text-sm font-bold text-brand-600">Forgot PIN?</button>}
                </div>
              )}
              {step === 'forgot' && cloud && (
                <div className="space-y-4">
                  <p className="text-sm text-ink-500">For your safety, the staff reset PINs. Your stamps, points and bills for <b className="text-ink-800">+91 {phone}</b> stay safe, and you choose a new PIN right after.</p>
                  <button onClick={() => (sendQr({ type: 'request', table, kind: 'Assistance', note: `Guest +91 ${phone} forgot their PIN. Reset it in Customers.`, at: Date.now() }).catch(() => false), setErr(''), go('phone'), setPhone(''))} className="flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-brand-500 font-bold text-white">Ask the staff to reset it <ArrowRight size={18} /></button>
                </div>
              )}
              {step === 'forgot' && !cloud && (
                <div className="space-y-4">
                  <p className="text-sm text-ink-500">Your stamp card for <b className="text-ink-800">+91 {phone}</b> is saved on this phone. Choose a new PIN to keep using it.</p>
                  <button onClick={() => go('forgot-pin')} className="flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-brand-500 font-bold text-white">Choose a new PIN <ArrowRight size={18} /></button>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </motion.div>
        {step === 'create' && <p className="mx-auto mt-4 max-w-md text-center text-xs text-ink-400">You get {50} welcome points when you finish.</p>}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ order tracker

const stages: { id: QrStage; label: string; icon: typeof ChefHat }[] = [
  { id: 'received', label: 'Received', icon: CheckCircle2 },
  { id: 'preparing', label: 'Cooking', icon: Flame },
  { id: 'ready', label: 'Ready', icon: ChefHat },
  { id: 'served', label: 'Served', icon: UtensilsCrossed }
]

function Tracker({ order, stage }: { order: Placed; stage: QrStage | null }) {
  const waiting = stage === 'waiting'
  const idx = stage === 'paid' ? 3 : waiting ? -1 : Math.max(0, stages.findIndex((s) => s.id === (stage ?? 'received')))
  if (stage === 'rejected')
    return (
      <div className="rounded-3xl bg-white p-4 shadow-(--shadow-card) ring-1 ring-saffron-200">
        <div className="flex items-center justify-between">
          <div className="text-sm font-bold">Order #{order.ref.slice(-4).toUpperCase()}</div>
          <Badge tone="amber">Not accepted</Badge>
        </div>
        <p className="mt-2 text-[13px] text-ink-600">Sorry, the restaurant could not take this order right now. Please ask a staff member, or order something else.</p>
        <div className="mt-3 space-y-0.5 border-t border-dashed border-ink-100 pt-2 text-[12.5px] text-ink-400 line-through">
          {order.lines.map((l, i) => <div key={i} className="flex justify-between"><span>{l.qty}× {l.name}</span><span className="tabular">{inr(l.qty * l.price)}</span></div>)}
        </div>
      </div>
    )
  return (
    <div className="rounded-3xl bg-white p-4 shadow-(--shadow-card) ring-1 ring-ink-100">
      <div className="mb-3 flex items-center justify-between">
        <div className="text-sm font-bold">Order #{order.ref.slice(-4).toUpperCase()}</div>
        <span className="flex items-center gap-1 text-[11px] text-ink-400"><Clock size={11} />{new Date(order.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</span>
      </div>
      <div className="relative flex justify-between">
        <div className="absolute top-4 right-6 left-6 h-1 rounded-full bg-ink-100" />
        <motion.div className="absolute top-4 left-6 h-1 rounded-full bg-brand-500" initial={{ width: 0 }} animate={{ width: `calc(${(Math.max(0, idx) / 3) * 100}% - ${(Math.max(0, idx) / 3) * 48}px)` }} transition={{ duration: 0.8, ease }} />
        {stages.map((s, i) => {
          const done = i <= idx
          const Icon = s.icon
          return (
            <div key={s.id} className="relative flex w-12 flex-col items-center gap-1.5 text-center">
              <motion.span animate={{ scale: (i === idx && idx < 3) || (waiting && i === 0) ? [1, 1.15, 1] : 1 }} transition={{ duration: 1.4, repeat: (i === idx && idx < 3) || (waiting && i === 0) ? Infinity : 0 }} className={cn('grid size-9 place-items-center rounded-full ring-4 ring-white', done ? 'bg-brand-500 text-white' : 'bg-ink-100 text-ink-400')}><Icon size={16} /></motion.span>
              <span className={cn('text-[10.5px] leading-tight font-semibold', done ? 'text-ink-800' : 'text-ink-400')}>{s.label}</span>
            </div>
          )
        })}
      </div>
      {waiting && <div className="mt-3 flex items-center gap-2 rounded-xl bg-saffron-50 px-3 py-2 text-[12px] font-semibold text-saffron-700"><Clock size={13} /> Sent. Waiting for the restaurant to accept your order.</div>}
      <div className="mt-3 space-y-0.5 border-t border-dashed border-ink-100 pt-2 text-[12.5px] text-ink-600">
        {order.lines.map((l, i) => <div key={i} className="flex justify-between"><span>{l.qty}× {l.name}</span><span className="tabular">{inr(l.qty * l.price)}</span></div>)}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ stamp card

function StampCard({ g, big }: { g: Guest; big?: boolean }) {
  const r = rulesOf(g)
  return (
    <div className={cn('relative overflow-hidden rounded-3xl bg-gradient-to-br from-saffron-400 to-saffron-500 p-4 text-ink-900', big && 'p-5')}>
      <div className="pointer-events-none absolute -top-10 -right-10 size-40 rounded-full border-[18px] border-white/20" />
      <div className="relative flex items-center justify-between">
        <div>
          <div className="text-xs font-bold text-ink-900/60">Stamp card</div>
          <div className="text-base font-extrabold">{r.stampsForGift - g.stamps === r.stampsForGift && g.cardsCompleted ? 'New card started' : `${r.stampsForGift - g.stamps} more for a free gift`}</div>
        </div>
        <Gift size={big ? 30 : 24} className="text-white drop-shadow" />
      </div>
      <div className="relative mt-3 flex justify-between gap-2">
        {Array.from({ length: r.stampsForGift }).map((_, i) => {
          const on = i < g.stamps
          const last = i === r.stampsForGift - 1
          return (
            <motion.div key={i} initial={false} animate={on ? { scale: [1.4, 1], rotate: [-25, -8] } : { scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 400, damping: 14 }} className={cn('grid aspect-square flex-1 place-items-center rounded-full border-2 border-dashed', on ? 'border-transparent bg-white text-brand-600 shadow-md' : 'border-white/70 bg-white/20 text-white')}>
              {on ? <Stamp size={big ? 22 : 18} strokeWidth={2.4} /> : last ? <Gift size={big ? 20 : 16} /> : <span className="text-xs font-extrabold">{i + 1}</span>}
            </motion.div>
          )
        })}
      </div>
      {big && <p className="relative mt-3 text-xs font-semibold text-ink-900/70">One stamp for each visit with an order of {inr(r.stampMin)} or more. Gift: {r.gift.toLowerCase()}.</p>}
    </div>
  )
}

// ------------------------------------------------------------------ main app

type Tab = 'menu' | 'orders' | 'rewards' | 'profile'

export default function QrApp({ table }: { table: string }) {
  // Internet QR codes carry the outlet id: menu and orders go through the BiteChez server.
  const cloud = useMemo(cloudOutlet, [])
  const local = useMemo(loadOutlet, [])
  const [remote, setRemote] = useState<{ outlet: { name: string; googleReviewUrl?: string; address?: string }; menu: MenuItem[]; categories?: Category[] } | null>(null)
  const [closed, setClosed] = useState('')
  useEffect(() => {
    if (!cloud) return
    fetchCloudMenu(cloud)
      .then((r) => setRemote({ outlet: r.outlet, menu: r.menu as MenuItem[], categories: r.categories as Category[] | undefined }))
      .catch((e: Error) => setClosed(e.message))
  }, [cloud])
  const outlet = remote?.outlet ?? local
  setCategories(remote?.categories ?? (cloud ? seedCategories : loadCategories()))
  const [guest, setGuest] = useState<Guest | null>(() => {
    if (cloud) return lp.cached()
    const p = sessionPhone()
    return p ? findGuest(p) ?? null : null
  })
  // Internet QR: refresh points, stamps and bills from the server (a reset PIN signs the guest out).
  useEffect(() => {
    if (!cloud || !guest) return
    const load = () => lp.me().then(setGuest).catch((e) => e instanceof LpError && e.status === 401 && setGuest(null))
    load()
    const t = setInterval(load, 30_000)
    return () => clearInterval(t)
  }, [cloud, !!guest]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    document.title = `${outlet.name} · Table ${table}`
  }, [outlet.name, table])

  if (cloud && closed)
    return (
      <div className="grid h-dvh place-items-center bg-ink-50 p-6 text-center">
        <div className="max-w-xs">
          <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-white text-ink-400 shadow-(--shadow-card)"><UtensilsCrossed size={26} /></span>
          <div className="mt-4 text-lg font-extrabold">Ordering is closed</div>
          <p className="mt-1 text-sm text-ink-500">{closed}. Please ask a member of staff to take your order.</p>
        </div>
      </div>
    )
  if (cloud && !remote) return <div className="grid h-dvh place-items-center bg-white"><div className="size-10 animate-spin rounded-full border-[3px] border-brand-100 border-t-brand-500" /></div>
  if (!guest) return <Gate table={table} outlet={outlet} onIn={setGuest} />
  return <GuestApp table={table} outlet={outlet} guest={guest} setGuest={setGuest} initialMenu={remote?.menu} />
}

function GuestApp({ table, outlet, guest, setGuest, initialMenu }: { table: string; outlet: { name: string; googleReviewUrl?: string; address?: string }; guest: Guest; setGuest: (g: Guest | null) => void; initialMenu?: MenuItem[] }) {
  const [tab, setTab] = useState<Tab>('menu')
  // Items sold by weight show fixed weights (100 g to 1 kg) as sizes for guests.
  const [menu, setMenu] = useState<MenuItem[]>(() => (initialMenu ?? loadMenu()).map(withWeightSizes))
  const [cart, setCart] = useState<CartLine[]>([])
  const [sheet, setSheet] = useState(false)
  const [pick, setPick] = useState<MenuItem | null>(null)
  const [placed, setPlaced] = useState<Placed[]>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(SESSION_ORDERS(table)) ?? '[]')
    } catch {
      return []
    }
  })
  const [statuses, setStatuses] = useState<Record<string, QrStage>>({})
  const [sending, setSending] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [celebrate, setCelebrate] = useState<null | { stamp: boolean; points: number; gift: boolean; pending?: boolean }>(null)
  const [redeem, setRedeem] = useState<{ points: number; value: number } | null>(null)
  const [games, setGames] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (servedByCounter())
      fetchMenuFromCounter()
        .then((m: (MenuItem & { _cat?: Category })[]) => {
          if (!Array.isArray(m) || !m.length) return
          const cats = new Map<string, Category>()
          for (const x of m) if (x._cat) cats.set(x._cat.id, x._cat)
          if (cats.size) setCategories([...cats.values()])
          setMenu(m.map(withWeightSizes))
        })
        .catch(() => {})
  }, [])
  useEffect(() => {
    try {
      sessionStorage.setItem(SESSION_ORDERS(table), JSON.stringify(placed))
    } catch {
      /* ignore */
    }
  }, [placed, table])
  useEffect(() => {
    if (!placed.length) return
    const poll = async () => {
      const entries = await Promise.all(placed.map(async (p) => [p.ref, await fetchStatus(p.ref)] as const))
      setStatuses((s) => ({ ...s, ...(Object.fromEntries(entries.filter(([, v]) => v)) as Record<string, QrStage>) }))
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
  const go = (t: Tab) => (setTab(t), scroller.current?.scrollTo({ top: 0 }))

  const count = cart.reduce((a, c) => a + c.qty, 0)
  // Game Zone is for the newest order the kitchen is still working on.
  const cooking = placed.find((p) => !['ready', 'served', 'paid'].includes(statuses[p.ref] ?? '') && Date.now() - p.at < 4 * 3600_000) ?? null
  const gameOrder = cooking ?? placed[0] ?? null
  const subtotal = cart.reduce((a, c) => a + c.qty * c.price, 0)
  const rules = rulesOf(guest)
  const discount = redeem && redeem.points <= guest.points ? Math.min(redeem.value, subtotal) : 0
  const gst = Math.round((subtotal - discount) * GST_RATE)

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
  const qtyOf = (id: string) => cart.filter((c) => c.item.id === id).reduce((a, c) => a + c.qty, 0)

  const placeOrder = async () => {
    if (!cart.length) return
    setSending(true)
    const ref = `qr_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
    const at = Date.now()
    const ok = await sendQr({ type: 'order', ref, table, name: guest.name, phone: guest.phone, at, lines: cart.map((c) => ({ itemId: c.item.id, qty: c.qty, variant: c.variant })) }).catch(() => false)
    let used = 0
    if (ok && discount && redeem && isCloud(guest)) {
      // Points come off on the server, and the counter adds the discount line to this table's bill.
      used = await lp.redeem(ref, redeem.points).then((r) => r.amount).catch((e: Error) => (flash(e.message), 0))
    } else if (ok && discount && redeem) await sendQr({ type: 'request', table, kind: 'Special', note: `Loyalty: ${guest.name} (+91 ${guest.phone}) redeemed ${redeem.points} points for ${inr(discount)} off order #${ref.slice(-4).toUpperCase()}`, at }).catch(() => false)
    setSending(false)
    if (!ok) return flash('Could not reach the counter. Please call a waiter.')
    const lines = cart.map((c) => ({ itemId: c.item.id, name: c.item.name + (c.variant ? ` (${c.variant})` : ''), qty: c.qty, price: c.price, variant: c.variant }))
    const off = isCloud(guest) ? used : discount
    const total = subtotal - off + Math.round((subtotal - off) * GST_RATE)
    setPlaced((p) => [{ ref, at, total, lines }, ...p])
    setStatuses((s) => ({ ...s, [ref]: 'received' }))
    let r: { stamp: boolean; points: number; gift: unknown; pending?: boolean }
    if (isCloud(guest)) {
      // Points and the stamp are added when the bill is paid at the counter.
      r = { stamp: subtotal - off >= rules.stampMin, points: Math.floor((subtotal - off) / rules.rupeesPerPoint), gift: null, pending: true }
      lp.me().then(setGuest).catch(() => {})
    } else {
      const v = recordVisit(guest, { ref, at, table, total, lines }, discount && redeem ? { points: redeem.points, value: discount } : undefined)
      setGuest(v.guest)
      r = v
    }
    setCart([])
    setRedeem(null)
    setSheet(false)
    setCelebrate({ stamp: r.stamp, points: r.points, gift: !!r.gift, pending: r.pending })
    go('orders')
  }

  const request: RequestFn = async (kind, note, msg) => {
    await sendQr({ type: 'request', table, kind, note, at: Date.now() }).catch(() => false)
    flash(msg ?? (kind === 'Bill' ? 'Your bill is on its way' : 'A waiter is coming to your table'))
  }

  const reorder = (v: Visit) => {
    let n = 0
    for (const l of v.lines) {
      const m = menu.find((x) => x.id === l.itemId && x.available)
      if (!m) continue
      const vr = m.variants?.find((x) => x.name === l.variant)
      for (let i = 0; i < l.qty; i++) add(m, vr)
      n += l.qty
    }
    flash(n ? `${n} item${n > 1 ? 's' : ''} added to your cart` : 'Those dishes are not available right now')
    if (n) setSheet(true)
  }

  const toggleFav = (id: string) => {
    const favourites = guest.favourites.includes(id) ? guest.favourites.filter((x) => x !== id) : [...guest.favourites, id]
    if (isCloud(guest)) {
      setGuest({ ...guest, favourites })
      lp.profile({ favourites }).then(setGuest).catch(() => {})
    } else setGuest(saveGuest({ ...guest, favourites }))
  }

  return (
    <div ref={scroller} className="scroll-thin h-dvh overflow-y-auto bg-ink-50">
      <div className="mx-auto max-w-xl pb-32">
        <AnimatePresence mode="wait">
          <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
            {tab === 'menu' && <MenuPage table={table} outlet={outlet} guest={guest} menu={menu} qtyOf={qtyOf} add={add} dec={dec} setPick={setPick} request={request} openRewards={() => go('rewards')} toggleFav={toggleFav} placed={placed} statuses={statuses} openOrders={() => go('orders')} />}
            {tab === 'orders' && <OrdersPage table={table} guest={guest} placed={placed} statuses={statuses} request={request} reorder={reorder} outlet={outlet} />}
            {tab === 'rewards' && <RewardsPage guest={guest} setGuest={setGuest} request={request} outlet={outlet} table={table} />}
            {tab === 'profile' && <ProfilePage guest={guest} setGuest={setGuest} outlet={outlet} table={table} flash={flash} />}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* bottom bar */}
      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-ink-100 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl">
        <div className="mx-auto grid h-16 max-w-xl grid-cols-5 items-center px-2">
          {([['menu', 'Menu', MenuIcon], ['orders', 'Orders', ClipboardList], ['cart', 'Cart', ShoppingBag], ['rewards', 'Rewards', Gift], ['profile', 'Profile', User]] as const).map(([id, label, I]) =>
            id === 'cart' ? (
              <div key={id} className="flex justify-center">
                <motion.button whileTap={{ scale: 0.92 }} onClick={() => setSheet(true)} className="relative -mt-7 grid size-15 place-items-center rounded-2xl bg-brand-500 text-white shadow-(--shadow-glow) ring-4 ring-white" aria-label="Cart">
                  <ShoppingBag size={24} />
                  <AnimatePresence>{count > 0 && <motion.span key={count} initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={spring} className="absolute -top-1.5 -right-1.5 grid h-6 min-w-6 place-items-center rounded-full bg-saffron-400 px-1.5 text-xs font-extrabold text-ink-900 ring-2 ring-white">{count}</motion.span>}</AnimatePresence>
                </motion.button>
              </div>
            ) : (
              <button key={id} onClick={() => go(id)} className={cn('relative flex flex-col items-center gap-0.5 py-1 text-[11px] font-bold transition-colors', tab === id ? 'text-brand-600' : 'text-ink-400')}>
                {tab === id && <motion.span layoutId="qr-tab" transition={spring} className="absolute -top-2 h-1 w-8 rounded-full bg-brand-500" />}
                <span className="relative"><I size={21} />{id === 'orders' && placed.some((p) => !['served', 'paid'].includes(statuses[p.ref] ?? '')) && <span className="absolute -top-0.5 -right-1 size-2 rounded-full bg-saffron-400 ring-2 ring-white" />}{id === 'rewards' && guest.rewards.some((r) => !r.used) && <span className="absolute -top-0.5 -right-1 size-2 rounded-full bg-rose-500 ring-2 ring-white" />}</span>
                {label}
              </button>
            )
          )}
        </div>
      </nav>

      {/* Game Zone: a floating console while the kitchen cooks */}
      <AnimatePresence>
        {cooking && !sheet && !games && !(count > 0 && tab === 'menu') && (
          <motion.button initial={{ scale: 0, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} exit={{ scale: 0 }} transition={spring} whileTap={{ scale: 0.92 }} onClick={() => setGames(true)} className="fixed right-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-20 flex items-center gap-2 rounded-2xl bg-gradient-to-br from-[#1b1440] to-[#0b3d2a] py-2.5 pr-4 pl-2.5 text-white shadow-[0_14px_30px_-10px_rgb(11_61_42/0.8)] ring-1 ring-white/15" aria-label="Open Game Zone">
            <span className="relative grid size-9 place-items-center rounded-xl bg-gradient-to-br from-saffron-300 to-saffron-500 text-ink-900"><Gamepad2 size={19} /><span className="absolute -top-1 -right-1 size-3 animate-ping rounded-full bg-brand-400" /><span className="absolute -top-1 -right-1 size-3 rounded-full bg-brand-400 ring-2 ring-[#1b1440]" /></span>
            <span className="text-left leading-tight"><span className="block text-[13px] font-extrabold">Game Zone</span><span className="block text-[10px] text-white/65">Play till it’s ready</span></span>
          </motion.button>
        )}
      </AnimatePresence>
      {games && (
        <Suspense fallback={null}>
          <GameZone open={games} onClose={() => setGames(false)} phone={guest.phone} name={guest.name} order={gameOrder} stage={gameOrder ? statuses[gameOrder.ref] ?? null : null} outletName={outlet.name} onRedeemed={(amt) => flash(`₹${amt} off is on your bill`)} />
        </Suspense>
      )}

      {/* cart total pill above the bar */}
      <AnimatePresence>
        {count > 0 && !sheet && tab === 'menu' && (
          <motion.button initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }} transition={softSpring} onClick={() => setSheet(true)} className="fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-20 mx-auto flex max-w-xl items-center gap-3 rounded-2xl bg-ink-900 px-4 py-3 text-white shadow-2xl">
            <span className="flex-1 text-left"><span className="block text-[11px] opacity-70">{count} item{count > 1 ? 's' : ''}</span><span className="block text-base font-extrabold tabular">{inr(subtotal)}</span></span>
            <span className="flex items-center gap-1 text-sm font-bold">View cart <ArrowRight size={16} /></span>
          </motion.button>
        )}
      </AnimatePresence>

      {/* cart sheet */}
      <AnimatePresence>
        {sheet && (
          <div className="fixed inset-0 z-30 flex items-end justify-center">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSheet(false)} className="absolute inset-0 bg-ink-900/50" />
            <motion.div initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={softSpring} className="relative max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-t-[28px] bg-white px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-ink-200" />
              <div className="mb-2 flex items-center justify-between">
                <div className="text-lg font-extrabold">Your cart · Table {table}</div>
                <button onClick={() => setSheet(false)} className="grid size-8 place-items-center rounded-lg text-ink-400" aria-label="Close"><X size={18} /></button>
              </div>
              {cart.length === 0 ? (
                <div className="py-10 text-center">
                  <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-brand-50 text-brand-600"><ShoppingBag size={26} /></span>
                  <div className="mt-3 font-bold">Your cart is empty</div>
                  <p className="text-sm text-ink-400">Add dishes from the menu.</p>
                  <button onClick={() => (setSheet(false), go('menu'))} className="mt-4 rounded-xl bg-brand-500 px-5 py-2.5 text-sm font-bold text-white">Browse menu</button>
                </div>
              ) : (
                <>
                  <AnimatePresence initial={false}>
                    {cart.map((c) => (
                      <motion.div key={c.key} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                        <div className="flex items-center gap-3 py-2.5">
                          <Food item={c.item} className="size-11 shrink-0 text-2xl" />
                          <div className="min-w-0 flex-1"><div className="flex items-center gap-1.5"><VegDot veg={c.item.veg} /><span className="truncate text-sm font-semibold">{c.item.name}</span></div>{c.variant && <div className="text-[11px] text-ink-400">{c.variant}</div>}</div>
                          <div className="flex items-center gap-1 rounded-lg ring-1 ring-brand-200">
                            <button className="grid size-7 place-items-center text-brand-600" onClick={() => setCart((x) => (c.qty > 1 ? x.map((y) => (y === c ? { ...y, qty: y.qty - 1 } : y)) : x.filter((y) => y !== c)))} aria-label="Less"><Minus size={14} /></button>
                            <span className="w-5 text-center text-sm font-bold tabular">{c.qty}</span>
                            <button className="grid size-7 place-items-center text-brand-600" onClick={() => setCart((x) => x.map((y) => (y === c ? { ...y, qty: y.qty + 1 } : y)))} aria-label="More"><Plus size={14} /></button>
                          </div>
                          <span className="w-16 text-right text-sm font-bold tabular">{inr(c.qty * c.price)}</span>
                        </div>
                      </motion.div>
                    ))}
                  </AnimatePresence>

                  {/* use points */}
                  <div className="mt-2 rounded-2xl bg-brand-50 p-3 ring-1 ring-brand-100">
                    <div className="flex items-center gap-2 text-sm font-bold"><Coins size={16} className="text-brand-600" /> You have {guest.points} points</div>
                    <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto">
                      {rules.redeem.map((o) => {
                        const can = guest.points >= o.points && subtotal >= o.value * 2
                        const on = redeem?.points === o.points
                        return (
                          <button key={o.points} disabled={!can} onClick={() => setRedeem(on ? null : o)} className={cn('shrink-0 rounded-xl px-3 py-2 text-left text-xs font-bold ring-1 transition disabled:opacity-40', on ? 'bg-brand-500 text-white ring-brand-500' : 'bg-white text-ink-700 ring-brand-200')}>
                            {o.points} pts<span className={cn('block text-[11px] font-semibold', on ? 'text-white/80' : 'text-brand-600')}>{inr(o.value)} off</span>
                          </button>
                        )
                      })}
                    </div>
                    <p className="mt-1.5 text-[11px] text-ink-500">This order earns <b>{Math.floor((subtotal - discount) / rules.rupeesPerPoint)} points</b>{subtotal - discount >= rules.stampMin ? ' and a stamp' : ` · add ${inr(rules.stampMin - subtotal + discount)} more for a stamp`}{isCloud(guest) ? ' when the bill is paid' : ''}.</p>
                  </div>

                  <div className="mt-3 space-y-1 rounded-2xl bg-ink-50 p-3 text-sm">
                    <div className="flex justify-between text-ink-500"><span>Item total</span><span className="tabular">{inr(subtotal)}</span></div>
                    {discount > 0 && <div className="flex justify-between text-brand-600"><span>Points discount</span><span className="tabular">−{inr(discount)}</span></div>}
                    <div className="flex justify-between text-ink-500"><span>GST 5%</span><span className="tabular">{inr(gst)}</span></div>
                    <div className="flex justify-between text-base font-extrabold"><span>To pay</span><span className="tabular">{inr(subtotal - discount + gst)}</span></div>
                  </div>
                  <p className="mt-2 flex items-center gap-1.5 text-[11px] text-ink-400"><Sparkles size={12} className="text-saffron-500" /> Pay at the end, by UPI or at the counter. Ordering as {guest.name}.</p>
                  <motion.button whileTap={{ scale: 0.98 }} onClick={placeOrder} disabled={sending} className="mt-3 flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-brand-500 text-base font-bold text-white shadow-(--shadow-glow) disabled:opacity-60">
                    {sending ? 'Sending…' : <>Place order · {inr(subtotal - discount + gst)}</>}
                  </motion.button>
                </>
              )}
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
              <div className="mb-3 flex items-center gap-3"><Food item={pick} className="size-12 text-3xl" /><div className="text-lg font-extrabold">{pick.name}</div></div>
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

      {/* order placed celebration */}
      <AnimatePresence>
        {celebrate && (
          <div className="fixed inset-0 z-50 grid place-items-center p-6">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setCelebrate(null)} className="absolute inset-0 bg-ink-900/60" />
            <motion.div initial={{ scale: 0.85, opacity: 0, y: 20 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.9, opacity: 0 }} transition={{ type: 'spring', stiffness: 300, damping: 22 }} className="relative w-full max-w-sm rounded-[28px] bg-white p-6 text-center">
              <motion.span initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 12, delay: 0.1 }} className="mx-auto grid size-16 place-items-center rounded-2xl bg-brand-500 text-white shadow-(--shadow-glow)">{celebrate.gift ? <Gift size={30} /> : <CheckCircle2 size={30} />}</motion.span>
              <div className="mt-4 text-xl font-extrabold">{celebrate.gift ? 'Stamp card complete!' : 'Order sent to the kitchen'}</div>
              <p className="mt-1 text-sm text-ink-500">{celebrate.gift ? `You've unlocked: ${rules.gift.toLowerCase()}. Find it in Rewards.` : celebrate.pending ? 'Track it live on the Orders page. Your points and stamp are added when the bill is paid.' : 'Track it live on the Orders page.'}</p>
              <div className="mt-4 flex justify-center gap-2">
                {celebrate.points > 0 && <span className="rounded-xl bg-brand-50 px-3 py-2 text-sm font-bold text-brand-700">{celebrate.pending ? '' : '+'}{celebrate.points} points{celebrate.pending ? ' to come' : ''}</span>}
                {celebrate.stamp && <motion.span initial={{ scale: 2, rotate: -20, opacity: 0 }} animate={{ scale: 1, rotate: -6, opacity: 1 }} transition={{ delay: 0.35, type: 'spring', stiffness: 400, damping: 12 }} className="flex items-center gap-1.5 rounded-xl bg-saffron-100 px-3 py-2 text-sm font-bold text-saffron-600"><Stamp size={16} /> +1 stamp</motion.span>}
              </div>
              <motion.button initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.45 }} onClick={() => (setCelebrate(null), setGames(true))} className="mt-5 flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-brand-500 to-brand-700 font-extrabold text-white shadow-(--shadow-glow)"><Gamepad2 size={19} /> Play games & earn points</motion.button>
              <p className="mt-1.5 text-[11px] text-ink-400">8 games to play while your food is cooked</p>
              <button onClick={() => setCelebrate(null)} className="mt-2 h-11 w-full rounded-2xl font-bold text-ink-600">Maybe later</button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toast && (
          <motion.div initial={{ y: -40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -40, opacity: 0 }} transition={spring} className="fixed inset-x-4 top-[max(1rem,env(safe-area-inset-top))] z-[60] mx-auto max-w-sm rounded-2xl bg-ink-900 px-4 py-3 text-center text-sm font-semibold text-white shadow-2xl">{toast}</motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ------------------------------------------------------------------ pages

const REQUESTS = [
  { label: 'Call waiter', Icon: BellRing, kind: 'Service', note: 'Guest needs a waiter', msg: 'A waiter is coming to your table' },
  { label: 'Water', Icon: GlassWater, kind: 'Refill', note: 'Water please', msg: 'Water is on its way' },
  { label: 'Get bill', Icon: Receipt, kind: 'Bill', note: 'Guest requested the bill', msg: 'Your bill is on its way' },
  { label: 'Cutlery', Icon: Utensils, kind: 'Assistance', note: 'Extra cutlery and plates please', msg: 'Cutlery is on its way' },
  { label: 'Clean table', Icon: SprayCan, kind: 'Assistance', note: 'Please clean the table', msg: 'Someone will clean your table' },
  { label: 'Pack food', Icon: Package, kind: 'Assistance', note: 'Please pack the leftovers', msg: 'We will pack it for you' },
  { label: 'Kids chair', Icon: Baby, kind: 'Assistance', note: 'High chair for a child please', msg: 'A kids chair is on its way' },
  { label: 'Other', Icon: MessageSquareText, kind: 'Special', note: '', msg: 'Your request was sent' }
] as const

/** Every request a guest can send to the staff. Sent buttons show a tick for a short while. */
function RequestGrid({ request, title }: { request: RequestFn; title?: string }) {
  const [sent, setSent] = useState<Record<string, number>>({})
  const [other, setOther] = useState(false)
  const [text, setText] = useState('')
  useEffect(() => {
    if (!Object.keys(sent).length) return
    const t = setTimeout(() => setSent((s) => Object.fromEntries(Object.entries(s).filter(([, at]) => Date.now() - at < 20000))), 20000)
    return () => clearTimeout(t)
  }, [sent])
  const fire = (r: (typeof REQUESTS)[number]) => {
    if (r.kind === 'Special') return setOther((o) => !o)
    request(r.kind, r.note, r.msg)
    setSent((s) => ({ ...s, [r.label]: Date.now() }))
  }
  const sendOther = () => {
    if (!text.trim()) return
    request('Special', text.trim(), 'Your request was sent')
    setSent((s) => ({ ...s, Other: Date.now() }))
    setText('')
    setOther(false)
  }
  return (
    <div className="rounded-3xl bg-white p-3 shadow-(--shadow-card) ring-1 ring-ink-100">
      {title && <div className="mb-2 px-1 text-sm font-extrabold">{title}</div>}
      <div className="grid grid-cols-4 gap-1.5">
        {REQUESTS.map((r, i) => {
          const done = !!sent[r.label]
          return (
            <motion.button key={r.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ ...softSpring, delay: 0.05 + i * 0.03 }} whileTap={{ scale: 0.92 }} onClick={() => fire(r)}
              className={cn('flex flex-col items-center gap-1 rounded-2xl px-1 py-2.5 transition', done ? 'bg-brand-50' : other && r.kind === 'Special' ? 'bg-ink-50' : 'active:bg-ink-50')}>
              <span className={cn('grid size-10 place-items-center rounded-xl transition', done ? 'bg-brand-500 text-white' : 'bg-brand-50 text-brand-600')}>
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span key={done ? 'y' : 'n'} initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.5, opacity: 0 }}>{done ? <Check size={18} strokeWidth={3} /> : <r.Icon size={18} />}</motion.span>
                </AnimatePresence>
              </span>
              <span className={cn('text-[11px] leading-tight font-bold', done ? 'text-brand-700' : 'text-ink-700')}>{done ? 'Sent' : r.label}</span>
            </motion.button>
          )
        })}
      </div>
      <AnimatePresence initial={false}>
        {other && (
          <motion.form initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22, ease }} onSubmit={(e) => (e.preventDefault(), sendOther())} className="overflow-hidden">
            <div className="flex gap-2 pt-2">
              <input autoFocus value={text} onChange={(e) => setText(e.target.value.slice(0, 120))} placeholder="Tell us what you need" className="h-11 flex-1 rounded-xl bg-ink-50 px-3 text-sm ring-1 ring-ink-200 outline-none focus:ring-2 focus:ring-brand-400" />
              <button type="submit" disabled={!text.trim()} className="grid size-11 place-items-center rounded-xl bg-brand-500 text-white disabled:opacity-40" aria-label="Send request"><Send size={17} /></button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>
    </div>
  )
}

function PageHead({ title, sub, right }: { title: string; sub?: string; right?: React.ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-3 px-4 pt-[max(1.25rem,env(safe-area-inset-top))] pb-3">
      <div><h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>{sub && <p className="text-sm text-ink-500">{sub}</p>}</div>
      {right}
    </div>
  )
}

function MenuPage({ table, outlet, guest, menu, qtyOf, add, dec, setPick, request, openRewards, toggleFav, placed, statuses, openOrders }: {
  table: string; outlet: { name: string }; guest: Guest; menu: MenuItem[]; qtyOf: (id: string) => number; add: (m: MenuItem) => void; dec: (id: string) => void
  setPick: (m: MenuItem) => void; request: RequestFn; openRewards: () => void; toggleFav: (id: string) => void
  placed: Placed[]; statuses: Record<string, QrStage>; openOrders: () => void
}) {
  const [cat, setCat] = useState<CategoryId | 'all' | 'fav'>('all')
  const [q, setQ] = useState('')
  const [veg, setVeg] = useState(false)
  const list = useMemo(
    () => menu.filter((m) => m.available && (!veg || m.veg) && (cat === 'all' || (cat === 'fav' ? guest.favourites.includes(m.id) : m.category === cat)) && (!q || m.name.toLowerCase().includes(q.toLowerCase()))),
    [menu, cat, q, veg, guest.favourites]
  )
  const live = placed.find((p) => !['served', 'paid', 'rejected'].includes(statuses[p.ref] ?? 'received'))
  return (
    <>
      <div className="relative overflow-hidden bg-gradient-to-br from-brand-500 via-brand-600 to-brand-800 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-14 text-white">
        <motion.div animate={{ rotate: 360 }} transition={{ duration: 60, repeat: Infinity, ease: 'linear' }} className="absolute -top-24 -right-24 size-72 rounded-full border-[40px] border-white/5" />
        <div className="absolute -bottom-16 -left-10 size-48 rounded-full bg-saffron-400/20 blur-2xl" />
        <div className="relative flex items-center justify-between">
          <div className="rounded-2xl bg-white/95 px-2.5 py-1.5 text-ink-900"><Logo /></div>
          <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={spring} className="flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-sm font-bold ring-1 ring-white/25 backdrop-blur"><UtensilsCrossed size={14} /> Table {table}</motion.span>
        </div>
        <div className="relative mt-5 text-sm text-white/80">{greeting()}, {guest.name.split(' ')[0]}</div>
        <h1 className="relative text-[26px] leading-tight font-extrabold">What would you like<br />at {outlet.name}?</h1>
      </div>

      <div className="relative -mt-9 space-y-3 px-4">
        {/* rewards strip */}
        <motion.button whileTap={{ scale: 0.98 }} onClick={openRewards} className="flex w-full items-center gap-3 rounded-2xl bg-white p-3 text-left shadow-(--shadow-lift) ring-1 ring-ink-100">
          <div className="flex gap-1">
            {Array.from({ length: rulesOf(guest).stampsForGift }).map((_, i) => <span key={i} className={cn('grid size-6 place-items-center rounded-full', i < guest.stamps ? 'bg-saffron-400 text-white' : 'bg-ink-100 text-ink-300')}>{i === rulesOf(guest).stampsForGift - 1 ? <Gift size={12} /> : <Stamp size={12} />}</span>)}
          </div>
          <div className="min-w-0 flex-1"><div className="truncate text-xs font-bold">{rulesOf(guest).stampsForGift - guest.stamps} stamps to a free gift</div><div className="text-[11px] text-ink-400">{guest.points} points · {tierOf(guest).name} member</div></div>
          <ChevronRight size={18} className="text-ink-300" />
        </motion.button>

        {live && (
          <motion.button initial={{ opacity: 0 }} animate={{ opacity: 1 }} onClick={openOrders} className="flex w-full items-center gap-3 rounded-2xl bg-saffron-50 p-3 text-left ring-1 ring-saffron-100">
            <span className="grid size-9 place-items-center rounded-xl bg-saffron-400 text-white"><Flame size={18} /></span>
            <div className="flex-1"><div className="text-sm font-bold">Order #{live.ref.slice(-4).toUpperCase()} is {statuses[live.ref] === 'waiting' ? 'waiting for the restaurant to accept' : statuses[live.ref] === 'rejected' ? 'not accepted' : statuses[live.ref] === 'preparing' ? 'being cooked' : statuses[live.ref] === 'ready' ? 'ready' : 'with the kitchen'}</div><div className="text-[11px] text-ink-500">Tap to track</div></div>
            <ChevronRight size={18} className="text-ink-300" />
          </motion.button>
        )}

        <RequestGrid request={request} />

        <div className="sticky top-0 z-10 -mx-4 space-y-2 bg-ink-50/90 px-4 pt-2 pb-2 backdrop-blur-xl">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-400" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the menu" className="h-11 w-full rounded-xl bg-white pr-3 pl-9 text-sm ring-1 ring-ink-200 outline-none focus:ring-2 focus:ring-brand-400" />
            </div>
            <button onClick={() => setVeg(!veg)} className={cn('flex h-11 items-center gap-1.5 rounded-xl px-3 text-xs font-bold ring-1 transition', veg ? 'bg-brand-500 text-white ring-brand-500' : 'bg-white text-ink-600 ring-ink-200')}><VegDot veg className={veg ? 'border-white [&>span]:bg-white' : ''} /> Veg</button>
          </div>
          <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
            {[{ id: 'all' as const, name: 'All', emoji: '✨' }, ...(guest.favourites.length ? [{ id: 'fav' as const, name: 'Favourites', emoji: '❤️' }] : []), ...categories].map((c) => (
              <button key={c.id} onClick={() => setCat(c.id)} className={cn('relative flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-semibold ring-1', cat === c.id ? 'text-white ring-ink-900' : 'bg-white text-ink-600 ring-ink-200')}>
                {cat === c.id && <motion.span layoutId="qr-cat" transition={spring} className="absolute inset-0 rounded-full bg-ink-900" />}
                <span className="relative">{c.emoji}</span><span className="relative">{c.name}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2.5">
          <AnimatePresence mode="popLayout">
            {list.map((m, i) => {
              const n = qtyOf(m.id)
              const fav = guest.favourites.includes(m.id)
              return (
                <motion.div layout key={m.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ ...softSpring, delay: Math.min(i * 0.025, 0.25) }} className="flex gap-3 rounded-3xl bg-white p-3 shadow-(--shadow-card) ring-1 ring-ink-100">
                  <div className="min-w-0 flex-1 py-0.5">
                    <div className="flex items-center gap-1.5"><VegDot veg={m.veg} />{m.tag && <Badge tone={m.tag === 'Bestseller' ? 'amber' : 'green'} className="!text-[10px]">{m.tag}</Badge>}</div>
                    <div className="mt-1 text-[15px] leading-snug font-bold">{m.name}</div>
                    <div className="mt-0.5 text-sm font-bold text-ink-700">{inr(m.price)}{m.variants && <span className="ml-1 text-[11px] font-medium text-ink-400">onwards</span>}</div>
                    <div className="mt-1 line-clamp-2 text-xs text-ink-400">{m.description ? m.description : <>{m.prepMins} min · {categories.find((c) => c.id === m.category)?.name}</>}</div>
                    <button onClick={() => toggleFav(m.id)} className="mt-1.5 flex items-center gap-1 text-[11px] font-bold text-ink-400" aria-label="Favourite">
                      <motion.span animate={{ scale: fav ? [1, 1.35, 1] : 1 }}><Heart size={14} className={fav ? 'fill-rose-500 text-rose-500' : ''} /></motion.span>{fav ? 'Saved' : 'Save'}
                    </button>
                  </div>
                  <div className="relative w-28 shrink-0">
                    <Food item={m} className="aspect-square text-5xl" />
                    <div className="absolute inset-x-2 -bottom-2">
                      <AnimatePresence mode="wait" initial={false}>
                        {n === 0 ? (
                          <motion.button key="add" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.8, opacity: 0 }} whileTap={{ scale: 0.9 }} onClick={() => (m.variants ? setPick(m) : add(m))} className="h-9 w-full rounded-xl bg-white text-sm font-extrabold text-brand-600 shadow-(--shadow-lift) ring-1 ring-brand-200">ADD</motion.button>
                        ) : (
                          <motion.div key="qty" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.8, opacity: 0 }} className="flex h-9 items-center justify-between rounded-xl bg-brand-500 px-1 text-white shadow-(--shadow-glow)">
                            <button onClick={() => dec(m.id)} className="grid size-7 place-items-center" aria-label="Less"><Minus size={15} /></button>
                            <span className="text-sm font-extrabold tabular">{n}</span>
                            <button onClick={() => (m.variants ? setPick(m) : add(m))} className="grid size-7 place-items-center" aria-label="More"><Plus size={15} /></button>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  </div>
                </motion.div>
              )
            })}
          </AnimatePresence>
          {list.length === 0 && <div className="rounded-3xl bg-white p-8 text-center text-sm text-ink-400 ring-1 ring-ink-100">{cat === 'fav' ? 'Tap Save on any dish to keep it here.' : 'No dishes match.'}</div>}
        </div>
        <p className="pt-6 text-center text-[11px] text-ink-400">Prices exclude 5% GST · Powered by BiteChez</p>
      </div>
    </>
  )
}

/** The table's live bill from the counter, with "Pay online" once the food is served. */
function BillCard({ table, guest, served, request }: { table: string; guest: Guest; served: boolean; request: RequestFn }) {
  const outletId = cloudOutlet()!
  const [bill, setBill] = useState<QrBill | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [open, setOpen] = useState(false)
  const refresh = () => void fetchQrBill(outletId, table).then((b) => b && setBill(b))
  useEffect(() => {
    refresh()
    const t = setInterval(() => document.visibilityState === 'visible' && refresh(), 8000)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outletId, table])
  if (!bill) return null
  if (!bill.bill) {
    if (!bill.paid) return null
    return (
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-3 rounded-3xl bg-brand-500 p-4 text-white">
        <span className="grid size-11 place-items-center rounded-2xl bg-white/20"><CheckCircle2 size={24} /></span>
        <div className="flex-1"><div className="font-extrabold">Bill paid · {inr(bill.paid.amount)}</div><div className="text-xs text-white/80">Thank you! You are all set.</div></div>
      </motion.div>
    )
  }
  const b = bill.bill
  const canPay = bill.online && served && !bill.paid && b.total > 0
  const pay = async () => {
    setBusy(true)
    setErr('')
    try {
      const r = await payFromQr(outletId, table, { phone: guest.phone, name: guest.name })
      if (r.status === 'paid') setBill({ ...bill, paid: { amount: r.amount, at: new Date().toISOString() } })
      else if (r.status === 'pending') setErr(r.message)
      refresh()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not start the payment. Please try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <motion.div layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="overflow-hidden rounded-3xl bg-ink-900 text-white">
      <button onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-3 p-4 text-left">
        <div className="flex-1">
          <div className="text-xs text-white/60">{bill.paid ? 'Bill paid' : 'Your bill'} · Table {table}</div>
          <div className="text-2xl font-extrabold tabular">{inr(b.total)}</div>
        </div>
        <span className="flex items-center gap-1 text-xs font-bold text-white/70">{open ? 'Hide' : 'Details'} <ChevronRight size={14} className={cn('transition', open && 'rotate-90')} /></span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} className="overflow-hidden">
            <div className="mx-4 space-y-1 border-t border-white/10 pt-3 text-sm">
              {b.items.map((l, i) => <div key={i} className="flex justify-between"><span className="text-white/85">{l.qty}× {l.name}</span><span className="tabular text-white/70">{inr(l.amount)}</span></div>)}
              <div className="flex justify-between pt-2 text-white/60"><span>Subtotal</span><span className="tabular">{inr(b.subtotal)}</span></div>
              {b.discount > 0 && <div className="flex justify-between text-white/60"><span>Discount</span><span className="tabular">−{inr(b.discount)}</span></div>}
              <div className="flex justify-between text-white/60"><span>GST</span><span className="tabular">{inr(b.gst)}</span></div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="p-4 pt-3">
        {bill.paid ? (
          <div className="flex items-center gap-2 rounded-2xl bg-brand-500 p-3 font-extrabold"><CheckCircle2 size={20} /> Paid {inr(bill.paid.amount)}. Thank you!</div>
        ) : canPay ? (
          <motion.button whileTap={{ scale: 0.97 }} disabled={busy} onClick={pay} className="flex h-13 w-full items-center justify-center gap-2 rounded-2xl bg-brand-500 py-3.5 text-base font-extrabold text-white shadow-lg shadow-brand-500/30 disabled:opacity-70">
            {busy ? <><Loader2 size={20} className="animate-spin" /> Waiting for payment…</> : <><CreditCard size={20} /> Pay {inr(b.total)} online</>}
          </motion.button>
        ) : (
          <div className="flex items-center gap-2">
            <div className="flex-1 text-xs text-white/60">{!bill.online ? 'Pay at the counter or ask for the bill.' : 'You can pay online here once your food is served.'}</div>
            <button onClick={() => request('Bill', `Guest requested the bill (${guest.name})`, 'Your bill is on its way')} className="flex h-11 items-center gap-2 rounded-xl bg-white px-4 text-sm font-bold text-ink-900"><Receipt size={16} /> Ask for bill</button>
          </div>
        )}
        {canPay && !busy && <div className="mt-2 text-center text-[11px] text-white/50">UPI, cards and wallets · secured by {providerName(bill.provider ?? 'cashfree')}</div>}
        {err && <div className="mt-2 flex items-start gap-2 rounded-xl bg-white/10 p-3 text-xs"><AlertCircle size={14} className="mt-0.5 shrink-0" />{err}</div>}
      </div>
    </motion.div>
  )
}

function OrdersPage({ table, guest, placed, statuses, request, reorder, outlet }: { table: string; guest: Guest; placed: Placed[]; statuses: Record<string, QrStage>; request: RequestFn; reorder: (v: Visit) => void; outlet: { name: string; googleReviewUrl?: string; address?: string } }) {
  const [filter, setFilter] = useState<'all' | 'today' | 'month'>('all')
  const allServed = placed.length > 0 && placed.every((p) => ['served', 'paid'].includes(statuses[p.ref] ?? ''))
  const tableTotal = placed.reduce((a, p) => a + p.total, 0)
  const now = new Date()
  const history = guest.visits.filter((v) => {
    const d = new Date(v.at)
    if (filter === 'today') return d.toDateString() === now.toDateString()
    if (filter === 'month') return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear()
    return true
  })
  const spent = guest.visits.reduce((a, v) => a + v.total, 0)
  const liveRefs = new Set(placed.map((p) => p.ref))
  const bills = isCloud(guest) ? guest.server.bills : null
  const download = (list: PdfBill[], name: string) => {
    if (!isCloud(guest) || !list.length) return
    downloadBlob(billsPdf(list, { ...guest.server.outlet, name: guest.server.outlet.name || outlet.name }, { name: guest.name, phone: guest.phone }), name)
  }
  const pdfOf = (ref: string) => bills?.find((b) => b.id === ref)
  return (
    <>
      <PageHead title="Orders" sub={`Table ${table}`} />
      <div className="space-y-3 px-4">
        <RequestGrid request={request} title="Need something?" />

        {placed.length > 0 && (
          <>
            <div className="pt-1 text-sm font-extrabold">Live at this table</div>
            <AnimatePresence>
              {placed.map((p) => <motion.div key={p.ref} layout initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }}><Tracker order={p} stage={statuses[p.ref] ?? null} /></motion.div>)}
            </AnimatePresence>
            {!cloudOutlet() && (
              <div className="flex items-center gap-3 rounded-3xl bg-ink-900 p-4 text-white">
                <div className="flex-1"><div className="text-xs text-white/60">Table total so far</div><div className="text-xl font-extrabold tabular">{inr(tableTotal)}</div></div>
                <button onClick={() => request('Bill', `Guest requested the bill (${guest.name})`, 'Your bill is on its way')} className="flex h-11 items-center gap-2 rounded-xl bg-white px-4 text-sm font-bold text-ink-900"><Receipt size={16} /> Ask for bill</button>
              </div>
            )}
          </>
        )}

        {cloudOutlet() && <BillCard table={table} guest={guest} served={placed.every((p) => ['served', 'paid'].includes(statuses[p.ref] ?? ''))} request={request} />}

        {allServed && <ReviewCard outlet={outlet} table={table} refId={placed[0].ref} />}

        <div className="pt-2">
          <div className="mb-2 flex items-end justify-between">
            <div>
              <div className="text-sm font-extrabold">{bills ? `Your bills at ${outlet.name}` : 'All orders'}</div>
              <div className="text-xs text-ink-400">{guest.visits.length} {bills ? 'bill' : 'order'}{guest.visits.length === 1 ? '' : 's'} · {inr(spent)} spent</div>
            </div>
            <div className="flex rounded-xl bg-white p-0.5 ring-1 ring-ink-100">
              {([['all', 'All'], ['today', 'Today'], ['month', 'This month']] as const).map(([id, l]) => (
                <button key={id} onClick={() => setFilter(id)} className={cn('relative rounded-lg px-2.5 py-1 text-xs font-bold transition', filter === id ? 'text-white' : 'text-ink-500')}>
                  {filter === id && <motion.span layoutId="ofilter" transition={spring} className="absolute inset-0 rounded-lg bg-brand-500" />}
                  <span className="relative">{l}</span>
                </button>
              ))}
            </div>
          </div>
          {bills && history.length > 0 && (
            <button onClick={() => download(history.map((v) => pdfOf(v.ref)!).filter(Boolean), `${(outlet.name || 'bills').replace(/[^a-z0-9]+/gi, '-')}-bills.pdf`)} className="mb-2 flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-white text-sm font-bold text-brand-700 ring-1 ring-brand-200 active:bg-brand-50">
              <Download size={16} /> Download {history.length > 1 ? `all ${history.length} bills` : 'this bill'} (PDF)
            </button>
          )}
          {history.length === 0 ? (
            <div className="rounded-3xl bg-white p-8 text-center ring-1 ring-ink-100">
              <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-brand-50 text-brand-600"><ClipboardList size={26} /></span>
              <div className="mt-3 font-bold">{guest.visits.length ? 'No orders in this period' : 'No orders yet'}</div>
              <p className="text-sm text-ink-400">{bills ? 'Paid bills from this outlet show up here, ready to download.' : 'Every order you place shows up here.'}</p>
            </div>
          ) : (
            <div className="space-y-2">
              {history.map((v) => (
                <div key={v.ref} className="rounded-2xl bg-white p-3.5 ring-1 ring-ink-100">
                  <div className="flex items-center justify-between text-xs text-ink-400">
                    <span className="flex items-center gap-1.5">
                      <span className="font-bold text-ink-600">{pdfOf(v.ref)?.bill_no ? `Bill ${pdfOf(v.ref)!.bill_no.split('/').pop()}` : `#${v.ref.slice(-4).toUpperCase()}`}</span>
                      {new Date(v.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: new Date(v.at).getFullYear() === now.getFullYear() ? undefined : 'numeric' })}, {new Date(v.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}{v.table ? ` · Table ${v.table}` : ''}
                    </span>
                    {liveRefs.has(v.ref) && <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-extrabold text-brand-700">LIVE</span>}
                  </div>
                  <div className="mt-1.5 space-y-0.5">
                    {v.lines.map((l, i) => (
                      <div key={i} className="flex justify-between text-sm"><span className="font-semibold">{l.qty}× {l.name}{l.variant ? <span className="font-normal text-ink-400"> ({l.variant})</span> : null}</span><span className="text-ink-500 tabular">{inr(l.qty * l.price)}</span></div>
                    ))}
                  </div>
                  <div className="mt-2.5 flex items-center justify-between border-t border-ink-100 pt-2.5">
                    <span className="flex items-center gap-2">
                      <span className="text-sm font-extrabold tabular">{inr(v.total)}</span>
                      {v.stamp && <span className="flex items-center gap-0.5 text-xs font-bold text-saffron-600"><Stamp size={12} /> stamp</span>}
                      {v.points > 0 && <span className="text-xs font-bold text-brand-600">+{v.points} pts</span>}
                    </span>
                    <span className="flex items-center gap-1.5">
                      {pdfOf(v.ref) && <button onClick={() => download([pdfOf(v.ref)!], `bill-${(pdfOf(v.ref)!.bill_no || v.ref).replace(/[^a-z0-9]+/gi, '-')}.pdf`)} className="grid size-8 place-items-center rounded-xl bg-ink-50 text-ink-600" aria-label="Download bill"><Download size={14} /></button>}
                      <button onClick={() => reorder(v)} className="flex items-center gap-1.5 rounded-xl bg-brand-50 px-3 py-1.5 text-xs font-bold text-brand-700"><RotateCcw size={13} /> Order again</button>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  )
}

function ReviewCard({ outlet, table, refId }: { outlet: { name: string; googleReviewUrl?: string; address?: string }; table: string; refId: string }) {
  const [stars, setStars] = useState(0)
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="rounded-3xl bg-white p-4 text-center ring-1 ring-ink-100">
      <div className="text-sm font-bold">How was your meal?</div>
      <div className="mt-2 flex justify-center gap-1.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <motion.button key={n} whileTap={{ scale: 0.8 }} onClick={() => (setStars(n), sendQr({ type: 'feedback', table, ref: refId, stars: n, at: Date.now() }))} aria-label={`${n} stars`}>
            <Star size={32} className={n <= stars ? 'fill-saffron-400 text-saffron-400' : 'text-ink-200'} />
          </motion.button>
        ))}
      </div>
      {stars > 0 && <p className="mt-1 text-xs text-ink-500">Thanks, the team will see your rating.</p>}
      <GoogleButton outlet={outlet} className="mt-3" />
    </motion.div>
  )
}

function GoogleButton({ outlet, className }: { outlet: { name: string; googleReviewUrl?: string; address?: string }; className?: string }) {
  return (
    <a href={reviewUrl(outlet)} target="_blank" rel="noreferrer" className={cn('flex h-12 items-center justify-center gap-2 rounded-2xl bg-white text-sm font-bold text-ink-800 ring-1 ring-ink-200 transition active:bg-ink-50', className)}>
      <svg viewBox="0 0 24 24" className="size-5" aria-hidden><path fill="#4285F4" d="M22.6 12.2c0-.8-.1-1.5-.2-2.2H12v4.2h6c-.3 1.4-1 2.5-2.2 3.3v2.7h3.5c2.1-1.9 3.3-4.7 3.3-8z" /><path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.5-2.7c-1 .7-2.3 1.1-3.8 1.1-2.9 0-5.4-2-6.3-4.6H2.1v2.8C3.9 20.5 7.7 23 12 23z" /><path fill="#FBBC05" d="M5.7 14.1c-.2-.7-.4-1.4-.4-2.1s.1-1.4.4-2.1V7.1H2.1C1.4 8.6 1 10.2 1 12s.4 3.4 1.1 4.9l3.6-2.8z" /><path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.1-3.1C17.5 2.1 15 1 12 1 7.7 1 3.9 3.5 2.1 7.1l3.6 2.8C6.6 7.4 9.1 5.4 12 5.4z" /></svg>
      Review us on Google <ExternalLink size={14} className="text-ink-400" />
    </a>
  )
}

/** Optional friend's code on sign-up, checked as it is typed. */
function FriendCode({ value, onChange, info, setInfo }: { value: string; onChange: (v: string) => void; info: { valid: boolean; name?: string; friendOff?: number; minBill?: number } | null; setInfo: (i: { valid: boolean; name?: string; friendOff?: number; minBill?: number } | null) => void }) {
  useEffect(() => {
    if (value.length < 4) return setInfo(null)
    const t = setTimeout(() => void lp.referral(value).then(setInfo), 350)
    return () => clearTimeout(t)
  }, [value]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <label className="block">
      <span className="mb-1.5 flex items-center gap-1.5 text-sm font-bold text-ink-700">Friend's code <span className="text-xs font-semibold text-ink-400">optional</span></span>
      <input value={value} onChange={(e) => onChange(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12))} placeholder="e.g. K7Q2MD" className={cn(field, 'font-mono tracking-widest uppercase')} />
      <AnimatePresence>
        {info && (
          <motion.span initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className={cn('mt-1.5 flex items-center gap-1.5 text-xs font-semibold', info.valid ? 'text-brand-700' : 'text-ink-400')}>
            {info.valid ? <><Gift size={13} /> {info.name}'s code: {inr(info.friendOff ?? 0)} off your first order{info.minBill ? ` above ${inr(info.minBill)}` : ''}</> : 'Code not found here'}
          </motion.span>
        )}
      </AnimatePresence>
    </label>
  )
}

/** Refer a friend: the guest's own code with a share button. */
function ReferCard({ outlet, referral }: { outlet: { name: string }; referral: Referral }) {
  const [copied, setCopied] = useState(false)
  if (!referral.code) return null
  const link = `${location.origin}${location.pathname}${location.hash.split('?')[0]}?${new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(location.hash.split('?')[1] ?? '')), ref: referral.code })}`
  const text = `I eat at ${outlet.name}. Use my code ${referral.code} for ${inr(referral.friendOff)} off your first order${referral.minBill ? ` above ${inr(referral.minBill)}` : ''}. Sign up when you scan the table QR.`
  const share = async () => {
    try {
      if (navigator.share) return void (await navigator.share({ title: referral.campaign, text, url: link }))
    } catch {
      return
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(`${text}\n${link}`)}`, '_blank', 'noopener')
  }
  return (
    <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-saffron-400 to-saffron-500 p-5 text-ink-900">
      <motion.div animate={{ rotate: [0, 8, -6, 0] }} transition={{ repeat: Infinity, duration: 4 }} className="pointer-events-none absolute -top-6 -right-6 size-28 rounded-full bg-white/20" />
      <div className="relative">
        <div className="flex items-center gap-2 text-xs font-extrabold tracking-wide uppercase opacity-80"><Gift size={14} /> {referral.campaign}</div>
        <div className="mt-1 text-lg leading-snug font-extrabold">Friends get {inr(referral.friendOff)} off. You get {referral.referrerPoints} points.</div>
        <div className="mt-3 flex items-center gap-2">
          <button onClick={() => (void navigator.clipboard?.writeText(referral.code!), setCopied(true), setTimeout(() => setCopied(false), 1500))} className="flex-1 rounded-2xl bg-white/90 px-4 py-2.5 text-center font-mono text-xl font-extrabold tracking-[0.25em]">{copied ? 'COPIED' : referral.code}</button>
          <button onClick={() => void share()} className="grid size-12 place-items-center rounded-2xl bg-ink-900 text-white" aria-label="Share"><Share2 size={20} /></button>
        </div>
        <div className="mt-2 text-xs font-semibold opacity-80">{referral.friends ? `${referral.friends} friend${referral.friends === 1 ? '' : 's'} came so far` : 'Points arrive after your friend pays their first bill'}{referral.pending ? ` · ${referral.pending} yet to order` : ''}</div>
      </div>
    </div>
  )
}

function RewardsPage({ guest, setGuest, request, outlet, table }: { guest: Guest; setGuest: (g: Guest) => void; request: RequestFn; outlet: { name: string; googleReviewUrl?: string; address?: string }; table: string }) {
  const t = tierOf(guest)
  const rules = rulesOf(guest)
  const [show, setShow] = useState<string | null>(null)
  const open = guest.rewards.filter((r) => !r.used)
  const used = guest.rewards.filter((r) => r.used)
  const isBirthdayMonth = guest.birthday && new Date(guest.birthday).getMonth() === new Date().getMonth()
  const claimBirthday = () => {
    if (isCloud(guest)) return void lp.birthday().then(setGuest).catch(() => {})
    const y = new Date().getFullYear()
    if (guest.rewards.some((r) => r.label.startsWith('Birthday') && new Date(r.at).getFullYear() === y)) return
    setGuest(saveGuest({ ...guest, rewards: [{ code: code(), label: 'Birthday treat: free dessert', kind: 'stamp-gift', at: Date.now(), used: false }, ...guest.rewards] }))
  }
  const useReward = (c: string) => {
    const r = guest.rewards.find((x) => x.code === c)!
    if (isCloud(guest)) {
      // The server marks it used and tells the counter.
      const id = (r as typeof r & { id: string }).id
      setGuest({ ...guest, rewards: guest.rewards.map((x) => (x.code === c ? { ...x, used: true } : x)) })
      setShow(null)
      lp.useReward(id, table).then(() => lp.me().then(setGuest)).catch(() => {})
      return void request('Special', `Reward code ${r.code}: ${r.label}`, 'Your waiter will bring your gift')
    }
    request('Special', `Reward: ${guest.name} (+91 ${guest.phone}) wants to use "${r.label}", code ${r.code}`, 'Your waiter will bring your gift')
    setGuest(saveGuest({ ...guest, rewards: guest.rewards.map((x) => (x.code === c ? { ...x, used: true } : x)) }))
    setShow(null)
  }
  return (
    <>
      <PageHead title="Rewards" sub={`${t.name} member`} right={<span className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-sm font-extrabold shadow-(--shadow-card) ring-1 ring-ink-100"><Coins size={15} className="text-saffron-500" />{guest.points}</span>} />
      <div className="space-y-3 px-4">
        <StampCard g={guest} big />
        {isCloud(guest) && guest.server.referral && <ReferCard outlet={outlet} referral={guest.server.referral} />}

        {/* points */}
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-600 to-brand-900 p-5 text-white">
          <div className="pointer-events-none absolute -right-8 -bottom-12 size-40 rounded-full bg-white/10" />
          <div className="flex items-start justify-between">
            <div><div className="text-xs font-semibold text-white/70">Loyalty points</div><div className="mt-0.5 text-4xl font-extrabold tabular">{guest.points}</div><div className="text-xs text-white/70">Worth up to {inr(rules.redeem.filter((o) => o.points <= guest.points).at(-1)?.value ?? 0)} off</div></div>
            <span className="flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-xs font-bold"><Crown size={13} className="text-saffron-400" />{t.name}</span>
          </div>
          {t.next && (
            <div className="mt-4">
              <div className="h-2 overflow-hidden rounded-full bg-white/15"><motion.div initial={{ width: 0 }} animate={{ width: `${Math.min(100, (t.spend / t.at) * 100)}%` }} transition={{ duration: 0.9, ease }} className="h-full rounded-full bg-saffron-400" /></div>
              <div className="mt-1.5 text-[11px] text-white/70">Spend {inr(Math.max(0, t.at - t.spend))} more to reach {t.next}</div>
            </div>
          )}
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            {rules.redeem.map((o) => (
              <div key={o.points} className={cn('rounded-xl p-2 ring-1', guest.points >= o.points ? 'bg-white text-ink-900 ring-white' : 'bg-white/5 text-white/60 ring-white/15')}>
                <div className="text-sm font-extrabold">{inr(o.value)} off</div><div className="text-[10px] font-semibold opacity-70">{o.points} pts</div>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-white/60">Use points in your cart before you place an order. Earn 1 point for every {inr(rules.rupeesPerPoint)}.</p>
        </div>

        {isBirthdayMonth && (
          <button onClick={claimBirthday} className="flex w-full items-center gap-3 rounded-3xl bg-rose-50 p-4 text-left ring-1 ring-rose-100">
            <span className="grid size-11 place-items-center rounded-2xl bg-rose-500 text-white"><Cake size={22} /></span>
            <div className="flex-1"><div className="font-bold">Happy birthday month!</div><div className="text-xs text-ink-500">Tap to unlock a free dessert.</div></div>
          </button>
        )}

        {/* vouchers */}
        <div>
          <div className="mb-2 text-sm font-extrabold">Your gifts</div>
          {open.length === 0 ? (
            <div className="rounded-2xl bg-white p-4 text-sm text-ink-400 ring-1 ring-ink-100">Complete your stamp card to unlock a gift.</div>
          ) : (
            <div className="space-y-2">
              {open.map((r) => (
                <motion.button key={r.code} layout whileTap={{ scale: 0.98 }} onClick={() => setShow(r.code)} className="relative flex w-full items-center gap-3 overflow-hidden rounded-2xl bg-white p-3.5 text-left ring-2 ring-saffron-300">
                  <span className="grid size-11 place-items-center rounded-xl bg-saffron-100 text-saffron-600"><Ticket size={22} /></span>
                  <div className="flex-1"><div className="font-bold">{r.label}</div><div className="font-mono text-xs text-ink-400">{r.code}</div></div>
                  <span className="rounded-lg bg-saffron-400 px-2.5 py-1 text-xs font-extrabold text-ink-900">Use</span>
                </motion.button>
              ))}
            </div>
          )}
          {used.length > 0 && <div className="mt-2 text-xs text-ink-400">{used.length} gift{used.length > 1 ? 's' : ''} used</div>}
        </div>

        <div className="rounded-3xl bg-white p-4 ring-1 ring-ink-100">
          <div className="text-sm font-extrabold">Enjoyed your visit?</div>
          <p className="mt-0.5 text-xs text-ink-500">A review on Google helps {outlet.name} a lot.</p>
          <GoogleButton outlet={outlet} className="mt-3" />
        </div>

        <div>
          <div className="mb-2 text-sm font-extrabold">Points history</div>
          <div className="divide-y divide-ink-100 rounded-2xl bg-white ring-1 ring-ink-100">
            {guest.ledger.slice(0, 12).map((e, i) => (
              <div key={i} className="flex items-center justify-between px-3.5 py-2.5 text-sm">
                <div><div className="font-semibold">{e.note}</div><div className="text-[11px] text-ink-400">{new Date(e.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</div></div>
                <span className={cn('font-extrabold tabular', e.delta > 0 ? 'text-brand-600' : 'text-rose-500')}>{e.delta > 0 ? '+' : ''}{e.delta}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <AnimatePresence>
        {show && (
          <div className="fixed inset-0 z-50 grid place-items-center p-6">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setShow(null)} className="absolute inset-0 bg-ink-900/60" />
            <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} transition={softSpring} className="relative w-full max-w-sm overflow-hidden rounded-[28px] bg-white text-center">
              <div className="bg-gradient-to-br from-saffron-400 to-saffron-500 p-6 text-ink-900"><Gift size={36} className="mx-auto text-white" /><div className="mt-2 text-lg font-extrabold">{guest.rewards.find((r) => r.code === show)?.label}</div></div>
              <div className="p-5">
                <div className="text-xs font-semibold text-ink-400">Show this code to your waiter</div>
                <div className="mt-1 font-mono text-3xl font-extrabold tracking-[0.2em]">{show}</div>
                <button onClick={() => useReward(show)} className="mt-5 h-12 w-full rounded-2xl bg-brand-500 font-bold text-white">Use it now</button>
                <button onClick={() => setShow(null)} className="mt-2 h-10 w-full text-sm font-bold text-ink-500">Keep for later</button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  )
}

function ProfilePage({ guest, setGuest, outlet, table, flash }: { guest: Guest; setGuest: (g: Guest | null) => void; outlet: { name: string; googleReviewUrl?: string; address?: string }; table: string; flash: (m: string) => void }) {
  const [edit, setEdit] = useState(false)
  const [name, setName] = useState(guest.name)
  const [birthday, setBirthday] = useState(guest.birthday ?? '')
  const [pinMode, setPinMode] = useState<null | 'old' | 'new'>(null)
  const [pin, setPin] = useState('')
  const [oldPin, setOldPin] = useState('')
  const [shake, setShake] = useState(0)
  const t = tierOf(guest)
  const visits = guest.visits.length
  const initials = guest.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()

  useEffect(() => {
    if (pin.length < 4 || !pinMode) return
    void (async () => {
      if (isCloud(guest)) {
        if (pinMode === 'old') return (setOldPin(pin), setPinMode('new'), setPin(''))
        try {
          await lp.changePin(oldPin, pin)
          flash('PIN changed')
          setPinMode(null)
        } catch (e) {
          flash((e as Error).message)
          setPinMode((e as LpError).code === 'wrong_pin' ? 'old' : 'new')
          setShake((s) => s + 1)
        }
        setPin('')
        return
      }
      if (pinMode === 'old') {
        if (await checkPin(guest.phone, pin)) (setPinMode('new'), setPin(''))
        else (setShake((s) => s + 1), setTimeout(() => setPin(''), 300))
      } else {
        await resetPin(guest.phone, pin)
        setGuest(findGuest(guest.phone)!)
        setPinMode(null)
        setPin('')
        flash('PIN changed')
      }
    })()
  }, [pin]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <PageHead title="Profile" />
      <div className="space-y-3 px-4">
        <div className="relative overflow-hidden rounded-3xl bg-white p-5 ring-1 ring-ink-100">
          <div className="flex items-center gap-4">
            <span className="grid size-16 place-items-center rounded-2xl bg-gradient-to-br from-brand-400 to-brand-600 text-xl font-extrabold text-white shadow-(--shadow-glow)">{initials}</span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-lg font-extrabold">{guest.name}</div>
              <div className="flex items-center gap-1.5 text-sm text-ink-500"><Phone size={13} /> +91 {guest.phone.slice(0, 5)} {guest.phone.slice(5)}</div>
              <div className="mt-1 inline-flex items-center gap-1 rounded-full bg-saffron-50 px-2 py-0.5 text-[11px] font-bold text-saffron-600"><Crown size={12} /> {t.name} · since {new Date(guest.createdAt).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}</div>
            </div>
            <button onClick={() => setEdit(!edit)} className="grid size-10 place-items-center rounded-xl bg-ink-50 text-ink-600" aria-label="Edit profile"><Pencil size={17} /></button>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            {[[visits, 'orders'], [guest.points, 'points'], [guest.cardsCompleted, 'cards done']].map(([n, l]) => (
              <div key={l as string} className="rounded-2xl bg-ink-50 py-2.5"><div className="text-lg font-extrabold tabular">{n}</div><div className="text-[11px] text-ink-500">{l}</div></div>
            ))}
          </div>
          <AnimatePresence initial={false}>
            {edit && (
              <motion.form initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} onSubmit={(e) => {
                  e.preventDefault()
                  if (name.trim().length < 2) return
                  if (isCloud(guest)) lp.profile({ name: name.trim(), birthday: birthday || null }).then((g) => (setGuest(g), flash('Profile saved'))).catch((er: Error) => flash(er.message))
                  else (setGuest(saveGuest({ ...guest, name: name.trim(), birthday: birthday || undefined })), flash('Profile saved'))
                  setEdit(false)
                }} className="space-y-3 overflow-hidden pt-4">
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" className={field} />
                <label className="block"><span className="mb-1 block text-xs font-bold text-ink-500">Birthday</span><input type="date" value={birthday} onChange={(e) => setBirthday(e.target.value)} className={field} /></label>
                <button type="submit" className="h-12 w-full rounded-2xl bg-brand-500 font-bold text-white">Save</button>
              </motion.form>
            )}
          </AnimatePresence>
        </div>

        <div className="divide-y divide-ink-100 overflow-hidden rounded-3xl bg-white ring-1 ring-ink-100">
          {[
            [KeyRound, 'Change PIN', () => (setPinMode('old'), setPin(''))],
            [Cake, guest.birthday ? `Birthday · ${new Date(guest.birthday).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}` : 'Add your birthday', () => setEdit(true)],
            [Heart, `Saved dishes · ${guest.favourites.length}`, () => flash('Find them under Favourites on the menu')]
          ].map(([I, l, fn], i) => {
            const Ic = I as typeof KeyRound
            return (
              <button key={i} onClick={fn as () => void} className="flex w-full items-center gap-3 px-4 py-3.5 text-left active:bg-ink-50">
                <span className="grid size-9 place-items-center rounded-xl bg-brand-50 text-brand-600"><Ic size={17} /></span>
                <span className="flex-1 text-sm font-semibold">{l as string}</span>
                <ChevronRight size={17} className="text-ink-300" />
              </button>
            )
          })}
        </div>

        <GoogleButton outlet={outlet} />

        <button onClick={() => (setSession(null), lp.signOut(), setGuest(null))} className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-bold text-rose-500 ring-1 ring-rose-100 active:bg-rose-50"><LogOut size={16} /> Log out</button>
        <p className="pb-4 text-center text-[11px] text-ink-400">{outlet.name} · Table {table} · Powered by BiteChez</p>
      </div>

      <AnimatePresence>
        {pinMode && (
          <div className="fixed inset-0 z-50 flex items-end justify-center">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setPinMode(null)} className="absolute inset-0 bg-ink-900/50" />
            <motion.div initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={softSpring} className="relative w-full max-w-xl rounded-t-[28px] bg-ink-50 px-4 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
              <div className="mb-2 text-center text-lg font-extrabold">{pinMode === 'old' ? 'Enter your current PIN' : 'Choose a new PIN'}</div>
              <PinPad value={pin} onChange={setPin} shake={shake} label="" />
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  )
}
