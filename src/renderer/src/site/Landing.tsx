import './landing.css'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from 'lenis'
import {
  ArrowRight, Play, Check, ChefHat, QrCode, Receipt, LayoutGrid, Bike, Boxes, BarChart3, Users, ShieldCheck, WifiOff, Building2, Globe,
  Menu as MenuIcon, X, Monitor, IndianRupee, Star, MessageCircle, Cloud, Sparkles, Printer, Clock, Plus
} from 'lucide-react'
import { cn } from '@/lib/format'
import { goTo } from '@/lib/route'
import { useAccount, plans as fallbackPlans, usePlans, usePlansFailed, useTrialDays } from '@/store/account'
import { RELEASES_URL } from '@/components/DeviceSettings'
import { BrandMark } from './brand'
import { OrderDemo, KitchenDemo, QrDemo, PayDemo, OutletsDemo, HeroTerminal, HeroPhone, HeroPrinter, Phone } from './landing/Demos'

export { BrandMark }

gsap.registerPlugin(ScrollTrigger)

const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

// One smooth scroller for the page; the nav and buttons scroll through it.
let lenis: Lenis | null = null
const scrollTo = (id: string) => {
  const el = document.getElementById(id)
  if (!el) return
  if (lenis) lenis.scrollTo(el, { offset: id === 'how' || id === 'product' ? 0 : -72, duration: 1.4 })
  else el.scrollIntoView({ behavior: 'smooth', block: 'start' })
}
const demo = () => (useAccount.getState().startDemo(), goTo('/app'))

/** Splits text into words that rise into view one by one. */
function Words({ text, className }: { text: string; className?: string }) {
  return (
    <>
      {text.split(' ').map((w, i, a) => (
        <span key={i} className="w">
          <span className={className}>{w}</span>
          {i < a.length - 1 ? ' ' : ''}
        </span>
      ))}
    </>
  )
}

/** Fades sections in as they scroll into view. Elements marked data-rise inside `root` rise in. */
function useRise(root: React.RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    if (!root.current) return
    const ctx = gsap.context(() => {
      const els = gsap.utils.toArray<HTMLElement>('[data-rise]')
      if (reduced()) return
      gsap.set(els, { y: 36, opacity: 0 })
      ScrollTrigger.batch(els, { start: 'top 88%', once: true, onEnter: (b) => gsap.to(b, { y: 0, opacity: 1, duration: 0.9, ease: 'expo.out', stagger: 0.08, overwrite: true }) })
    }, root)
    return () => ctx.revert()
  }, [root])
}

function Eyebrow({ children, light }: { children: React.ReactNode; light?: boolean }) {
  return (
    <div className={cn('inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-bold ring-1', light ? 'bg-white/10 text-brand-200 ring-white/15' : 'bg-white text-brand-700 ring-brand-100')}>
      <span className={cn('size-1.5 rounded-full', light ? 'bg-brand-300' : 'bg-brand-500')} /> {children}
    </div>
  )
}

// ---------------------------------------------------------------- nav

function Nav() {
  const ref = useRef<HTMLElement>(null)
  const [open, setOpen] = useState(false)
  const [solid, setSolid] = useState(false)
  const signedIn = useAccount((s) => !!s.sessionId)
  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      const show = gsap.to(ref.current, { yPercent: -130, duration: 0.45, ease: 'power3.out', paused: true })
      ScrollTrigger.create({
        start: 'top -80',
        end: 'max',
        onUpdate: (s) => {
          setSolid(s.scroll() > 40)
          if (s.direction === 1 && s.scroll() > 600) show.play()
          else show.reverse()
        },
        onLeaveBack: () => (setSolid(false), show.reverse())
      })
    })
    return () => ctx.revert()
  }, [])
  const links: [string, string][] = [['video', 'Tour'], ['features', 'Features'], ['how', 'How it works'], ['product', 'Product'], ['pricing', 'Pricing'], ['faq', 'FAQ']]
  return (
    <header ref={ref} data-intro="nav" className="fixed inset-x-0 top-0 z-50 px-3 pt-3 sm:px-5">
      <div className={cn('mx-auto flex h-14 max-w-6xl items-center gap-4 rounded-2xl px-3 transition-[background,box-shadow] duration-300 sm:px-4', solid || open ? 'bg-white/80 shadow-[0_10px_30px_-12px_rgb(11_77_49/0.18)] ring-1 ring-ink-900/5 backdrop-blur-xl' : 'bg-white/40 ring-1 ring-white/60 backdrop-blur-md')}>
        <BrandMark onClick={() => (lenis ? lenis.scrollTo(0) : window.scrollTo({ top: 0, behavior: 'smooth' }))} />
        <nav className="mx-auto hidden items-center gap-0.5 lg:flex">
          {links.map(([id, label]) => (
            <button key={id} onClick={() => scrollTo(id)} className="rounded-xl px-3.5 py-2 text-sm font-semibold text-ink-600 transition hover:bg-white hover:text-ink-900">{label}</button>
          ))}
        </nav>
        <div className="ml-auto hidden items-center gap-2 sm:flex lg:ml-0">
          {signedIn ? (
            <button onClick={() => goTo('/app')} className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand-500 px-4 text-sm font-bold text-white shadow-(--shadow-glow) transition hover:bg-brand-600">Open my POS <ArrowRight size={16} /></button>
          ) : (
            <>
              <button onClick={() => goTo('/login')} className="h-10 rounded-xl px-4 text-sm font-bold text-ink-700 transition hover:bg-white">Log in</button>
              <button onClick={() => goTo('/register')} className="group inline-flex h-10 items-center gap-1.5 rounded-xl bg-ink-900 px-4 text-sm font-bold text-white transition hover:bg-brand-700">Start free <ArrowRight size={15} className="transition group-hover:translate-x-0.5" /></button>
            </>
          )}
        </div>
        <button onClick={() => setOpen(!open)} className="ml-auto grid size-10 place-items-center rounded-xl text-ink-700 hover:bg-white sm:ml-0 lg:hidden" aria-label="Menu">{open ? <X size={20} /> : <MenuIcon size={20} />}</button>
      </div>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="mx-auto mt-2 max-w-6xl rounded-2xl bg-white p-3 shadow-(--shadow-lift) ring-1 ring-ink-100 lg:hidden">
            {links.map(([id, label]) => (
              <button key={id} onClick={() => (setOpen(false), setTimeout(() => scrollTo(id), 50))} className="block w-full rounded-xl px-3 py-3 text-left text-[15px] font-semibold text-ink-700 hover:bg-ink-50">{label}</button>
            ))}
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button onClick={() => goTo('/login')} className="h-11 rounded-xl text-sm font-bold ring-1 ring-ink-200">Log in</button>
              <button onClick={() => goTo('/register')} className="h-11 rounded-xl bg-brand-500 text-sm font-bold text-white">Start free</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  )
}

// ---------------------------------------------------------------- hero

function Hills() {
  const coins = [
    { x: 6, y: 72, s: 1, d: 0 }, { x: 14, y: 80, s: 0.8, d: 0.6 }, { x: 24, y: 76, s: 1.1, d: 1.1 }, { x: 74, y: 78, s: 0.9, d: 0.3 },
    { x: 83, y: 70, s: 1.15, d: 0.9 }, { x: 92, y: 79, s: 0.85, d: 1.4 }, { x: 34, y: 86, s: 0.7, d: 1.8 }, { x: 64, y: 86, s: 0.75, d: 2.1 }
  ]
  return (
    <>
      <svg data-hill="back" className="absolute inset-x-0 bottom-[20%] h-[45%] w-full" viewBox="0 0 1440 300" preserveAspectRatio="none" aria-hidden>
        <path d="M0 210 C 160 120 300 110 470 170 C 640 230 760 120 940 110 C 1120 100 1260 190 1440 150 V300 H0 Z" fill="#dff3e7" />
        <g fill="#bfe8cf">
          {[180, 330, 1110, 1260].map((x, i) => <ellipse key={i} cx={x} cy={150 - (i % 2) * 14} rx={70} ry={46} />)}
        </g>
      </svg>
      <svg data-hill="mid" className="absolute inset-x-0 bottom-[6%] h-[42%] w-full" viewBox="0 0 1440 300" preserveAspectRatio="none" aria-hidden>
        <defs>
          <linearGradient id="hmid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#a6f3c6" /><stop offset="1" stopColor="#6ce6a5" /></linearGradient>
        </defs>
        <path d="M0 160 C 200 60 420 70 620 140 C 760 190 900 110 1080 90 C 1240 72 1350 120 1440 140 V300 H0 Z" fill="url(#hmid)" />
      </svg>
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        {coins.map((c, i) => (
          <span key={i} data-coin className="absolute" style={{ left: `${c.x}%`, top: `${c.y}%`, transform: `scale(${c.s})` }}>
            <span className="sway block" style={{ animationDelay: `${c.d}s` }}>
              <span className="grid size-8 place-items-center rounded-full bg-gradient-to-b from-saffron-400 to-saffron-500 text-[13px] font-black text-white shadow-[inset_0_-3px_0_rgb(0_0_0/0.12),0_6px_14px_-4px_rgb(249_147_7/0.6)] ring-2 ring-saffron-100">₹</span>
              <span className="mx-auto block h-8 w-0.5 bg-brand-600/70" />
            </span>
          </span>
        ))}
      </div>
    </>
  )
}

