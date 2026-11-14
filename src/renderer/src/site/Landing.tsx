import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useInView, useScroll, useTransform, animate } from 'motion/react'
import {
  ArrowRight, Play, Check, ChefHat, QrCode, Receipt, LayoutGrid, Bike, Boxes, BarChart3, Users, ShieldCheck, WifiOff, Sparkles, Building2,
  Keyboard, Printer, Menu as MenuIcon, X, ChevronDown, Monitor, Smartphone, Zap, IndianRupee, Clock, Star
} from 'lucide-react'
import { cn } from '@/lib/format'
import { goTo } from '@/lib/route'
import { useAccount, plans as fallbackPlans, usePlans, usePlansFailed, useTrialDays } from '@/store/account'
import { RELEASES_URL } from '@/components/DeviceSettings'

const ease = [0.22, 1, 0.36, 1] as const

export function BrandMark({ className, light }: { className?: string; light?: boolean }) {
  return (
    <button onClick={() => goTo('/')} className={cn('flex items-center gap-2.5', className)} aria-label="BiteChez home">
      <span className="relative grid size-9 place-items-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-600 shadow-(--shadow-glow)">
        <svg viewBox="0 0 24 24" className="size-5 text-white" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 4v7a3 3 0 0 0 3 3v6" />
          <path d="M9 4v4M12 4v7a3 3 0 0 1-3 3" />
          <path d="M18 20V4c-2 1-3 3.5-3 7h3" />
        </svg>
        <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-saffron-400 ring-2 ring-white" />
      </span>
      <span className={cn('text-lg font-extrabold tracking-tight', light ? 'text-white' : 'text-ink-900')}>
        Bite<span className={light ? 'text-brand-200' : 'text-brand-600'}>Chez</span>
      </span>
    </button>
  )
}

const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

function Reveal({ children, delay = 0, className, y = 24 }: { children: React.ReactNode; delay?: number; className?: string; y?: number }) {
  return (
    <motion.div initial={{ opacity: 0, y }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-60px' }} transition={{ duration: 0.6, delay, ease }} className={className}>
      {children}
    </motion.div>
  )
}

function CountUp({ to, suffix = '', prefix = '' }: { to: number; suffix?: string; prefix?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const inView = useInView(ref, { once: true })
  useEffect(() => {
    if (!inView || !ref.current) return
    const c = animate(0, to, { duration: 1.4, ease, onUpdate: (v) => ref.current && (ref.current.textContent = `${prefix}${Math.round(v).toLocaleString('en-IN')}${suffix}`) })
    return () => c.stop()
  }, [inView, to, prefix, suffix])
  return <span ref={ref}>{prefix}0{suffix}</span>
}

// ---------------------------------------------------------------- nav

function Nav() {
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)
  const signedIn = useAccount((s) => !!s.sessionId)
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 12)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])
  const links: [string, string][] = [['features', 'Features'], ['screens', 'Product'], ['how', 'How it works'], ['pricing', 'Pricing'], ['faq', 'FAQ']]
  return (
    <header className={cn('fixed inset-x-0 top-0 z-50 transition-all duration-300', scrolled ? 'bg-white/85 shadow-[0_1px_0_rgb(0_0_0/0.06)] backdrop-blur-xl' : 'bg-transparent')}>
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4 sm:px-6">
        <BrandMark />
        <nav className="ml-6 hidden items-center gap-1 lg:flex">
          {links.map(([id, label]) => (
            <button key={id} onClick={() => scrollTo(id)} className="rounded-lg px-3 py-2 text-sm font-semibold text-ink-600 transition hover:bg-ink-50 hover:text-ink-900">{label}</button>
          ))}
        </nav>
        <div className="ml-auto hidden items-center gap-2 sm:flex">
          {signedIn ? (
            <button onClick={() => goTo('/app')} className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand-500 px-4 text-sm font-bold text-white shadow-(--shadow-glow) transition hover:bg-brand-600">Open my POS <ArrowRight size={16} /></button>
          ) : (
            <>
              <button onClick={() => goTo('/login')} className="h-10 rounded-xl px-4 text-sm font-bold text-ink-700 transition hover:bg-ink-50">Log in</button>
              <button onClick={() => goTo('/register')} className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand-500 px-4 text-sm font-bold text-white shadow-(--shadow-glow) transition hover:bg-brand-600">Start free <ArrowRight size={16} /></button>
            </>
          )}
        </div>
        <button onClick={() => setOpen(!open)} className="ml-auto grid size-10 place-items-center rounded-xl text-ink-700 hover:bg-ink-50 sm:ml-0 lg:hidden" aria-label="Menu">
          {open ? <X size={20} /> : <MenuIcon size={20} />}
        </button>
      </div>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden border-t border-ink-100 bg-white lg:hidden">
            <div className="flex flex-col gap-1 px-4 py-3">
              {links.map(([id, label]) => (
                <button key={id} onClick={() => (setOpen(false), setTimeout(() => scrollTo(id), 50))} className="rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-ink-700 hover:bg-ink-50">{label}</button>
              ))}
              <div className="mt-2 grid grid-cols-2 gap-2 sm:hidden">
                <button onClick={() => goTo('/login')} className="h-11 rounded-xl text-sm font-bold ring-1 ring-ink-200">Log in</button>
                <button onClick={() => goTo('/register')} className="h-11 rounded-xl bg-brand-500 text-sm font-bold text-white">Start free</button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  )
}

// ---------------------------------------------------------------- hero

const demoItems = [
  { code: 'PT', name: 'Paneer Tikka', price: 280, emoji: '🍢', hue: 28 },
  { code: 'BC', name: 'Butter Chicken', price: 390, emoji: '🍗', hue: 14 },
  { code: 'DM', name: 'Dal Makhani', price: 290, emoji: '🫘', hue: 8 },
  { code: 'BN', name: 'Butter Naan', price: 60, emoji: '🫓', hue: 38 },
  { code: 'ML', name: 'Mango Lassi', price: 140, emoji: '🥭', hue: 45 },
  { code: 'GJ', name: 'Gulab Jamun', price: 120, emoji: '🍮', hue: 20 }
]
const sequence = [0, 1, 3, 3, 2, 4]

function LiveMock() {
  const [step, setStep] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setStep((s) => (s + 1) % (sequence.length + 4)), 1100)
    return () => clearInterval(t)
  }, [])
  const added = sequence.slice(0, Math.min(step, sequence.length))
  const lines = demoItems.map((it, i) => ({ ...it, qty: added.filter((x) => x === i).length })).filter((l) => l.qty)
  const subtotal = lines.reduce((a, l) => a + l.price * l.qty, 0)
  const total = Math.round(subtotal * 1.05)
  const paid = step >= sequence.length + 1
  const active = step < sequence.length ? sequence[step] : -1

  return (
    <div className="relative">
      <div className="overflow-hidden rounded-2xl bg-white shadow-[0_30px_80px_-20px_rgb(11_77_49/0.35)] ring-1 ring-ink-900/10">
        <div className="flex items-center gap-1.5 border-b border-ink-100 bg-ink-50/70 px-3 py-2">
          <span className="size-2.5 rounded-full bg-rose-400" /><span className="size-2.5 rounded-full bg-saffron-400" /><span className="size-2.5 rounded-full bg-brand-400" />
          <span className="ml-3 text-[11px] font-semibold text-ink-400">BiteChez POS · Table T4 · 2 guests</span>
        </div>
        <div className="grid grid-cols-[1fr_190px] sm:grid-cols-[1fr_220px]">
          <div className="grid grid-cols-3 gap-2 p-3">
            {demoItems.map((it, i) => (
              <motion.div key={it.code} animate={active === i ? { scale: [1, 0.93, 1], boxShadow: '0 0 0 2px #31d17f' } : { scale: 1, boxShadow: '0 0 0 1px #eef1ef' }} transition={{ duration: 0.35 }} className="rounded-xl bg-white p-1.5">
                <div className="grid aspect-[4/3] place-items-center rounded-lg text-2xl sm:text-3xl" style={{ background: `radial-gradient(circle at 50% 60%, hsl(${it.hue} 95% 90%), hsl(${it.hue} 80% 96%))` }}>{it.emoji}</div>
                <div className="mt-1 truncate text-[10px] font-bold sm:text-[11px]">{it.name}</div>
                <div className="flex items-center justify-between text-[10px]"><span className="font-bold text-brand-700">₹{it.price}</span><span className="rounded bg-ink-50 px-1 font-mono text-[9px] text-ink-500">{it.code}</span></div>
              </motion.div>
            ))}
          </div>
          <div className="flex flex-col border-l border-ink-100 p-3">
            <div className="text-[11px] font-bold text-ink-800">Current order</div>
            <div className="mt-2 min-h-[132px] flex-1 space-y-1.5">
              <AnimatePresence initial={false}>
                {lines.map((l) => (
                  <motion.div key={l.code} layout initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="flex items-center gap-1.5 text-[10.5px]">
                    <span className="size-1.5 rounded-full bg-brand-500" />
                    <span className="flex-1 truncate font-semibold">{l.name}</span>
                    <span className="text-ink-400">×{l.qty}</span>
                    <span className="w-10 text-right font-bold tabular-nums">₹{l.price * l.qty}</span>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
            <div className="mt-2 space-y-0.5 border-t border-dashed border-ink-200 pt-2 text-[10px] text-ink-500">
              <div className="flex justify-between"><span>Subtotal</span><span className="tabular-nums">₹{subtotal}</span></div>
              <div className="flex justify-between"><span>GST 5%</span><span className="tabular-nums">₹{Math.round(subtotal * 0.05)}</span></div>
            </div>
            <motion.div animate={paid ? { backgroundColor: '#0b4d31' } : { backgroundColor: '#0fb866' }} className="mt-2 flex h-9 items-center justify-between rounded-lg px-2.5 text-[11px] font-bold text-white">
              <span>{paid ? 'Paid · UPI' : 'Pay  F10'}</span>
              <span className="tabular-nums">₹{total.toLocaleString('en-IN')}</span>
            </motion.div>
          </div>
        </div>
      </div>

      {/* floating event cards */}
      <motion.div animate={{ y: [0, -8, 0] }} transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }} className="absolute -top-6 -left-4 hidden rounded-2xl bg-white p-3 shadow-(--shadow-lift) ring-1 ring-ink-900/5 sm:block lg:-left-10">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-xl bg-saffron-50 text-saffron-600"><ChefHat size={18} /></span>
          <div><div className="text-xs font-bold">KOT #214 sent</div><div className="text-[11px] text-ink-400">Tandoor · 3 items</div></div>
        </div>
      </motion.div>
      <motion.div animate={{ y: [0, 8, 0] }} transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut', delay: 0.6 }} className="absolute -right-3 -bottom-7 rounded-2xl bg-white p-3 shadow-(--shadow-lift) ring-1 ring-ink-900/5 lg:-right-8">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-xl bg-brand-50 text-brand-600"><QrCode size={18} /></span>
          <div><div className="text-xs font-bold">New QR order · T7</div><div className="text-[11px] text-ink-400">Auto-sent to kitchen</div></div>
        </div>
      </motion.div>
      <motion.div animate={{ y: [0, -6, 0] }} transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut', delay: 1.2 }} className="absolute -bottom-8 -left-6 hidden rounded-2xl bg-ink-900 px-3 py-2.5 text-white shadow-(--shadow-lift) xl:block">
        <div className="text-[10px] text-ink-300">Today's sales</div>
        <div className="text-base font-extrabold">₹48,920</div>
        <div className="text-[10px] font-semibold text-brand-300">▲ 12% vs last Fri</div>
      </motion.div>
    </div>
  )
}