function FrontHill() {
  return (
    <svg data-hill="front" className="pointer-events-none absolute inset-x-0 -bottom-px z-20 h-[24%] w-full" viewBox="0 0 1440 200" preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id="hfront" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#31d17f" /><stop offset="1" stopColor="#0fb866" /></linearGradient>
      </defs>
      <path d="M0 90 C 240 20 460 40 640 100 C 820 160 1000 60 1200 50 C 1320 44 1400 70 1440 80 V200 H0 Z" fill="url(#hfront)" />
      <path d="M0 140 C 300 100 520 120 760 150 C 980 178 1200 120 1440 130 V200 H0 Z" fill="#ffffff" />
      <g stroke="#059652" strokeWidth="3" strokeLinecap="round" opacity="0.55">
        {[60, 90, 300, 330, 1080, 1110, 1350, 1380].map((x, i) => <path key={i} d={`M${x} ${80 + (i % 3) * 6} q ${i % 2 ? 8 : -8} -22 ${i % 2 ? 4 : -2} -40`} fill="none" />)}
      </g>
    </svg>
  )
}

function Hero() {
  const ref = useRef<HTMLElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const trialDays = useTrialDays()
  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      // Scroll: the hills drift at different speeds and the counter comes closer.
      if (!reduced()) {
        const st = { trigger: ref.current, start: 'top top', end: 'bottom top', scrub: true }
        gsap.to('[data-hill="back"]', { yPercent: 18, ease: 'none', scrollTrigger: st })
        gsap.to('[data-hill="mid"]', { yPercent: 10, ease: 'none', scrollTrigger: st })
        gsap.to('[data-hero-copy]', { y: -90, opacity: 0.2, ease: 'none', scrollTrigger: st })
        gsap.to('[data-stage-wrap]', { scale: 1.1, y: -40, ease: 'none', scrollTrigger: st })
      }
      // Pointer: the 3D counter leans toward the cursor.
      const el = stage.current
      if (!el || reduced() || matchMedia('(pointer: coarse)').matches) return
      const rx = gsap.quickTo(el, 'rotationX', { duration: 0.9, ease: 'power3.out' })
      const ry = gsap.quickTo(el, 'rotationY', { duration: 0.9, ease: 'power3.out' })
      const move = (e: PointerEvent) => {
        const x = e.clientX / innerWidth - 0.5, y = e.clientY / innerHeight - 0.5
        ry(-10 + x * 14)
        rx(10 - y * 8)
      }
      ref.current?.addEventListener('pointermove', move)
      return () => ref.current?.removeEventListener('pointermove', move)
    }, ref)
    return () => ctx.revert()
  }, [])
  return (
    <section ref={ref} className="relative overflow-hidden bg-[linear-gradient(180deg,#eef9f2_0%,#f7fcf9_45%,#ffffff_100%)] pt-28 sm:pt-32">
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        <div className="absolute -top-40 left-1/2 h-[620px] w-[1200px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(49_209_127/0.16),transparent)]" />
        <div className="absolute top-24 -right-24 size-[420px] rounded-full bg-[radial-gradient(closest-side,rgb(255_176_46/0.14),transparent)]" />
        <div className="absolute inset-0 bg-[radial-gradient(rgb(11_77_49/0.08)_1px,transparent_1px)] [mask-image:radial-gradient(ellipse_at_top,black,transparent_65%)] bg-[size:22px_22px]" />
      </div>
      <div data-hero-copy className="relative mx-auto max-w-5xl px-4 text-center sm:px-6">
        <button data-intro="pill" onClick={() => scrollTo('features')} className="group inline-flex items-center gap-2 rounded-full bg-white/90 py-1 pr-3 pl-1 text-xs font-bold text-ink-700 shadow-(--shadow-card) ring-1 ring-brand-100 backdrop-blur">
          <span className="rounded-full bg-brand-500 px-2 py-0.5 text-[10px] text-white">New</span> Multi-outlet and online payments <ArrowRight size={13} className="text-brand-600 transition group-hover:translate-x-0.5" />
        </button>
        <h1 className="serif mt-6 text-[clamp(46px,8.4vw,112px)] leading-[0.94] text-ink-900">
          <span className="block"><Words text="Seamless billing," /></span>
          <span className="block">
            <span className="w"><span className="relative italic text-brand-600">happier<svg viewBox="0 0 300 20" className="absolute -bottom-[0.06em] left-0 h-[0.16em] w-full overflow-visible" aria-hidden><path data-intro="swash" d="M4 14 C 70 4, 200 2, 296 12" fill="none" stroke="#ffb02e" strokeWidth="7" strokeLinecap="round" /></svg></span>{' '}</span>
            <Words text="guests" />
          </span>
        </h1>
        <p data-intro="fade" className="mx-auto mt-6 max-w-2xl text-[17px] leading-relaxed text-ink-500 sm:text-lg">
          BiteChez is the restaurant POS for billing, kitchen tickets, tables, QR ordering and online payments, across every outlet. It keeps billing even when the internet doesn’t.
        </p>
        <div data-intro="fade" className="mt-8 flex flex-wrap justify-center gap-3">
          <button onClick={() => goTo('/register')} className="group inline-flex h-13 items-center gap-2 rounded-2xl bg-brand-500 px-6 text-[15px] font-bold text-white shadow-(--shadow-glow) transition hover:-translate-y-0.5 hover:bg-brand-600">
            Start {trialDays}-day free trial <ArrowRight size={18} className="transition group-hover:translate-x-1" />
          </button>
          <button onClick={() => scrollTo('video')} className="inline-flex h-13 items-center gap-2.5 rounded-2xl bg-white px-5 text-[15px] font-bold text-ink-800 shadow-(--shadow-card) ring-1 ring-ink-200 transition hover:-translate-y-0.5 hover:ring-ink-300">
            <span className="grid size-7 place-items-center rounded-full bg-brand-50 text-brand-600"><Play size={12} className="fill-current" /></span> Watch the tour
          </button>
        </div>
        <div data-intro="fade" className="mt-7 flex flex-wrap justify-center gap-x-5 gap-y-2 text-[13px] font-semibold text-ink-500">
          {['Works offline', 'GST bills', 'UPI, card, cash & online', 'Swiggy & Zomato'].map((t) => (
            <span key={t} className="flex items-center gap-1.5"><Check size={15} className="text-brand-500" /> {t}</span>
          ))}
        </div>
      </div>

      <div className="relative mt-10 h-[clamp(400px,58vw,700px)]">
        <Hills />
        <div data-stage-wrap className="absolute inset-x-0 bottom-[11%] z-10 flex justify-center [perspective:1600px]">
          <div ref={stage} data-intro="stage" className="preserve-3d relative w-[min(640px,80vw)]" style={{ transform: 'rotateX(10deg) rotateY(-10deg)' }}>
            {/* counter terminal */}
            <div className="preserve-3d relative">
              <div className="rounded-[22px] bg-gradient-to-b from-ink-800 to-ink-900 p-2 shadow-[0_50px_90px_-30px_rgb(11_77_49/0.55)] sm:rounded-[26px] sm:p-2.5">
                <div className="aspect-[16/10] overflow-hidden rounded-[15px] sm:rounded-[18px]"><HeroTerminal /></div>
              </div>
              <div className="mx-auto h-8 w-16 bg-gradient-to-b from-ink-700 to-ink-800 sm:h-12 sm:w-20" />
              <div className="mx-auto h-3 w-44 rounded-[50%] bg-ink-800 shadow-[0_18px_30px_-8px_rgb(0_0_0/0.5)] sm:w-56" />
            </div>
            {/* phone with the QR menu */}
            <div data-intro="phone" className="absolute -right-[9%] bottom-[8%] hidden sm:block" style={{ transform: 'translateZ(90px) rotateY(-16deg)' }}>
              <Phone className="h-[270px] w-[136px] lg:h-[300px] lg:w-[150px]"><HeroPhone /></Phone>
            </div>
            {/* kitchen printer */}
            <div data-intro="printer" className="absolute -left-[12%] bottom-[12%] hidden md:block" style={{ transform: 'translateZ(70px) rotateY(14deg)' }}>
              <HeroPrinter />
            </div>
            {/* floating events */}
            <div data-intro="chip" className="float absolute -top-6 -left-[6%] hidden rounded-2xl bg-white/95 p-2.5 shadow-(--shadow-lift) ring-1 ring-ink-900/5 backdrop-blur sm:block" style={{ transform: 'translateZ(140px)' }}>
              <div className="flex items-center gap-2.5"><span className="grid size-8 place-items-center rounded-xl bg-saffron-50 text-saffron-600"><ChefHat size={16} /></span><div className="text-left"><div className="text-[11px] font-extrabold">KOT #214 sent</div><div className="text-[10px] text-ink-400">Tandoor · 3 items</div></div></div>
            </div>
            <div data-intro="chip" className="float absolute -top-10 right-[4%] hidden rounded-2xl bg-ink-900 px-3 py-2 text-white shadow-(--shadow-lift) md:block" style={{ transform: 'translateZ(120px)', animationDelay: '1.2s' }}>
              <div className="text-[9px] text-ink-300">Paid online · T7</div>
              <div className="text-sm font-extrabold">₹567 <span className="text-[10px] font-bold text-brand-300">✓ closed</span></div>
            </div>
          </div>
        </div>
        <FrontHill />
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- marquee

const chips = ['GST invoices', 'Kitchen display', 'QR table ordering', 'Online payments', 'Multi-outlet', 'Swiggy & Zomato', 'Split bills', 'UPI, card & cash', 'Keyboard billing', 'Recipes & food cost', 'Low-stock alerts', 'Loyalty points', 'WhatsApp bills', 'Day-end Z-report', 'Staff PINs', 'Audit log', 'Thermal printing']

function Marquee() {
  return (
    <section className="relative bg-white py-10">
      <div className="mb-4 text-center text-xs font-bold tracking-[0.2em] text-ink-400 uppercase">Our top notch features</div>
      {[0, 1].map((row) => (
        <div key={row} className="relative overflow-hidden py-1.5 [mask-image:linear-gradient(90deg,transparent,black_12%,black_88%,transparent)]">
          <div className="marquee flex w-max gap-3" style={{ animationDirection: row ? 'reverse' : 'normal', animationDuration: row ? '46s' : '38s' }}>
            {[...chips, ...chips].map((c, i) => (
              <span key={i} className="flex shrink-0 items-center gap-2 rounded-full bg-[#f6faf7] px-4 py-2 text-sm font-semibold text-ink-600 ring-1 ring-ink-100">
                <span className={cn('size-1.5 rounded-full', (i + row) % 3 === 0 ? 'bg-saffron-400' : 'bg-brand-400')} /> {c}
              </span>
            ))}
          </div>
        </div>
      ))}
    </section>
  )
}

// ---------------------------------------------------------------- explainer video

// Chapter start times (seconds) in public/landing/explainer.mp4.
const chapters: [number, string][] = [
  [4.5, 'Meet BiteChez'], [19.9, 'Dashboard'], [32.3, 'POS billing'], [60.3, 'Tables'], [79.6, 'Kitchen screen'], [101.1, 'QR table ordering'],
  [121.9, 'Guest requests'], [132.7, 'Swiggy & Zomato'], [140.9, 'WhatsApp automation'], [199.7, 'Loyalty & rewards'], [221.6, 'Menu'],
  [233.1, 'Inventory'], [250.3, 'Staff & security'], [264.1, 'Shifts & reports'], [277.7, 'AI insights'], [286.9, 'Printers & outlets'], [300.6, 'Plans & free trial']
]

function Explainer() {
  const ref = useRef<HTMLElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const [now, setNow] = useState(-1)
  useRise(ref)
  const jump = (t: number) => {
    const v = video.current
    if (!v) return
    v.currentTime = t
    void v.play().catch(() => {})
  }
  const active = chapters.reduce((a, c, i) => (now >= c[0] - 0.2 ? i : a), -1)
  return (
    <section id="video" ref={ref} className="relative overflow-hidden bg-[linear-gradient(180deg,#ffffff,#f1f8f3)] py-20 sm:py-28">
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        <div className="absolute -top-24 -right-24 size-[460px] rounded-full bg-[radial-gradient(closest-side,rgb(49_209_127/0.16),transparent)]" />
        <div className="absolute bottom-0 -left-24 size-[420px] rounded-full bg-[radial-gradient(closest-side,rgb(255_176_46/0.14),transparent)]" />
      </div>
      <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-5 sm:px-8 lg:grid-cols-[1fr_auto] lg:gap-16">
        <div className="min-w-0">
          <div data-rise><Eyebrow>Watch the 5 minute tour</Eyebrow></div>
          <h2 data-rise className="serif mt-4 text-[clamp(36px,5.4vw,64px)] leading-[1] text-ink-900">See BiteChez <em className="text-brand-600">in action</em></h2>
          <p data-rise className="mt-4 max-w-lg text-lg text-ink-500">Every screen, from the first bill to WhatsApp automation and the day-close report. Tap a chapter to jump straight to it.</p>
          <div data-rise className="-mx-5 mt-7 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
            {chapters.map(([t, label], i) => (
              <button key={label} onClick={() => jump(t)} className={cn('inline-flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold ring-1 transition', i === active ? 'bg-brand-500 text-white ring-brand-500 shadow-[0_10px_24px_-12px_rgb(15_184_102/0.8)]' : 'bg-white text-ink-700 ring-ink-200 hover:ring-brand-300 hover:text-brand-700')}>
                <span className={cn('tabular text-xs', i === active ? 'text-brand-100' : 'text-ink-400')}>{Math.floor(t / 60)}:{String(Math.floor(t % 60)).padStart(2, '0')}</span> {label}
              </button>
            ))}
          </div>
        </div>
        <div data-rise className="mx-auto w-full max-w-[360px]">
          <div className="relative rounded-[44px] bg-ink-900 p-2.5 shadow-[0_50px_90px_-40px_rgb(11_77_49/0.55)] ring-1 ring-ink-700">
            <video
              ref={video}
              className="block aspect-[9/16] w-full rounded-[36px] bg-white object-cover"
              src="/landing/explainer.mp4"
              poster="/landing/explainer-poster.webp"
              controls
              playsInline
              preload="none"
              onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)}
            />
          </div>
        </div>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- tools

const tools: { icon: typeof Receipt; title: string; body: string; tone: string }[] = [
  { icon: Receipt, title: 'Bill in seconds', body: 'Tap or type short codes. Split, hold, discount, GST.', tone: 'bg-brand-500 text-white' },
  { icon: ChefHat, title: 'Kitchen display', body: 'KOTs land on the right station with timers.', tone: 'bg-saffron-400 text-white' },
  { icon: LayoutGrid, title: 'Live table floor', body: 'Floors, shapes, move, merge and settle.', tone: 'bg-[#dff3e7] text-brand-700' },
  { icon: QrCode, title: 'QR table ordering', body: 'Guests order and pay from their phone.', tone: 'bg-[#ffe9d1] text-saffron-600' },
  { icon: Globe, title: 'Online payments', body: 'Your own Cashfree or Razorpay. Bills close by themselves.', tone: 'bg-brand-900 text-brand-200' },
  { icon: Building2, title: 'Every outlet', body: 'Add outlets and switch in one click.', tone: 'bg-brand-500 text-white' },
  { icon: Bike, title: 'Swiggy & Zomato', body: 'Online orders in the same queue.', tone: 'bg-saffron-400 text-white' },
  { icon: Boxes, title: 'Stock & recipes', body: 'Every sale deducts raw material.', tone: 'bg-[#dff3e7] text-brand-700' },
  { icon: BarChart3, title: 'Reports that answer', body: 'Hourly, item, staff, GST and Z-report.', tone: 'bg-[#ffe9d1] text-saffron-600' },
  { icon: Users, title: 'Team & PINs', body: 'Roles, custom permissions, approvals.', tone: 'bg-brand-900 text-brand-200' },
  { icon: MessageCircle, title: 'WhatsApp bills', body: 'Bills and offers on WhatsApp.', tone: 'bg-brand-500 text-white' },
  { icon: WifiOff, title: 'Never stops billing', body: 'Offline first. Syncs when back.', tone: 'bg-saffron-400 text-white' }
]

function Tools() {
  const ref = useRef<HTMLElement>(null)
  useRise(ref)
  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      if (reduced()) return
      const tiles = gsap.utils.toArray<HTMLElement>('[data-tool]')
      gsap.set(tiles, { y: 50, opacity: 0, rotateX: -18, transformPerspective: 800 })
      ScrollTrigger.batch(tiles, { start: 'top 90%', once: true, onEnter: (b) => gsap.to(b, { y: 0, opacity: 1, rotateX: 0, duration: 0.9, ease: 'expo.out', stagger: 0.06 }) })
    }, ref)
    return () => ctx.revert()
  }, [])
  const tilt = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return
    const r = e.currentTarget.getBoundingClientRect()
    gsap.to(e.currentTarget, { rotateY: ((e.clientX - r.left) / r.width - 0.5) * 14, rotateX: -((e.clientY - r.top) / r.height - 0.5) * 14, y: -6, duration: 0.4, ease: 'power3.out', transformPerspective: 700 })
  }
  const untilt = (e: React.PointerEvent<HTMLDivElement>) => gsap.to(e.currentTarget, { rotateY: 0, rotateX: 0, y: 0, duration: 0.6, ease: 'expo.out' })
  return (
    <section id="features" ref={ref} className="relative bg-white py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <div data-rise><Eyebrow>Smart restaurant tools</Eyebrow></div>
          <h2 data-rise className="serif mt-4 text-[clamp(36px,5.4vw,64px)] leading-[1] text-ink-900">Everything your <em className="text-brand-600">counter</em> needs</h2>
          <p data-rise className="mt-4 text-lg text-ink-500">One app instead of a billing machine, a tablet per delivery app and a notebook for stock.</p>
        </div>
        <div className="mt-14 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {tools.map((t) => (
            <div key={t.title} data-tool onPointerMove={tilt} onPointerLeave={untilt} className="group relative rounded-3xl bg-[#f8fbf9] p-4 ring-1 ring-ink-100 transition-shadow hover:bg-white hover:shadow-[0_24px_50px_-24px_rgb(11_77_49/0.35)] sm:p-6">
              <span className={cn('grid size-12 place-items-center rounded-full shadow-[inset_0_-3px_0_rgb(0_0_0/0.08)] transition-transform duration-500 group-hover:scale-110 group-hover:-rotate-12 sm:size-14', t.tone)}><t.icon size={22} /></span>
              <h3 className="mt-4 text-[15px] font-extrabold text-ink-900 sm:text-base">{t.title}</h3>
              <p className="mt-1 text-[13px] leading-relaxed text-ink-500 sm:text-sm">{t.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- statement

function Statement() {
  const ref = useRef<HTMLElement>(null)
  useRise(ref)
  const text = 'Run a calmer restaurant with one system that keeps your bills, kitchen, tables and outlets in sync.'
  const green = new Set(['calmer', 'bills,', 'kitchen,', 'tables', 'outlets'])
  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      const words = gsap.utils.toArray<HTMLElement>('[data-sw]')
      if (reduced()) return gsap.set(words, { opacity: 1 })
      gsap.fromTo(words, { opacity: 0.14 }, { opacity: 1, stagger: 0.1, ease: 'none', scrollTrigger: { trigger: '[data-sw-wrap]', start: 'top 80%', end: 'bottom 45%', scrub: true } })
    }, ref)
    return () => ctx.revert()
  }, [])
  return (
    <section ref={ref} className="relative overflow-hidden bg-white pt-6 pb-24 sm:pb-32">
      <div className="mx-auto max-w-5xl px-4 text-center sm:px-6">
        <p data-sw-wrap className="text-[clamp(28px,4.4vw,54px)] leading-[1.15] font-extrabold tracking-tight text-ink-900">
          {text.split(' ').map((w, i) => (
            <span key={i} data-sw className={cn('inline-block', green.has(w) && 'text-brand-600')}>{w}{' '}</span>
          ))}
        </p>
        <div data-rise className="mt-10 text-xs font-bold tracking-[0.2em] text-ink-400 uppercase">Made for</div>
        <div data-rise className="mt-4 flex flex-wrap justify-center gap-2">
          {['# Cafés', '# Quick service', '# Fine dining', '# Cloud kitchens', '# Bars & pubs', '# Bakeries & sweets', '# Food courts', '# Restaurant chains'].map((t) => (
            <span key={t} className="rounded-full bg-[#f3f8f4] px-4 py-2 text-sm font-semibold text-ink-600 ring-1 ring-ink-100">{t}</span>
          ))}
        </div>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- how it works: horizontal story

const steps = [
  { title: 'Take the order', body: 'Tap dishes or type short codes. The cart shows what is already with the kitchen, with GST worked out as you go.', bullets: ['Keyboard billing', 'Hold & split', 'Discount approvals'], Demo: OrderDemo },
  { title: 'The kitchen gets it', body: 'The KOT prints and lands on the right station. Cooks move it from new to cooking to ready.', bullets: ['Station routing', 'Late-ticket timers', 'Printer failover'], Demo: KitchenDemo },
  { title: 'Guests order from the table', body: 'They scan the table QR, pick dishes and send the order. It goes straight to the kitchen.', bullets: ['No app needed', 'Waiter calls', 'Works on restaurant Wi-Fi'], Demo: QrDemo },
  { title: 'Get paid, any way', body: 'UPI, cash, card, or online through your own Cashfree or Razorpay. Every counter closes the bill by itself.', bullets: ['Your own gateway', 'Guests pay on their phone', 'Receipts and GST'], Demo: PayDemo },
  { title: 'See every outlet', body: 'Switch outlets in one click and watch today’s sales, open tables and bills live.', bullets: ['One-click switcher', 'Copy menus to new outlets', 'Live sync'], Demo: OutletsDemo }
]

function How() {
  const ref = useRef<HTMLElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(0)
  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      const mm = gsap.matchMedia()
      mm.add('(min-width: 768px)', () => {
        const t = track.current!
        const dist = () => Math.max(0, t.scrollWidth - innerWidth)
        const tween = gsap.to(t, {
          x: () => -dist(),
          ease: 'none',
          scrollTrigger: {
            trigger: ref.current,
            pin: true,
            scrub: 0.8,
            start: 'top top',
            end: () => `+=${dist()}`,
            invalidateOnRefresh: true,
            onUpdate: (s) => gsap.set('[data-how-bar]', { scaleX: s.progress })
          }
        })
        gsap.utils.toArray<HTMLElement>('[data-panel]').forEach((p, i) => {
          ScrollTrigger.create({ trigger: p, containerAnimation: tween, start: 'left 60%', end: 'right 40%', onToggle: (s) => s.isActive && setActive(i) })
          gsap.fromTo(p.querySelector('[data-panel-copy]'), { x: 80, opacity: 0.2 }, { x: 0, opacity: 1, ease: 'power2.out', scrollTrigger: { trigger: p, containerAnimation: tween, start: 'left 95%', end: 'left 45%', scrub: true } })
        })
      })
      mm.add('(max-width: 767px)', () => {
        const panels = gsap.utils.toArray<HTMLElement>('[data-panel]')
        const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && setActive(panels.indexOf(e.target as HTMLElement))), { root: track.current, threshold: 0.6 })
        panels.forEach((p) => io.observe(p))
        return () => io.disconnect()
      })
    }, ref)
    return () => ctx.revert()
  }, [])
  return (
    <section id="how" ref={ref} className="relative overflow-hidden bg-[#f1f8f3]">
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        <div className="absolute -top-32 -left-32 size-[520px] rounded-full bg-[radial-gradient(closest-side,rgb(49_209_127/0.16),transparent)]" />
        <div className="absolute -right-24 bottom-0 size-[420px] rounded-full bg-[radial-gradient(closest-side,rgb(255_176_46/0.12),transparent)]" />
      </div>
      <div className="relative flex min-h-[100svh] flex-col justify-center py-16 md:py-10">
        <div className="mx-auto mb-8 flex w-full max-w-6xl flex-wrap items-end justify-between gap-4 px-4 sm:px-6">
          <div>
            <Eyebrow>How it works</Eyebrow>
            <h2 className="serif mt-3 text-[clamp(34px,5vw,60px)] leading-[1] text-ink-900">From order to <em className="text-brand-600">paid</em>, in one flow</h2>
          </div>
          <div className="flex w-full items-center gap-3 md:w-64">
            <span className="serif text-3xl text-ink-900 tabular">{String(active + 1).padStart(2, '0')}</span>
            <span className="text-sm font-semibold text-ink-400">/ 05</span>
            <div className="ml-2 h-1 flex-1 overflow-hidden rounded-full bg-ink-200/70">
              <div data-how-bar className="h-full origin-left scale-x-0 rounded-full bg-gradient-to-r from-brand-400 to-brand-600 max-md:hidden" />
              <div className="h-full rounded-full bg-gradient-to-r from-brand-400 to-brand-600 transition-[width] duration-500 md:hidden" style={{ width: `${((active + 1) / steps.length) * 100}%` }} />
            </div>
          </div>
        </div>
        <div ref={track} className="flex gap-5 px-4 will-change-transform max-md:snap-x max-md:snap-mandatory max-md:overflow-x-auto max-md:pb-4 sm:px-6 md:gap-8 md:pr-[12vw] md:pl-[max(1.5rem,calc((100vw-72rem)/2+1.5rem))] [&::-webkit-scrollbar]:hidden" style={{ scrollbarWidth: 'none' }}>
          {steps.map((s, i) => (
            <article key={s.title} data-panel className={cn('relative grid w-[86vw] shrink-0 snap-center items-center gap-8 overflow-hidden rounded-[32px] bg-white p-5 ring-1 ring-ink-100 transition-shadow duration-500 sm:p-8 md:min-h-[min(64vh,540px)] md:w-[min(82vw,1000px)] md:grid-cols-[0.85fr_1.15fr] md:p-10', active === i ? 'shadow-[0_40px_80px_-40px_rgb(11_77_49/0.35)]' : '')}>
              <div data-panel-copy>
                <div className="serif text-[64px] leading-none text-brand-500/90 md:text-[88px]">{String(i + 1).padStart(2, '0')}</div>
                <h3 className="mt-3 text-2xl font-extrabold tracking-tight text-ink-900 md:text-[30px]">{s.title}</h3>
                <p className="mt-3 text-[15px] leading-relaxed text-ink-500 md:text-base">{s.body}</p>
                <div className="mt-5 flex flex-wrap gap-2">
                  {s.bullets.map((b) => <span key={b} className="flex items-center gap-1.5 rounded-full bg-[#f1f8f3] px-3 py-1.5 text-xs font-bold text-brand-800"><Check size={13} className="text-brand-500" />{b}</span>)}
                </div>
              </div>
              <div className="relative pt-12 pb-8 md:py-6">
                <div className="absolute inset-x-6 top-1/2 h-2/3 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(49_209_127/0.18),transparent)]" aria-hidden />
                <s.Demo active={active === i} />
              </div>
            </article>
          ))}
        </div>
        <div className="mt-3 flex justify-center gap-1.5 md:hidden">
          {steps.map((_, i) => <span key={i} className={cn('h-1.5 rounded-full transition-all', active === i ? 'w-6 bg-brand-500' : 'w-1.5 bg-ink-300')} />)}
        </div>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- one system, exploded in 3D

const layers = [
  { icon: BarChart3, title: 'Reports & insights', body: 'Sales by hour, item, staff and outlet. Z-report in one tap.', tint: 'from-[#fff8eb] to-white', ring: 'ring-saffron-100', dot: 'bg-saffron-400' },
  { icon: QrCode, title: 'Tables & QR ordering', body: 'Floors, table shapes and guest ordering from the table.', tint: 'from-[#f1f8f3] to-white', ring: 'ring-brand-100', dot: 'bg-brand-400' },
  { icon: ChefHat, title: 'Kitchen display', body: 'Station-wise tickets with timers, printers as backup.', tint: 'from-[#fff8eb] to-white', ring: 'ring-saffron-100', dot: 'bg-saffron-400' },
  { icon: Receipt, title: 'Billing counter', body: 'GST bills, split, hold, discounts and every payment type.', tint: 'from-[#ecfdf3] to-white', ring: 'ring-brand-200', dot: 'bg-brand-500' },
  { icon: Cloud, title: 'Offline-first sync', body: 'An encrypted database on the counter, synced to every device.', tint: 'from-brand-600 to-brand-800', ring: 'ring-brand-700', dot: 'bg-brand-200', dark: true }
]

function Plate({ l, i }: { l: (typeof layers)[number]; i: number }) {
  return (
    <div data-plate className={cn('backface-hidden absolute inset-0 rounded-[30px] bg-gradient-to-br p-5 shadow-[0_30px_60px_-30px_rgb(11_77_49/0.45)] ring-1', l.tint, l.ring)} style={{ transform: `translateZ(${(layers.length - 1 - i) * 14}px)` }}>
      <div className="flex items-center gap-2.5">
        <span className={cn('grid size-10 place-items-center rounded-xl', l.dark ? 'bg-white/15 text-white' : 'bg-white text-brand-600 shadow-(--shadow-card)')}><l.icon size={19} /></span>
        <span className={cn('text-sm font-extrabold', l.dark ? 'text-white' : 'text-ink-900')}>{l.title}</span>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2">
        {Array.from({ length: 6 }).map((_, k) => (
          <span key={k} className={cn('h-8 rounded-lg', l.dark ? 'bg-white/10' : k === i % 6 ? 'bg-brand-200/70' : 'bg-ink-100/80')} />
        ))}
      </div>
      <div className={cn('mt-3 h-2 w-2/3 rounded-full', l.dark ? 'bg-white/20' : 'bg-ink-100')} />
    </div>
  )
}

function Stack() {
  const ref = useRef<HTMLElement>(null)
  const [lit, setLit] = useState(-1)
  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      const plates = gsap.utils.toArray<HTMLElement>('[data-plate]')
      const mm = gsap.matchMedia()
      const explode = (gap: number) => (tl: gsap.core.Timeline) => {
        plates.forEach((p, i) => tl.to(p, { z: (layers.length - 1 - i) * gap, ease: 'none' }, 0))
        tl.to('[data-stack]', { rotationZ: -30, ease: 'none' }, 0)
      }
      mm.add('(min-width: 1024px)', () => {
        const tl = gsap.timeline({ scrollTrigger: { trigger: ref.current, start: 'top top', end: '+=140%', pin: true, scrub: 0.8, onUpdate: (s) => setLit(Math.min(layers.length - 1, Math.floor(s.progress * layers.length * 1.02))) } })
        explode(96)(tl)
      })
      mm.add('(max-width: 1023px)', () => {
        const tl = gsap.timeline({ scrollTrigger: { trigger: ref.current, start: 'top 75%', end: 'center 45%', scrub: 0.6, onLeave: () => setLit(-1) } })
        explode(56)(tl)
      })
    }, ref)
    return () => ctx.revert()
  }, [])
  return (
    <section id="product" ref={ref} className="relative overflow-hidden bg-white">
      <div className="mx-auto grid min-h-[100svh] max-w-6xl items-center gap-10 px-4 py-20 sm:px-6 lg:grid-cols-[1fr_1.1fr] lg:py-0">
        <div>
          <Eyebrow>One system</Eyebrow>
          <h2 className="serif mt-4 text-[clamp(36px,5vw,62px)] leading-[1] text-ink-900">Every corner of your restaurant, <em className="text-brand-600">connected</em></h2>
          <p className="mt-4 max-w-md text-lg text-ink-500">Each part talks to the others. A QR order reaches the kitchen, the bill, the report and every outlet, without anyone typing it twice.</p>
          <ol className="mt-8 space-y-2">
            {layers.map((l, i) => (
              <li key={l.title} className={cn('flex items-start gap-3 rounded-2xl p-3 transition-all duration-500', lit === i ? 'bg-[#f1f8f3] ring-1 ring-brand-100' : 'opacity-70')}>
                <span className={cn('mt-1 size-2.5 shrink-0 rounded-full transition', lit === i ? l.dot : 'bg-ink-200')} />
                <span><span className="block text-[15px] font-extrabold text-ink-900">{l.title}</span><span className="block text-sm text-ink-500">{l.body}</span></span>
              </li>
            ))}
          </ol>
        </div>
        <div className="relative grid h-[460px] place-items-center [perspective:2200px] sm:h-[560px]">
          <div className="absolute size-[80%] rounded-full bg-[radial-gradient(closest-side,rgb(49_209_127/0.16),transparent)]" aria-hidden />
          <div data-stack className="preserve-3d relative aspect-[1.3] w-[min(400px,72vw)]" style={{ transform: 'rotateX(58deg) rotateZ(-38deg)' }}>
            {layers.map((l, i) => <Plate key={l.title} l={l} i={i} />)}
          </div>
        </div>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- every screen in a 3D ring

const shots = [
  { img: 'pos', label: 'Billing', icon: Receipt },
  { img: 'kitchen', label: 'Kitchen display', icon: ChefHat },
  { img: 'tables', label: 'Tables', icon: LayoutGrid },
  { img: 'dashboard', label: 'Dashboard', icon: BarChart3 },
  { img: 'reports', label: 'Reports', icon: Sparkles },
  { img: 'qr', label: 'Guest QR menu', icon: QrCode }
]

function Ring() {
  const ref = useRef<HTMLElement>(null)
  const ringRef = useRef<HTMLDivElement>(null)
  const [front, setFront] = useState(0)
  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      const cards = gsap.utils.toArray<HTMLElement>('[data-card]')
      const n = cards.length
      const step = 360 / n
      const layout = () => {
        const w = cards[0]?.offsetWidth ?? 400
        const r = Math.round((w / 2 / Math.tan(Math.PI / n)) * 1.12)
        // rotate first, then push out along the rotated axis (GSAP's own order would translate first)
        cards.forEach((c, i) => (c.style.transform = `rotateY(${i * step}deg) translateZ(${r}px)`))
        gsap.set(ringRef.current, { z: -r })
      }
      layout()
      const shade = (rot: number) => {
        cards.forEach((c, i) => {
          const a = ((i * step + rot) * Math.PI) / 180
          const f = Math.cos(a)
          c.style.opacity = String(f > 0 ? 0.35 + 0.65 * f : 0)
          c.style.filter = `brightness(${0.75 + 0.25 * Math.max(0, f)})`
        })
        setFront(((Math.round(-rot / step) % n) + n) % n)
      }
      shade(0)
      const st = { trigger: ref.current, start: 'top top', end: '+=180%', pin: true, scrub: 1, invalidateOnRefresh: true, onRefresh: layout }
      const o = { r: 0 }
      gsap.to(o, { r: -step * (n - 1), ease: 'none', scrollTrigger: st, onUpdate: () => (gsap.set(ringRef.current, { rotationY: o.r }), shade(o.r)) })
    }, ref)
    return () => ctx.revert()
  }, [])
  const S = shots[front]
  return (
    <section id="screens" ref={ref} className="relative overflow-hidden bg-brand-900 text-white">
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        <div className="absolute -top-40 left-1/4 size-[520px] rounded-full bg-brand-500/25 blur-3xl" />
        <div className="absolute right-0 -bottom-20 size-[420px] rounded-full bg-saffron-400/15 blur-3xl" />
        <div className="absolute inset-0 bg-[radial-gradient(rgb(255_255_255/0.07)_1px,transparent_1px)] bg-[size:24px_24px] [mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)]" />
      </div>
      <div className="relative flex min-h-[100svh] flex-col items-center justify-center py-16">
        <div className="px-4 text-center">
          <Eyebrow light>Designed for clarity</Eyebrow>
          <h2 className="serif mt-4 text-[clamp(34px,5vw,62px)] leading-[1]">Every screen, built for the <em className="text-brand-300">rush hour</em></h2>
          <p className="mx-auto mt-3 max-w-lg text-brand-100/75">Real screens from BiteChez. Scroll to turn the counter around.</p>
        </div>
        <div className="relative mt-6 h-[clamp(240px,40vw,420px)] w-full [perspective:1800px]">
          <div className="preserve-3d absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">
            <div ref={ringRef} className="preserve-3d relative">
              {shots.map((s) => (
                <div key={s.img} data-card className="absolute top-0 left-0 w-[min(64vw,460px)] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl bg-white p-1.5 shadow-[0_40px_80px_-30px_rgb(0_0_0/0.6)] ring-1 ring-white/20">
                  {s.img === 'qr' ? (
                    <div className="grid aspect-[16/10] place-items-center rounded-xl bg-gradient-to-br from-[#f1f8f3] to-[#fff8eb]"><Phone className="h-[85%] w-[30%] min-w-24"><HeroPhone /></Phone></div>
                  ) : (
                    <img src={`./landing/${s.img}.webp`} alt={`BiteChez ${s.label} screen`} loading="lazy" decoding="async" className="aspect-[16/10] w-full rounded-xl object-cover object-top" />
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="mt-4 flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm font-bold ring-1 ring-white/15 backdrop-blur">
          <S.icon size={16} className="text-brand-300" /> {S.label}
        </div>
        <div className="mt-3 flex gap-1.5">{shots.map((_, i) => <span key={i} className={cn('h-1.5 rounded-full transition-all duration-500', front === i ? 'w-6 bg-brand-300' : 'w-1.5 bg-white/30')} />)}</div>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- numbers

function Numbers() {
  const ref = useRef<HTMLElement>(null)
  useRise(ref)
  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      gsap.utils.toArray<HTMLElement>('[data-count]').forEach((el) => {
        const to = Number(el.dataset.count), pre = el.dataset.pre ?? '', suf = el.dataset.suf ?? ''
        const o = { v: 0 }
        const set = () => (el.textContent = `${pre}${Math.round(o.v)}${suf}`)
        set()
        gsap.to(o, { v: to, duration: 1.6, ease: 'power3.out', onUpdate: set, scrollTrigger: { trigger: el, start: 'top 85%', once: true } })
      })
      gsap.utils.toArray<SVGPathElement>('[data-draw]').forEach((p) => {
        const len = p.getTotalLength()
        gsap.fromTo(p, { strokeDasharray: len, strokeDashoffset: len }, { strokeDashoffset: 0, duration: 1.2, ease: 'power2.out', scrollTrigger: { trigger: p, start: 'top 85%', once: true } })
      })
    }, ref)
    return () => ctx.revert()
  }, [])
  const stats = [
    { n: 100, pre: '<', suf: 'ms', label: 'to open any screen', c: 'bg-[#ffe9d1]' },
    { n: 0, pre: '', suf: '', label: 'internet needed to bill', c: 'bg-[#dff3e7]' },
    { n: 20, pre: '', suf: '+', label: 'tools in one app', c: 'bg-[#e8f0fb]' },
    { n: 3, pre: '', suf: 's', label: 'from order to KOT print', c: 'bg-[#f1f8f3]' }
  ]
  return (
    <section ref={ref} className="relative overflow-hidden bg-white py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="text-center">
          <div data-rise><Eyebrow>Built for everyday service</Eyebrow></div>
          <h2 data-rise className="serif mt-4 text-[clamp(34px,5vw,58px)] leading-[1] text-ink-900">Fast where it <em className="text-brand-600">matters</em></h2>
        </div>
        <div className="relative mt-14 grid grid-cols-2 place-items-center gap-6 lg:grid-cols-4">
          {stats.map((s, i) => (
            <div key={s.label} data-rise className={cn('grid aspect-square w-full max-w-[220px] place-items-center rounded-full text-center', s.c)} style={{ transitionDelay: `${i * 60}ms` }}>
              <div>
                <div data-count={s.n} data-pre={s.pre} data-suf={s.suf} className="text-[clamp(34px,4.6vw,54px)] font-extrabold tracking-tight text-ink-900 tabular">0</div>
                <div className="mx-auto max-w-[9rem] text-[13px] font-semibold text-ink-500 sm:text-sm">{s.label}</div>
              </div>
            </div>
          ))}
          <div className="pointer-events-none absolute -top-14 right-2 hidden rotate-[-8deg] lg:block" aria-hidden>
            <span className="hand text-2xl text-brand-700">Calmer rush hours</span>
            <svg viewBox="0 0 120 60" className="ml-10 h-12 w-24"><path data-draw d="M10 6 C 40 10, 70 30, 96 50 M96 50 l-12 -2 M96 50 l-2 -12" fill="none" stroke="#0fb866" strokeWidth="2.4" strokeLinecap="round" /></svg>
          </div>
        </div>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- pricing

function Pricing() {
  const ref = useRef<HTMLElement>(null)
  useRise(ref)
  const [yearly, setYearly] = useState(false)
  const live = usePlans()
  const failed = usePlansFailed()
  const trialDays = useTrialDays()
  const plans = live ? live.map((p) => ({ id: p.id, name: p.name, price: p.price_monthly, yearly: p.price_yearly, tag: p.tag ?? undefined, blurb: p.blurb, features: p.features })) : failed ? fallbackPlans.map((p) => ({ ...p, id: p.id.toLowerCase(), name: p.id })) : []
  const yearlySave = (() => {
    const p = plans.find((x) => x.price > 0 && x.yearly > 0)
    return p ? Math.round(12 - p.yearly / p.price) : 0
  })()
  useEffect(() => {
    if (plans.length) ScrollTrigger.refresh()
  }, [plans.length])
  return (
    <section id="pricing" ref={ref} className="relative bg-[linear-gradient(180deg,#ffffff,#f1f8f3)] py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <div data-rise><Eyebrow>Pricing</Eyebrow></div>
          <h2 data-rise className="serif mt-4 text-[clamp(34px,5vw,58px)] leading-[1] text-ink-900">One app, every plan. <em className="text-brand-600">Choose yours.</em></h2>
          <p data-rise className="mt-4 text-lg text-ink-500">Every paid plan starts with a {trialDays}-day free trial. Prices are per outlet and exclude GST.</p>
        </div>
        <div data-rise className="mt-8 flex justify-center">
          <div className="relative flex rounded-2xl bg-white p-1 ring-1 ring-ink-200">
            {(['Monthly', 'Yearly'] as const).map((l, i) => (
              <button key={l} onClick={() => setYearly(i === 1)} className={cn('relative z-10 h-10 rounded-xl px-5 text-sm font-bold transition-colors', yearly === (i === 1) ? 'text-white' : 'text-ink-600')}>
                {yearly === (i === 1) && <motion.span layoutId="bill-cycle" className="absolute inset-0 -z-10 rounded-xl bg-ink-900" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />}
                {l} {i === 1 && yearlySave > 0 && <span className={cn('ml-1 rounded-md px-1.5 py-0.5 text-[10px]', yearly ? 'bg-white/20' : 'bg-saffron-100 text-saffron-600')}>{yearlySave} month{yearlySave === 1 ? '' : 's'} free</span>}
              </button>
            ))}
          </div>
        </div>
        {!plans.length && <div className="mt-10 grid gap-5 lg:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="h-[460px] animate-pulse rounded-[28px] bg-white ring-1 ring-ink-100" />)}</div>}
        <div className={cn('mt-10 grid items-stretch gap-5', plans.length === 4 ? 'md:grid-cols-2 lg:grid-cols-4' : plans.length === 2 ? 'mx-auto max-w-4xl md:grid-cols-2' : 'md:grid-cols-3')}>
          {plans.map((p) => {
            const hot = !!p.tag
            const price = yearly ? Math.round(p.yearly / 12) : p.price
            return (
              <div key={p.id} data-rise className={cn('relative flex h-full flex-col rounded-[28px] p-7 transition duration-500 hover:-translate-y-1.5', hot ? 'bg-brand-900 text-white shadow-[0_40px_70px_-30px_rgb(11_77_49/0.6)]' : 'bg-white ring-1 ring-ink-100 hover:shadow-[0_30px_60px_-30px_rgb(11_77_49/0.3)]')}>
                {p.tag && <span className="absolute -top-3 left-7 rounded-full bg-saffron-400 px-3 py-1 text-xs font-extrabold text-ink-900">{p.tag}</span>}
                <div className="flex items-center gap-2 text-lg font-extrabold">{p.name}</div>
                <div className={cn('text-sm', hot ? 'text-brand-100/80' : 'text-ink-500')}>{p.blurb}</div>
                <div className="mt-5 flex items-end gap-1">
                  <span className="flex items-center text-5xl font-extrabold tracking-tight"><IndianRupee size={32} strokeWidth={2.6} />{price.toLocaleString('en-IN')}</span>
                  <span className={cn('mb-1.5 text-sm font-semibold', hot ? 'text-brand-100/70' : 'text-ink-400')}>{p.price ? '/month' : 'forever'}</span>
                </div>
                {yearly && p.yearly > 0 && <div className={cn('text-xs font-semibold', hot ? 'text-brand-200' : 'text-brand-600')}>Billed ₹{p.yearly.toLocaleString('en-IN')} a year</div>}
                <button onClick={() => goTo(`/register?plan=${p.id}`)} className={cn('mt-6 h-12 rounded-2xl text-sm font-bold transition', hot ? 'bg-brand-400 text-brand-900 hover:bg-brand-300' : 'bg-ink-900 text-white hover:bg-brand-700')}>
                  {p.price ? 'Start free trial' : 'Start for free'}
                </button>
                <div className={cn('mt-6 text-xs font-bold tracking-wider uppercase', hot ? 'text-brand-200/80' : 'text-ink-400')}>Features included</div>
                <ul className="mt-3 flex-1 space-y-2.5 text-[14.5px]">
                  {p.features.map((f) => (
                    <li key={f} className="flex gap-2.5"><Check size={17} className={cn('mt-0.5 shrink-0', hot ? 'text-brand-300' : 'text-brand-500')} />{f}</li>
                  ))}
                </ul>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- faq

const faqs = [
  ['Does BiteChez work without internet?', 'Yes. Billing, KOTs, tables and printing all run on the counter. Online orders, WhatsApp bills, online payments and cloud sync catch up as soon as the connection is back.'],
  ['Can I run more than one outlet?', 'Yes. Add outlets from More tools → Outlets, start each one as a copy of an existing outlet’s menu, tables and team, and switch between them in one click from the top bar.'],
  ['Can guests pay online?', 'Connect your own Cashfree or Razorpay account. Counters show a Pay online button, and guests can pay their table bill from the QR page once the food is served. The money goes straight to your account.'],
  ['What hardware do I need?', 'Any Windows 10 or 11 PC or laptop, or a browser, and a USB or network thermal printer (58 or 80 mm). Captains can use any phone.'],
  ['Are the bills GST compliant?', 'Bills show each outlet’s GSTIN and address, the CGST/SGST split and a continuous bill series. The GST summary helps you file returns.'],
  ['Is my data safe?', 'Data on the counter is stored in an encrypted database. Every void, discount and refund is in a tamper-evident audit log, and backups are made daily.']
]

function Faq() {
  const ref = useRef<HTMLElement>(null)
  useRise(ref)
  const [open, setOpen] = useState(0)
  return (
    <section id="faq" ref={ref} className="relative bg-white py-20 sm:py-28">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-[0.9fr_1.1fr] lg:gap-14">
        <div>
          <div data-rise><Eyebrow>FAQ</Eyebrow></div>
          <h2 data-rise className="serif mt-4 text-[clamp(34px,4.6vw,54px)] leading-[1] text-ink-900">Common questions, <em className="text-brand-600">quick answers</em></h2>
          <p data-rise className="mt-4 text-lg text-ink-500">Everything owners ask before they switch. Still unsure? Open the live demo and look around.</p>
          <div data-rise className="relative mt-8 overflow-hidden rounded-[28px] bg-gradient-to-br from-[#e6f7ed] via-[#f4fbf7] to-[#fff4e3] p-6 ring-1 ring-brand-100">
            <div className="absolute -top-10 -right-10 size-40 rounded-full bg-white/60 blur-2xl" aria-hidden />
            <div className="relative text-lg font-extrabold text-ink-900">Want to see it first?</div>
            <p className="relative mt-1 text-sm text-ink-500">The live demo has a full restaurant loaded. No sign-up needed.</p>
            <button onClick={demo} className="relative mt-4 inline-flex h-11 items-center gap-2 rounded-xl bg-ink-900 px-4 text-sm font-bold text-white transition hover:bg-brand-700">Try the live demo <ArrowRight size={15} /></button>
          </div>
        </div>
        <div data-rise className="divide-y divide-ink-100 rounded-[28px] bg-white ring-1 ring-ink-100">
          {faqs.map(([q, a], i) => (
            <div key={q}>
              <button onClick={() => setOpen(open === i ? -1 : i)} className="flex w-full items-center gap-4 px-5 py-5 text-left sm:px-6">
                <span className="flex-1 text-[15px] font-bold text-ink-900 sm:text-base">{q}</span>
                <motion.span animate={{ rotate: open === i ? 45 : 0 }} className={cn('grid size-8 shrink-0 place-items-center rounded-full transition-colors', open === i ? 'bg-brand-500 text-white' : 'bg-ink-50 text-ink-500')}><Plus size={17} /></motion.span>
              </button>
              <AnimatePresence initial={false}>
                {open === i && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }} onAnimationComplete={() => ScrollTrigger.refresh()} className="overflow-hidden">
                    <p className="px-5 pb-5 text-[15px] leading-relaxed text-ink-500 sm:px-6">{a}</p>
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
  const ref = useRef<HTMLElement>(null)
  useRise(ref)
  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      if (reduced()) return
      gsap.fromTo('[data-cta-phone]', { y: 120, rotate: 8 }, { y: 0, rotate: -4, ease: 'none', scrollTrigger: { trigger: ref.current, start: 'top bottom', end: 'bottom bottom', scrub: true } })
    }, ref)
    return () => ctx.revert()
  }, [])
  return (
    <section ref={ref} className="relative overflow-hidden bg-brand-900 text-white">
      <svg className="absolute inset-x-0 top-0 h-16 w-full text-white" viewBox="0 0 1440 80" preserveAspectRatio="none" aria-hidden><path d="M0 0 H1440 V30 C 1200 80 960 10 720 40 C 480 70 240 20 0 50 Z" fill="currentColor" /></svg>
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        <div className="absolute -bottom-40 -left-20 size-[520px] rounded-full bg-brand-500/25 blur-3xl" />
        <div className="absolute top-20 right-10 size-72 rounded-full bg-saffron-400/15 blur-3xl" />
        <svg className="absolute inset-x-0 bottom-0 h-1/2 w-full" viewBox="0 0 1440 300" preserveAspectRatio="none"><path d="M0 200 C 240 120 480 140 720 190 C 960 240 1200 150 1440 170 V300 H0 Z" fill="rgb(255 255 255 / 0.04)" /><path d="M0 250 C 300 200 600 230 900 250 C 1150 268 1300 230 1440 240 V300 H0 Z" fill="rgb(255 255 255 / 0.05)" /></svg>
      </div>
      <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 pt-28 pb-16 sm:px-6 lg:grid-cols-[1.2fr_0.8fr] lg:pb-0">
        <div className="lg:pb-24">
          <div data-rise className="flex gap-1 text-saffron-400">{Array.from({ length: 5 }).map((_, i) => <Star key={i} size={18} className="fill-current" />)}</div>
          <h2 data-rise className="serif mt-4 text-[clamp(40px,6vw,76px)] leading-[0.98]">Your restaurant, <em className="text-brand-300">anywhere</em></h2>
          <p data-rise className="mt-4 max-w-lg text-lg text-brand-100/80">Start free today. Your menu, tables and first bill can be ready before dinner service.</p>
          <div data-rise className="mt-8 flex flex-wrap gap-3">
            <button onClick={() => goTo('/register')} className="group inline-flex h-13 items-center gap-2 rounded-2xl bg-white px-6 font-bold text-brand-900 transition hover:-translate-y-0.5">Create free account <ArrowRight size={18} className="transition group-hover:translate-x-1" /></button>
            <button onClick={demo} className="inline-flex h-13 items-center gap-2 rounded-2xl bg-white/10 px-6 font-bold ring-1 ring-white/25 transition hover:bg-white/15">Try the live demo</button>
            <a href={RELEASES_URL} target="_blank" rel="noreferrer" className="inline-flex h-13 items-center gap-2 rounded-2xl bg-white/10 px-6 font-bold ring-1 ring-white/25 transition hover:bg-white/15"><Monitor size={18} /> Windows app</a>
          </div>
        </div>
        <div className="relative mx-auto h-[380px] w-full max-w-sm lg:h-[460px]">
          <div data-cta-phone className="absolute bottom-0 left-1/2 -translate-x-1/2">
            <Phone className="h-[420px] w-[210px] lg:h-[460px] lg:w-[230px]"><HeroPhone /></Phone>
          </div>
          <div className="hand pointer-events-none absolute top-6 -right-2 rotate-[-8deg] text-right text-2xl leading-tight text-brand-200 sm:right-0" aria-hidden>Same menu.<br />Every outlet.<br />Better nights.</div>
        </div>
      </div>
    </section>
  )
}

const sitePages: [string, string][] = [
  ['Help centre', '/help/'], ['Contact', '/contact/'], ['About', '/about/'], ['Privacy policy', '/privacy/'], ['Terms of service', '/terms/'],
  ['Refund policy', '/refund-policy/'], ['Cancellation policy', '/cancellation-policy/'], ['Delivery policy', '/shipping-policy/'], ['Security', '/security/'], ['Delete account', '/delete-account/']
]

function Footer() {
  const cols: [string, [string, () => void][]][] = [
    ['Product', [['Features', () => scrollTo('features')], ['How it works', () => scrollTo('how')], ['Pricing', () => scrollTo('pricing')], ['Live demo', demo]]],
    ['Account', [['Create account', () => goTo('/register')], ['Log in', () => goTo('/login')], ['Forgot password', () => goTo('/login?forgot')]]],
    ['Get the app', [['Windows app', () => window.open(RELEASES_URL, '_blank')], ['FAQ', () => scrollTo('faq')]]]
  ]
  return (
    <footer className="bg-brand-900 text-white">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid gap-10 border-t border-white/10 py-14 md:grid-cols-[1.5fr_1fr_1fr_1fr]">
          <div>
            <BrandMark light />
            <p className="mt-4 max-w-xs text-sm text-brand-100/70">The restaurant POS for billing, kitchen, tables, QR ordering and online payments. Made in India.</p>
            <div className="mt-5 flex flex-wrap gap-2 text-[11px] font-bold text-brand-100/80">
              {[<Printer key="p" size={12} />, <Clock key="c" size={12} />, <ShieldCheck key="s" size={12} />].map((ic, i) => <span key={i} className="flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1">{ic}{['Thermal printing', '24×7 offline', 'Audit log'][i]}</span>)}
            </div>
          </div>
          {cols.map(([h, links]) => (
            <div key={h}>
              <div className="text-sm font-extrabold">{h}</div>
              <ul className="mt-3 space-y-2">
                {links.map(([l, fn]) => <li key={l}><button onClick={fn} className="text-sm text-brand-100/70 transition hover:text-white">{l}</button></li>)}
              </ul>
            </div>
          ))}
        </div>
        <nav aria-label="Help and policies" className="flex flex-wrap gap-x-5 gap-y-2 border-t border-white/10 py-5 text-sm">
          {sitePages.map(([l, h]) => <a key={h} href={h} className="text-brand-100/70 transition hover:text-white">{l}</a>)}
        </nav>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 py-5 text-xs text-brand-100/60">
          <span>© {new Date().getFullYear()} BiteChez. All rights reserved.</span>
          <span>Simple tools for busy restaurants.</span>
        </div>
      </div>
    </footer>
  )
}

// ---------------------------------------------------------------- page

type Boot = { done: () => Promise<void>; remove: () => void } | null

export default function Landing() {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    document.title = 'BiteChez · Restaurant POS for billing, KOT, tables, QR ordering and online payments'
  }, [])

  // Smooth scrolling tied to GSAP's clock, so pinned scenes and the scroll stay in step.
  useLayoutEffect(() => {
    if (reduced()) return
    const l = new Lenis({ lerp: 0.09, wheelMultiplier: 1, smoothWheel: true })
    lenis = l
    l.on('scroll', ScrollTrigger.update)
    const raf = (t: number) => l.raf(t * 1000)
    gsap.ticker.add(raf)
    gsap.ticker.lagSmoothing(0)
    return () => {
      gsap.ticker.remove(raf)
      l.destroy()
      lenis = null
    }
  }, [])

  // Preloader out, hero in.
  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      const words = gsap.utils.toArray<HTMLElement>('[data-hero-copy] h1 .w > span')
      const swash = document.querySelector<SVGPathElement>('[data-intro="swash"]')
      const len = swash?.getTotalLength() ?? 300
      const intro = gsap.timeline({ paused: true, defaults: { ease: 'expo.out' } })
      gsap.set(words, { yPercent: 115 })
      gsap.set('[data-intro="nav"]', { yPercent: -120, opacity: 0 })
      gsap.set('[data-intro="pill"]', { y: 16, opacity: 0, scale: 0.94 })
      gsap.set('[data-intro="fade"]', { y: 24, opacity: 0 })
      if (swash) gsap.set(swash, { strokeDasharray: len, strokeDashoffset: len })
      gsap.set('[data-intro="stage"]', { y: 160, opacity: 0, rotationX: 32 })
      gsap.set('[data-intro="phone"], [data-intro="printer"]', { opacity: 0, y: 60 })
      gsap.set('[data-intro="chip"]', { opacity: 0, scale: 0.6 })
      gsap.set('[data-coin]', { opacity: 0, y: 30 })
      gsap.set('[data-hill]', { yPercent: 20, opacity: 0 })
      intro
        .to('[data-intro="nav"]', { yPercent: 0, opacity: 1, duration: 1 }, 0.1)
        .to('[data-intro="pill"]', { y: 0, opacity: 1, scale: 1, duration: 0.9 }, 0.15)
        .to(words, { yPercent: 0, duration: 1.2, stagger: 0.07 }, 0.2)
        .to(swash, { strokeDashoffset: 0, duration: 1, ease: 'power2.inOut' }, 0.75)
        .to('[data-intro="fade"]', { y: 0, opacity: 1, duration: 1, stagger: 0.08 }, 0.55)
        .to('[data-hill]', { yPercent: 0, opacity: 1, duration: 1.4, stagger: 0.12 }, 0.4)
        .to('[data-intro="stage"]', { y: 0, opacity: 1, rotationX: 10, duration: 1.6 }, 0.6)
        .to('[data-intro="phone"], [data-intro="printer"]', { opacity: 1, y: 0, duration: 1.2, stagger: 0.12, ease: 'back.out(1.4)' }, 1.05)
        .to('[data-coin]', { opacity: 1, y: 0, duration: 0.8, stagger: 0.06, ease: 'back.out(2)' }, 1.1)
        .to('[data-intro="chip"]', { opacity: 1, scale: 1, duration: 0.7, stagger: 0.15, ease: 'back.out(2)' }, 1.4)
        .call(() => ScrollTrigger.refresh())

      const boot = (window as unknown as { __boot?: Boot }).__boot
      if (reduced()) {
        intro.progress(1)
        boot?.remove()
        return
      }
      if (!boot) {
        intro.play()
        return
      }
      const fontsReady = Promise.race([document.fonts?.ready ?? Promise.resolve(), new Promise((r) => setTimeout(r, 2500))])
      void fontsReady.then(() => boot.done()).then(() => {
        const out = gsap.timeline({ onComplete: () => boot.remove() })
        out
          .to('#boot-final', { opacity: 1, duration: 0.35, ease: 'power1.out' })
          .to('#boot .mark', { scale: 1.08, duration: 0.25, yoyo: true, repeat: 1, ease: 'power2.inOut' }, '<')
          .to('#boot .pos', { opacity: 0, y: 10, duration: 0.3 }, '<0.1')
          .to('#boot .stage', { y: -40, opacity: 0, scale: 0.96, duration: 0.6, ease: 'power3.in' }, '+=0.35')
          .fromTo('#boot', { clipPath: 'inset(0% 0% 0% 0% round 0px 0px 0px 0px)' }, { clipPath: 'inset(0% 0% 100% 0% round 0px 0px 48px 48px)', duration: 1, ease: 'expo.inOut' }, '-=0.25')
          .add(() => void intro.play(), '-=0.65')
      })
    }, root)
    return () => ctx.revert()
  }, [])

  // Pinned scenes change the page height once images and fonts arrive.
  useEffect(() => {
    const r = () => ScrollTrigger.refresh()
    window.addEventListener('load', r)
    const t = setTimeout(r, 1200)
    return () => (window.removeEventListener('load', r), clearTimeout(t))
  }, [])

  return (
    <div ref={root} className="lp min-h-dvh overflow-x-clip bg-white text-ink-900">
      <Nav />
      <main>
        <Hero />
        <Marquee />
        <Explainer />
        <Tools />
        <Statement />
        <How />
        <Stack />
        <Ring />
        <Numbers />
        <Pricing />
        <Faq />
        <Cta />
      </main>
      <Footer />
    </div>
  )
}