function Hero() {
  const trialDays = useTrialDays()
  const ref = useRef<HTMLDivElement>(null)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] })
  const y = useTransform(scrollYProgress, [0, 1], [0, 80])
  const startDemo = useAccount((s) => s.startDemo)
  return (
    <section ref={ref} className="relative overflow-hidden pt-28 pb-20 sm:pt-32 lg:pb-28">
      <div className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute -top-40 left-1/2 h-[560px] w-[1100px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(49_209_127/0.18),transparent)]" />
        <div className="absolute top-40 -right-40 h-[420px] w-[420px] rounded-full bg-[radial-gradient(closest-side,rgb(255_176_46/0.16),transparent)]" />
        <div className="absolute inset-0 bg-[linear-gradient(rgb(0_0_0/0.035)_1px,transparent_1px),linear-gradient(90deg,rgb(0_0_0/0.035)_1px,transparent_1px)] [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)] bg-[size:44px_44px]" />
      </div>
      <div className="mx-auto grid max-w-7xl items-center gap-14 px-4 sm:px-6 lg:grid-cols-[1.05fr_1fr]">
        <div>
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease }} className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-brand-700 shadow-(--shadow-card) ring-1 ring-brand-100">
            <span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-brand-400 opacity-60" /><span className="relative size-2 rounded-full bg-brand-500" /></span>
            Made for Indian restaurants · Works offline
          </motion.div>
          <motion.h1 initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.08, ease }} className="mt-5 text-[40px] leading-[1.05] font-extrabold tracking-tight text-ink-900 sm:text-6xl lg:text-[64px]">
            Bill faster. <br className="hidden sm:block" />
            Cook on time. <br />
            <span className="relative inline-block bg-gradient-to-r from-brand-500 to-brand-700 bg-clip-text text-transparent">
              Run it all from one counter.
              <motion.svg viewBox="0 0 300 12" className="absolute -bottom-2 left-0 w-full" initial={{ pathLength: 0 }}>
                <motion.path d="M2 9 C 80 2, 220 2, 298 8" fill="none" stroke="#ffb02e" strokeWidth="4" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1, delay: 0.7, ease }} />
              </motion.svg>
            </span>
          </motion.h1>
          <motion.p initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.16, ease }} className="mt-6 max-w-xl text-lg leading-relaxed text-ink-500">
            BiteChez is the POS for dine-in, takeaway and delivery. GST billing, kitchen tickets, tables, QR ordering, Swiggy and Zomato orders, stock and reports, all in one app that keeps working when the internet doesn't.
          </motion.p>
          <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.24, ease }} className="mt-8 flex flex-wrap gap-3">
            <motion.button whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }} onClick={() => goTo('/register')} className="inline-flex h-13 items-center gap-2 rounded-2xl bg-brand-500 px-6 text-base font-bold text-white shadow-(--shadow-glow) transition-colors hover:bg-brand-600">
              Start {trialDays}-day free trial <ArrowRight size={18} />
            </motion.button>
            <motion.button whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }} onClick={() => (startDemo(), goTo('/app'))} className="inline-flex h-13 items-center gap-2 rounded-2xl bg-white px-6 text-base font-bold text-ink-800 shadow-(--shadow-card) ring-1 ring-ink-200 transition hover:ring-ink-300">
              <span className="grid size-7 place-items-center rounded-full bg-brand-50 text-brand-600"><Play size={13} className="fill-current" /></span> Try the live demo
            </motion.button>
          </motion.div>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }} className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold text-ink-500">
            {['No card needed', 'Set up in 10 minutes', 'Windows, web and phone'].map((t) => (
              <span key={t} className="flex items-center gap-1.5"><Check size={16} className="text-brand-500" /> {t}</span>
            ))}
          </motion.div>
        </div>
        <motion.div style={{ y }} initial={{ opacity: 0, y: 40, rotate: 1.5 }} animate={{ opacity: 1, y: 0, rotate: 0 }} transition={{ duration: 0.9, delay: 0.2, ease }} className="relative mx-auto w-full max-w-[620px] lg:mx-0">
          <LiveMock />
        </motion.div>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- marquee

const chips = ['GST invoices', 'Kitchen display', 'QR table ordering', 'Swiggy & Zomato', 'Split bills', 'UPI, card & cash', 'Keyboard billing', 'Recipes & food cost', 'Low-stock alerts', 'Loyalty points', 'WhatsApp bills', 'Day-end Z-report', 'Staff PINs', 'Audit log', 'Multi-outlet', 'Thermal printing']

function Marquee() {
  return (
    <div className="relative overflow-hidden border-y border-ink-100 bg-white py-4 [mask-image:linear-gradient(90deg,transparent,black_10%,black_90%,transparent)]">
      <div className="flex w-max animate-[marquee_40s_linear_infinite] gap-3 hover:[animation-play-state:paused]">
        {[...chips, ...chips].map((c, i) => (
          <span key={i} className="flex shrink-0 items-center gap-2 rounded-full bg-ink-50 px-4 py-2 text-sm font-semibold text-ink-600 ring-1 ring-ink-100">
            <span className="size-1.5 rounded-full bg-brand-400" /> {c}
          </span>
        ))}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- features

function SectionHead({ eyebrow, title, body, center = true }: { eyebrow: string; title: React.ReactNode; body?: string; center?: boolean }) {
  return (
    <Reveal className={cn('max-w-2xl', center && 'mx-auto text-center')}>
      <div className="text-sm font-bold text-brand-600">{eyebrow}</div>
      <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-ink-900 sm:text-[42px] sm:leading-[1.1]">{title}</h2>
      {body && <p className="mt-4 text-lg text-ink-500">{body}</p>}
    </Reveal>
  )
}

function KeysArt() {
  const keys = ['B', 'C', '↵', 'F9', 'F10']
  return (
    <div className="flex items-end gap-1.5">
      {keys.map((k, i) => (
        <motion.kbd key={k} animate={{ y: [0, 3, 0] }} transition={{ duration: 0.4, delay: i * 0.25, repeat: Infinity, repeatDelay: 2 }} className="grid h-10 min-w-10 place-items-center rounded-lg bg-white px-2 font-mono text-sm font-bold text-ink-700 shadow-[0_3px_0_#d9dfdc] ring-1 ring-ink-200">{k}</motion.kbd>
      ))}
    </div>
  )
}

function KotArt() {
  const cols = [['New', 'bg-rose-400', 2], ['Cooking', 'bg-saffron-400', 3], ['Ready', 'bg-brand-400', 1]] as const
  return (
    <div className="grid grid-cols-3 gap-2">
      {cols.map(([l, c, n], ci) => (
        <div key={l} className="rounded-xl bg-white/70 p-2 ring-1 ring-ink-100">
          <div className="mb-1.5 flex items-center gap-1 text-[10px] font-bold text-ink-500"><span className={cn('size-1.5 rounded-full', c)} />{l}</div>
          {Array.from({ length: n }).map((_, i) => (
            <motion.div key={i} initial={{ opacity: 0, y: -6 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: 0.2 + ci * 0.2 + i * 0.1 }} className="mb-1 rounded-md bg-white p-1.5 shadow-sm ring-1 ring-ink-100">
              <div className="h-1.5 w-3/4 rounded bg-ink-200" /><div className="mt-1 h-1 w-1/2 rounded bg-ink-100" />
            </motion.div>
          ))}
        </div>
      ))}
    </div>
  )
}

function TablesArt() {
  const t = ['bg-brand-100', 'bg-saffron-100', 'bg-brand-100', 'bg-ink-100', 'bg-saffron-100', 'bg-brand-100', 'bg-brand-900/15', 'bg-brand-100']
  return (
    <div className="grid grid-cols-4 gap-2">
      {t.map((c, i) => (
        <motion.div key={i} initial={{ scale: 0.6, opacity: 0 }} whileInView={{ scale: 1, opacity: 1 }} viewport={{ once: true }} transition={{ delay: i * 0.05, type: 'spring', stiffness: 300, damping: 20 }} className={cn('grid aspect-square place-items-center rounded-full text-[10px] font-bold text-ink-600', c)}>T{i + 1}</motion.div>
      ))}
    </div>
  )
}

function QrArt() {
  return (
    <div className="flex items-center gap-4">
      <div className="grid size-20 grid-cols-5 gap-0.5 rounded-xl bg-white p-2 ring-1 ring-ink-100">
        {Array.from({ length: 25 }).map((_, i) => <span key={i} className={cn('rounded-[2px]', [0, 1, 3, 4, 5, 9, 12, 15, 19, 20, 21, 23, 24, 7, 17].includes(i) ? 'bg-ink-900' : 'bg-transparent')} />)}
      </div>
      <motion.div animate={{ x: [0, 6, 0] }} transition={{ duration: 1.6, repeat: Infinity }} className="text-brand-500"><ArrowRight size={20} /></motion.div>
      <div className="w-24 rounded-xl bg-white p-2 text-[10px] ring-1 ring-ink-100">
        <div className="font-bold">Table T7</div>
        <div className="mt-1 flex justify-between text-ink-500"><span>2× Naan</span><span>₹120</span></div>
        <div className="mt-1 rounded bg-brand-500 py-0.5 text-center font-bold text-white">Order</div>
      </div>
    </div>
  )
}

function ChartArt() {
  const bars = [40, 55, 38, 70, 62, 88, 76]
  return (
    <div className="flex h-24 items-end gap-2">
      {bars.map((h, i) => (
        <motion.div key={i} initial={{ height: 0 }} whileInView={{ height: `${h}%` }} viewport={{ once: true }} transition={{ duration: 0.8, delay: i * 0.06, ease }} className={cn('flex-1 rounded-t-md', i === 5 ? 'bg-brand-500' : 'bg-brand-200')} />
      ))}
    </div>
  )
}

const features: { icon: typeof Receipt; title: string; body: string; art?: React.ReactNode; span?: string; tone?: string }[] = [
  { icon: Keyboard, title: 'Bill in three taps, or none', body: 'Tap items or type short codes like BC and press Enter. F9 sends the KOT, F10 takes payment. Split, hold, discounts and GST invoices built in.', art: <KeysArt />, span: 'lg:col-span-2', tone: 'from-brand-50 to-white' },
  { icon: ChefHat, title: 'Kitchen display', body: 'KOTs land on the right station: tandoor, main, bar, dessert. Timers turn red when a ticket runs late.', art: <KotArt />, tone: 'from-saffron-50 to-white' },
  { icon: LayoutGrid, title: 'Live table floor', body: 'See who is seated, eating or waiting for the bill. Move, merge and reserve tables in a tap.', art: <TablesArt />, tone: 'from-brand-50 to-white' },
  { icon: QrCode, title: 'QR table ordering', body: 'Guests scan, browse your menu and order. It goes straight to the kitchen, even on the restaurant Wi-Fi with no internet.', art: <QrArt />, span: 'lg:col-span-2', tone: 'from-ink-50 to-white' },
  { icon: Bike, title: 'Swiggy & Zomato in one queue', body: 'Online orders arrive next to dine-in. Auto-accept, auto-KOT and one switch to pause every app.' },
  { icon: Boxes, title: 'Stock and recipes', body: 'Every sale deducts raw materials. Get low-stock alerts, purchase orders and food-cost per dish.' },
  { icon: BarChart3, title: 'Reports that answer questions', body: 'Sales by hour, item, channel and staff. GSTR-ready summaries and a one-tap day-end Z-report.', art: <ChartArt />, tone: 'from-brand-50 to-white' },
  { icon: Users, title: 'Customers and loyalty', body: 'Know your regulars. Points, gift cards and win-back offers by WhatsApp and SMS.' },
  { icon: ShieldCheck, title: 'Staff PINs and approvals', body: 'Roles for owner, manager, cashier, captain and chef. Voids and discounts need a manager PIN and are logged.' },
  { icon: WifiOff, title: 'Never stops billing', body: 'Internet down? Keep billing. Data is saved in an encrypted database on the PC and syncs when you are back.' },
  { icon: Sparkles, title: 'AI insights', body: 'Spot stars and dead weight on your menu, forecast stock and flag unusual voids before they cost you.' },
  { icon: Building2, title: 'One brand, many outlets', body: 'Central menu and prices, outlet-wise reports and a switcher at the top of every screen.' }
]

function Features() {
  return (
    <section id="features" className="scroll-mt-20 py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <SectionHead eyebrow="Everything in one app" title={<>Everything your restaurant runs on, in one place</>} body="Stop juggling a billing machine, a tablet for each app and a notebook for stock." />
        <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f, i) => (
            <Reveal key={f.title} delay={(i % 3) * 0.06} className={f.span}>
              <motion.div whileHover={{ y: -4 }} transition={{ type: 'spring', stiffness: 300, damping: 24 }} className={cn('group flex h-full flex-col overflow-hidden rounded-3xl bg-gradient-to-b p-6 ring-1 ring-ink-100 transition-shadow hover:shadow-(--shadow-lift)', f.tone ?? 'from-white to-white')}>
                <span className="grid size-11 place-items-center rounded-2xl bg-white text-brand-600 shadow-(--shadow-card) ring-1 ring-ink-100 transition-transform group-hover:scale-110 group-hover:-rotate-6"><f.icon size={20} /></span>
                <h3 className="mt-4 text-lg font-extrabold text-ink-900">{f.title}</h3>
                <p className="mt-1.5 text-[15px] leading-relaxed text-ink-500">{f.body}</p>
                {f.art && <div className="mt-6 pt-1">{f.art}</div>}
              </motion.div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- product screens

const screens = [
  { id: 'pos', label: 'Billing', icon: Receipt, img: 'pos', body: 'Picture menu, short codes and a cart that shows what is already in the kitchen.' },
  { id: 'kitchen', label: 'Kitchen', icon: ChefHat, img: 'kitchen', body: 'New, cooking, ready and served columns, filtered by station.' },
  { id: 'tables', label: 'Tables', icon: LayoutGrid, img: 'tables', body: 'Every table drawn with its seats, guests and running bill.' },
  { id: 'dashboard', label: 'Dashboard', icon: BarChart3, img: 'dashboard', body: "Today's sales, channels and live orders on one screen." }
]

function Screens() {
  const [tab, setTab] = useState(0)
  useEffect(() => {
    const t = setTimeout(() => setTab((x) => (x + 1) % screens.length), 6000)
    return () => clearTimeout(t)
  }, [tab])
  const s = screens[tab]
  return (
    <section id="screens" className="relative scroll-mt-20 overflow-hidden bg-brand-900 py-24 text-white">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -top-32 left-1/4 h-96 w-96 rounded-full bg-brand-500/25 blur-3xl" />
        <div className="absolute right-0 bottom-0 h-80 w-80 rounded-full bg-saffron-400/15 blur-3xl" />
      </div>
      <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
        <Reveal className="mx-auto max-w-2xl text-center">
          <div className="text-sm font-bold text-brand-300">See it in action</div>
          <h2 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-[42px] sm:leading-[1.1]">Built for the rush hour</h2>
          <p className="mt-4 text-lg text-brand-100/80">Real screens from BiteChez. Every page opens in under a tenth of a second.</p>
        </Reveal>
        <div className="mt-10 flex flex-wrap justify-center gap-2">
          {screens.map((x, i) => (
            <button key={x.id} onClick={() => setTab(i)} className={cn('relative flex h-11 items-center gap-2 overflow-hidden rounded-xl px-4 text-sm font-bold transition', tab === i ? 'bg-white text-brand-900' : 'bg-white/10 text-white hover:bg-white/15')}>
              <x.icon size={16} /> {x.label}
              {tab === i && <motion.span key={tab} initial={{ width: 0 }} animate={{ width: '100%' }} transition={{ duration: 6, ease: 'linear' }} className="absolute bottom-0 left-0 h-0.5 bg-brand-400" />}
            </button>
          ))}
        </div>
        <p className="mt-4 text-center text-sm text-brand-100/70">{s.body}</p>
        <Reveal className="mx-auto mt-8 max-w-5xl">
          <div className="overflow-hidden rounded-2xl bg-white/5 p-2 ring-1 ring-white/15 backdrop-blur">
            <div className="flex items-center gap-1.5 px-2 pb-2">
              <span className="size-2.5 rounded-full bg-white/25" /><span className="size-2.5 rounded-full bg-white/25" /><span className="size-2.5 rounded-full bg-white/25" />
            </div>
            <div className="relative aspect-[16/10] overflow-hidden rounded-xl bg-white">
              <AnimatePresence mode="popLayout">
                <motion.img key={s.id} src={`./landing/${s.img}.webp`} alt={`BiteChez ${s.label} screen`} loading="lazy" initial={{ opacity: 0, scale: 1.03 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5, ease }} className="absolute inset-0 size-full object-cover object-top" />
              </AnimatePresence>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- how it works + numbers

function How() {
  const steps = [
    { icon: Smartphone, title: 'Create your account', body: 'Add your restaurant, GSTIN and FSSAI. Takes about five minutes.' },
    { icon: Monitor, title: 'Install on the counter', body: 'Download for Windows or open it in any browser. Connect your thermal printer.' },
    { icon: Zap, title: 'Start billing', body: 'Load the menu, set staff PINs and take your first order the same day.' }
  ]
  return (
    <section id="how" className="scroll-mt-20 py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <SectionHead eyebrow="How it works" title="Live in three steps" />
        <div className="relative mt-14 grid gap-6 md:grid-cols-3">
          <div className="absolute top-8 right-[16%] left-[16%] hidden h-0.5 bg-ink-100 md:block">
            <motion.div initial={{ scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true }} transition={{ duration: 1.4, ease }} className="h-full origin-left bg-gradient-to-r from-brand-400 to-saffron-400" />
          </div>
          {steps.map((s, i) => (
            <Reveal key={s.title} delay={i * 0.15} className="relative text-center">
              <div className="relative mx-auto grid size-16 place-items-center rounded-2xl bg-white text-brand-600 shadow-(--shadow-lift) ring-1 ring-ink-100">
                <s.icon size={26} />
                <span className="absolute -top-2 -right-2 grid size-6 place-items-center rounded-full bg-brand-500 text-xs font-extrabold text-white ring-4 ring-white">{i + 1}</span>
              </div>
              <h3 className="mt-5 text-lg font-extrabold">{s.title}</h3>
              <p className="mx-auto mt-1.5 max-w-xs text-ink-500">{s.body}</p>
            </Reveal>
          ))}
        </div>

        <div className="mt-20 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[
            { icon: Clock, n: 100, prefix: '<', suffix: ' ms', label: 'to open any screen' },
            { icon: WifiOff, n: 0, label: 'internet needed to bill', suffix: '' },
            { icon: LayoutGrid, n: 20, suffix: '+', label: 'tools in one app' },
            { icon: Printer, n: 3, suffix: ' sec', label: 'from order to KOT print' }
          ].map((s, i) => (
            <Reveal key={s.label} delay={i * 0.08}>
              <div className="rounded-3xl bg-ink-50 p-6 ring-1 ring-ink-100">
                <s.icon size={20} className="text-brand-600" />
                <div className="mt-3 text-4xl font-extrabold tracking-tight text-ink-900"><CountUp to={s.n} prefix={s.prefix} suffix={s.suffix} /></div>
                <div className="mt-1 text-sm font-semibold text-ink-500">{s.label}</div>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- pricing

function Pricing() {
  const [yearly, setYearly] = useState(false)
  // Prices come from the admin panel; the built-in list shows until they load.
  const live = usePlans()
  const failed = usePlansFailed()
  const trialDays = useTrialDays()
  // The built-in list only shows when the server cannot be reached; otherwise cards wait for the real prices.
  const plans = live ? live.map((p) => ({ id: p.id, name: p.name, price: p.price_monthly, yearly: p.price_yearly, tag: p.tag ?? undefined, blurb: p.blurb, features: p.features })) : failed ? fallbackPlans.map((p) => ({ ...p, id: p.id.toLowerCase(), name: p.id })) : []
  const yearlySave = (() => {
    const p = plans.find((x) => x.price > 0 && x.yearly > 0)
    return p ? Math.round(12 - p.yearly / p.price) : 0
  })()
  return (
    <section id="pricing" className="scroll-mt-20 bg-ink-50/60 py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <SectionHead eyebrow="Pricing" title="Simple plans, no setup fee" body={`Every paid plan starts with a ${trialDays}-day free trial. Prices are per outlet and exclude GST.`} />
        <div className="mt-8 flex justify-center">
          <div className="relative flex rounded-2xl bg-white p-1 ring-1 ring-ink-200">
            {(['Monthly', 'Yearly'] as const).map((l, i) => (
              <button key={l} onClick={() => setYearly(i === 1)} className={cn('relative z-10 h-10 rounded-xl px-5 text-sm font-bold transition-colors', yearly === (i === 1) ? 'text-white' : 'text-ink-600')}>
                {yearly === (i === 1) && <motion.span layoutId="bill-cycle" className="absolute inset-0 -z-10 rounded-xl bg-brand-500" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />}
                {l} {i === 1 && yearlySave > 0 && <span className={cn('ml-1 rounded-md px-1.5 py-0.5 text-[10px]', yearly ? 'bg-white/20' : 'bg-saffron-100 text-saffron-600')}>{yearlySave} month{yearlySave === 1 ? '' : 's'} free</span>}
              </button>
            ))}
          </div>
        </div>
        {!plans.length && <div className="mt-10 grid gap-5 lg:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="h-[480px] animate-pulse rounded-3xl bg-white ring-1 ring-ink-100" />)}</div>}
        <div className={cn('mt-10 grid gap-5', plans.length === 4 ? 'lg:grid-cols-4' : plans.length === 2 ? 'mx-auto max-w-4xl lg:grid-cols-2' : 'lg:grid-cols-3')}>
          {plans.map((p, i) => {
            const hot = !!p.tag
            const price = yearly ? Math.round(p.yearly / 12) : p.price
            return (
              <Reveal key={p.id} delay={i * 0.08}>
                <motion.div whileHover={{ y: -6 }} className={cn('relative flex h-full flex-col rounded-3xl p-7', hot ? 'bg-brand-900 text-white shadow-[0_30px_60px_-20px_rgb(11_77_49/0.5)]' : 'bg-white ring-1 ring-ink-200')}>
                  {p.tag && <span className="absolute -top-3 left-7 rounded-full bg-saffron-400 px-3 py-1 text-xs font-extrabold text-ink-900">{p.tag}</span>}
                  <div className="text-lg font-extrabold">{p.name}</div>
                  <div className={cn('text-sm', hot ? 'text-brand-100/80' : 'text-ink-500')}>{p.blurb}</div>
                  <div className="mt-5 flex items-end gap-1">
                    <span className="flex items-center text-5xl font-extrabold tracking-tight"><IndianRupee size={34} strokeWidth={2.6} />{price.toLocaleString('en-IN')}</span>
                    <span className={cn('mb-1.5 text-sm font-semibold', hot ? 'text-brand-100/70' : 'text-ink-400')}>{p.price ? '/month' : 'forever'}</span>
                  </div>
                  {yearly && p.yearly > 0 && <div className={cn('text-xs font-semibold', hot ? 'text-brand-200' : 'text-brand-600')}>Billed ₹{p.yearly.toLocaleString('en-IN')} a year</div>}
                  <ul className="mt-6 flex-1 space-y-2.5 text-[15px]">
                    {p.features.map((f) => (
                      <li key={f} className="flex gap-2.5"><Check size={18} className={cn('mt-0.5 shrink-0', hot ? 'text-brand-300' : 'text-brand-500')} />{f}</li>
                    ))}
                  </ul>
                  <button onClick={() => goTo(`/register?plan=${p.id}`)} className={cn('mt-8 h-12 rounded-2xl text-sm font-bold transition', hot ? 'bg-brand-400 text-brand-900 hover:bg-brand-300' : 'bg-ink-900 text-white hover:bg-ink-800')}>
                    {p.price ? 'Start free trial' : 'Start for free'}
                  </button>
                </motion.div>
              </Reveal>
            )
          })}
        </div>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- faq

const faqs = [
  ['Does BiteChez work without internet?', 'Yes. Billing, KOTs, tables and printing all run on the counter PC. Online orders, WhatsApp bills and cloud sync catch up as soon as the connection is back.'],
  ['What hardware do I need?', 'Any Windows 10 or 11 PC or laptop, and a USB or network thermal printer (58 or 80 mm). A cash drawer connected to the printer opens automatically. Captains can use any phone browser.'],
  ['Are the bills GST compliant?', 'Bills show your GSTIN, FSSAI number, HSN/SAC and CGST/SGST split, with a continuous bill series. The GST summary helps you file GSTR-1 and GSTR-3B.'],
  ['Can I take Swiggy and Zomato orders?', 'On Growth and Pro, aggregator orders appear in the same queue as dine-in. Connect your partner API keys in Settings and they start flowing.'],
  ['Is my data safe?', 'Data on the counter PC is stored in an encrypted database locked to your Windows account. Every void, discount and refund is in a tamper-evident audit log. Daily backups are made automatically.'],
  ['Can I move from my current POS?', 'Export your menu as a spreadsheet and import it in Item Menu. Customers can be imported the same way.']
]

function Faq() {
  const [open, setOpen] = useState(0)
  return (
    <section id="faq" className="scroll-mt-20 py-24">
      <div className="mx-auto grid max-w-7xl gap-12 px-4 sm:px-6 lg:grid-cols-[1fr_1.4fr]">
        <SectionHead center={false} eyebrow="FAQ" title="Questions owners ask us" body="Can't find what you need? Start the free trial and look around. Nothing to install to try it." />
        <div className="divide-y divide-ink-100 rounded-3xl bg-white ring-1 ring-ink-100">
          {faqs.map(([q, a], i) => (
            <div key={q}>
              <button onClick={() => setOpen(open === i ? -1 : i)} className="flex w-full items-center gap-4 px-6 py-5 text-left">
                <span className="flex-1 text-base font-bold text-ink-900">{q}</span>
                <motion.span animate={{ rotate: open === i ? 180 : 0 }} className="grid size-8 shrink-0 place-items-center rounded-full bg-ink-50 text-ink-500"><ChevronDown size={18} /></motion.span>
              </button>
              <AnimatePresence initial={false}>
                {open === i && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease }} className="overflow-hidden">
                    <p className="px-6 pb-5 text-[15px] leading-relaxed text-ink-500">{a}</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- cta + footer

function Cta() {
  const startDemo = useAccount((s) => s.startDemo)
  return (
    <section className="px-4 pb-24 sm:px-6">
      <Reveal className="relative mx-auto max-w-7xl overflow-hidden rounded-[32px] bg-gradient-to-br from-brand-500 via-brand-600 to-brand-800 px-6 py-16 text-center text-white sm:px-12">
        <motion.div animate={{ rotate: 360 }} transition={{ duration: 60, repeat: Infinity, ease: 'linear' }} className="pointer-events-none absolute -top-40 -left-40 size-96 rounded-full border-[40px] border-white/5" />
        <motion.div animate={{ rotate: -360 }} transition={{ duration: 80, repeat: Infinity, ease: 'linear' }} className="pointer-events-none absolute -right-32 -bottom-48 size-[28rem] rounded-full border-[50px] border-saffron-400/10" />
        <div className="relative">
          <div className="mx-auto mb-5 flex w-fit gap-1 text-saffron-400">{Array.from({ length: 5 }).map((_, i) => <Star key={i} size={18} className="fill-current" />)}</div>
          <h2 className="mx-auto max-w-3xl text-3xl font-extrabold tracking-tight sm:text-5xl">Your next rush hour can be your calmest one</h2>
          <p className="mx-auto mt-4 max-w-xl text-lg text-brand-50/85">Start free today. Your menu, tables and first bill can be ready before dinner service.</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <motion.button whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }} onClick={() => goTo('/register')} className="inline-flex h-13 items-center gap-2 rounded-2xl bg-white px-6 font-bold text-brand-800">Create free account <ArrowRight size={18} /></motion.button>
            <motion.button whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }} onClick={() => (startDemo(), goTo('/app'))} className="inline-flex h-13 items-center gap-2 rounded-2xl bg-white/10 px-6 font-bold text-white ring-1 ring-white/30 hover:bg-white/15">Try the live demo</motion.button>
            <a href={RELEASES_URL} target="_blank" rel="noreferrer" className="inline-flex h-13 items-center gap-2 rounded-2xl bg-white/10 px-6 font-bold text-white ring-1 ring-white/30 hover:bg-white/15"><Monitor size={18} /> Download for Windows</a>
          </div>
        </div>
      </Reveal>
    </section>
  )
}

function Footer() {
  const cols: [string, [string, () => void][]][] = [
    ['Product', [['Features', () => scrollTo('features')], ['Pricing', () => scrollTo('pricing')], ['Live demo', () => (useAccount.getState().startDemo(), goTo('/app'))], ['Download for Windows', () => window.open(RELEASES_URL, '_blank')]]],
    ['Account', [['Create account', () => goTo('/register')], ['Log in', () => goTo('/login')], ['Forgot password', () => goTo('/login?forgot')]]],
    ['Help', [['How it works', () => scrollTo('how')], ['FAQ', () => scrollTo('faq')]]]
  ]
  return (
    <footer className="border-t border-ink-100 bg-white">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.5fr_1fr_1fr_1fr]">
        <div>
          <BrandMark />
          <p className="mt-4 max-w-xs text-sm text-ink-500">The restaurant POS for billing, kitchen, tables and online orders. Made in India.</p>
        </div>
        {cols.map(([h, links]) => (
          <div key={h}>
            <div className="text-sm font-extrabold text-ink-900">{h}</div>
            <ul className="mt-3 space-y-2">
              {links.map(([l, fn]) => (
                <li key={l}><button onClick={fn} className="text-sm text-ink-500 transition hover:text-brand-600">{l}</button></li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-ink-100 py-5 text-center text-xs text-ink-400">© {new Date().getFullYear()} BiteChez. All rights reserved.</div>
    </footer>
  )
}

export default function Landing() {
  useEffect(() => {
    document.title = 'BiteChez · Restaurant POS for billing, KOT, tables and online orders'
  }, [])
  return (
    <div className="min-h-dvh overflow-x-clip bg-white text-ink-900">
      <Nav />
      <main>
        <Hero />
        <Marquee />
        <Features />
        <Screens />
        <How />
        <Pricing />
        <Faq />
        <Cta />
      </main>
      <Footer />
    </div>
  )
}
