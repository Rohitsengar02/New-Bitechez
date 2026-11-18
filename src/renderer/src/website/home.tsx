import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import gsap from 'gsap'
import { ArrowRight, ArrowLeft, Phone, MapPin, Search, Star, Clock, Copy, Check, Tag, Navigation, Sparkles } from 'lucide-react'
import { type HomeBlock, type IconKey, type SiteItem, type Offer, inr, hexToHsl, hslToHex, onColor, fmtTime, DAY_NAMES } from './types'
import { useSite, PageLink, telHref, type SiteCtx } from './ctx'
import { Words, effectiveLevel } from './motion'
import { Stars, Dish, Icon, SectionHead, ItemCard, Wrap, Lightbox } from './blocks'
import { GoogleG, GoogleWord } from './icons'

// The home page: a hero in the style of the chosen template, then the owner's blocks in the owner's order.
// Every block has sensible content from the restaurant's real data, and every text can be changed in the editor.

// ------------------------------------------------------------------ content with real-data defaults

function heroText(s: SiteCtx) {
  const h = s.c.home.hero
  const cuisines = s.data.restaurant.cuisines?.slice(0, 3).join(' · ') ?? ''
  return {
    kicker: h.kicker || cuisines || (s.data.restaurant.city ? `In ${s.data.restaurant.city}` : ''),
    title: h.title || (s.tpl === 'classic' ? s.name : s.c.tagline || s.name),
    text: h.text || (s.tpl === 'classic' ? s.c.tagline : s.tpl === 'market' || s.tpl === 'cafe' ? firstSentence(s.c.about) || s.c.tagline : s.c.tagline),
    cta: h.cta || (s.canOrder ? 'Order online' : 'See the menu'),
    badge: h.badge || (s.minPrice ? `From ${inr(s.minPrice)}` : ''),
    image: h.image || s.heroImg
  }
}
const firstSentence = (t: string) => {
  const m = t.trim().match(/^[^.!?]*[.!?]?/)
  return (m?.[0] ?? '').slice(0, 180)
}

export function highlightsOf(s: SiteCtx): { icon: IconKey; title: string; text: string }[] {
  if (s.c.home.highlights.length) return s.c.home.highlights
  const o = s.c.ordering
  const out: { icon: IconKey; title: string; text: string }[] = []
  if (s.canOrder && o.delivery) out.push({ icon: 'truck', title: o.freeDeliveryAbove ? `Free delivery above ${inr(o.freeDeliveryAbove)}` : 'Home delivery', text: o.area || `Ready in about ${o.prepMins} minutes` })
  else if (s.canOrder && o.pickup) out.push({ icon: 'clock', title: 'Quick pickup', text: `Ready in about ${o.prepMins} minutes` })
  out.push({ icon: 'chef', title: 'Cooked fresh', text: 'Made in our kitchen when you order' })
  if (s.canOrder) out.push({ icon: 'shield', title: 'Secure online payment', text: 'UPI, cards and wallets' })
  if (s.reviews) out.push({ icon: 'star', title: `${s.reviews.rating.toFixed(1)} on Google`, text: `From ${s.reviews.total.toLocaleString('en-IN')} reviews` })
  else out.push({ icon: 'clock', title: s.hours.label, text: s.address ? s.address.split(',').slice(-2).join(',').trim() : 'See our hours' })
  return out.slice(0, 4)
}

export function statsOf(s: SiteCtx): { value: string; label: string }[] {
  if (s.c.home.stats.length) return s.c.home.stats
  const out: { value: string; label: string }[] = []
  if (s.reviews) out.push({ value: s.reviews.rating.toFixed(1), label: 'Google rating' }, { value: `${s.reviews.total}+`, label: 'Happy reviews' })
  out.push({ value: `${s.data.menu.length}+`, label: 'Dishes on the menu' })
  if (s.canOrder) out.push({ value: `${s.c.ordering.prepMins}`, label: 'Minutes to prepare' })
  return out.slice(0, 4)
}

/** Splits "4.6", "120+", "30 min" into a number to count up to and the text around it. */
function Num({ value, className }: { value: string; className?: string }) {
  const m = value.match(/^(\D*)([\d,]+(?:\.\d+)?)(.*)$/)
  if (!m) return <span className={className}>{value}</span>
  const n = Number(m[2].replace(/,/g, ''))
  const dec = m[2].includes('.') ? m[2].split('.')[1].length : 0
  return (
    <span className={className}>
      {m[1]}
      <span data-a="count" data-to={n} data-dec={dec}>{m[2]}</span>
      {m[3]}
    </span>
  )
}

function Cta2({ light, className }: { light?: boolean; className?: string }) {
  const s = useSite()
  const k = s.c.home.hero.cta2
  const cls = `bz-btn h-13 px-6 text-base ${light ? 'bz-btn-glass' : 'bz-btn-o'} ${className ?? ''}`
  if (k === 'none') return null
  if (k === 'call' && s.phone) return <a data-h="magnet" href={telHref(s.phone)} className={cls}><Phone size={17} /> Call us</a>
  if (k === 'menu') return <PageLink data-h="magnet" to="menu" className={cls}>Full menu</PageLink>
  if (s.pages.includes('contact')) return <PageLink data-h="magnet" to="contact" className={cls}><MapPin size={17} /> Visit us</PageLink>
  return null
}
function MainCta({ className, label }: { className?: string; label?: string }) {
  const s = useSite()
  const h = heroText(s)
  if (!s.data.menu.length) return null
  return <PageLink data-h="magnet" to="menu" className={`bz-btn bz-btn-p bz-arrow h-13 px-6 text-base ${className ?? ''}`}>{label ?? h.cta} <ArrowRight size={18} /></PageLink>
}

function StatusChips({ light }: { light?: boolean }) {
  const s = useSite()
  const st = light ? { background: 'rgb(255 255 255 / 0.16)', color: '#fff', backdropFilter: 'blur(8px)' } : { background: 'var(--bz-soft)' }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold" style={st}>
        <span className="size-2 rounded-full" style={{ background: s.hours.open ? '#22c55e' : '#f97316' }} /> {s.hours.label}
      </span>
      {s.reviews && (
        <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold" style={st}>
          <Star size={13} fill="#f5b301" strokeWidth={0} /> {s.reviews.rating.toFixed(1)} <span className="opacity-75">({s.reviews.total.toLocaleString('en-IN')} Google reviews)</span>
        </span>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ heroes

function ClassicHero() {
  const s = useSite()
  const h = heroText(s)
  const style = s.t.hero === 'minimal' || !h.image ? 'minimal' : s.t.hero
  if (style === 'image')
    return (
      <div className="relative isolate overflow-hidden">
        <div className="absolute inset-0 -z-10 overflow-hidden"><img data-a="parallax" data-speed="1.4" src={h.image} alt="" className="h-[116%] w-full object-cover" /></div>
        <div className="bz-hero-shade absolute inset-0 -z-10" />
        <div data-a="intro" className="mx-auto flex min-h-[min(88vh,760px)] max-w-6xl flex-col justify-end px-4 pt-28 pb-12 text-white @3xl:px-6 @3xl:pb-16">
          {s.c.logo && <img src={s.c.logo} alt="" className="mb-5 size-16 object-cover shadow-xl ring-2 ring-white/40" style={{ borderRadius: 'var(--bz-r)' }} />}
          {h.kicker && <div className="mb-3 text-xs font-bold tracking-[0.2em] text-white/80 uppercase">{h.kicker}</div>}
          <Words as="h1" text={h.title} className="bz-h block max-w-4xl text-[clamp(2.7rem,9cqw,6.2rem)] font-semibold" />
          {h.text && <p className="mt-4 max-w-2xl text-[clamp(1.05rem,2.4cqw,1.35rem)] text-white/88">{h.text}</p>}
          <div className="mt-7 flex flex-wrap gap-3"><MainCta /><Cta2 light /></div>
          <div className="mt-5"><StatusChips light /></div>
        </div>
      </div>
    )
  if (style === 'split')
    return (
      <div className="bz-grain">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 @3xl:grid-cols-[1.05fr_1fr] @3xl:px-6 @3xl:py-20">
          <div data-a="intro" className="space-y-6">
            <StatusChips />
            <Words as="h1" text={h.title} className="bz-h block text-[clamp(2.6rem,7.5cqw,5.4rem)] font-semibold" />
            {h.text && <p className="bz-muted max-w-xl text-[clamp(1.05rem,2.2cqw,1.3rem)]">{h.text}</p>}
            <div className="flex flex-wrap gap-3"><MainCta /><Cta2 /></div>
          </div>
          <div data-a="scale" className="relative">
            <div className="absolute -inset-3 rotate-3" style={{ background: 'var(--bz-soft-a)', borderRadius: 'calc(var(--bz-r) * 1.6)' }} />
            <div className="relative overflow-hidden shadow-2xl" style={{ borderRadius: 'calc(var(--bz-r) * 1.6)' }}><img data-a="parallax" src={h.image} alt="" className="aspect-[4/3.6] w-full scale-110 object-cover" /></div>
          </div>
        </div>
      </div>
    )
  return (
    <div className="bz-grain">
      <div data-a="intro" className="mx-auto flex max-w-4xl flex-col items-center gap-6 px-4 py-16 text-center @3xl:py-24">
        {s.c.logo && <img src={s.c.logo} alt="" className="size-20 object-cover shadow-lg" style={{ borderRadius: 'var(--bz-r)' }} />}
        <Words as="h1" text={h.title} className="bz-h block text-[clamp(2.7rem,9cqw,6rem)] font-semibold" />
        {h.text && <p className="bz-muted max-w-2xl text-[clamp(1.05rem,2.4cqw,1.35rem)]">{h.text}</p>}
        <div className="flex flex-wrap justify-center gap-3"><MainCta /><Cta2 /></div>
        <StatusChips />
      </div>
    </div>
  )
}

type BoldSlide = { word: string; title: string; text: string; image: string; item: SiteItem | null; color: string }
function boldSlides(s: SiteCtx): BoldSlide[] {
  const [hue, sat, lig] = hexToHsl(s.t.primary)
  const palette = [s.t.primary, s.t.accent, hslToHex(hue + 22, Math.max(55, sat), Math.min(52, Math.max(40, lig))), hslToHex(hue - 28, Math.max(50, sat), Math.min(48, Math.max(36, lig)))]
  const catWord = (m: SiteItem) => (s.data.categories.find((c) => c.id === m.category)?.name.split(/[\s&,]+/)[0] || m.name.split(' ')[0]).toUpperCase().slice(0, 10)
  const own = s.c.home.hero.slides
  const list: BoldSlide[] = own.length
    ? own.map((x, i) => {
        const item = s.data.menu.find((m) => m.id === x.item) ?? null
        return { word: (x.word || (item ? catWord(item) : s.name.split(' ')[0])).toUpperCase(), title: x.title || item?.name || s.name, text: x.text || item?.description || s.c.tagline, image: x.image || item?.image || '', item, color: x.color || palette[i % palette.length] }
      })
    : (s.featured.length ? s.featured.slice(0, 4) : []).map((m, i) => ({ word: catWord(m), title: m.name, text: m.description || s.c.tagline, image: m.image, item: m, color: palette[i % palette.length] }))
  return list.length ? list : [{ word: s.name.split(' ')[0].toUpperCase().slice(0, 10), title: s.name, text: s.c.tagline, image: heroText(s).image, item: null, color: palette[0] }]
}

function SlideArt({ sl, size }: { sl: BoldSlide; size: number }) {
  if (sl.image) return <img src={sl.image} alt={sl.title} className="h-full w-full object-cover" />
  if (sl.item) return <Dish m={sl.item} big={size} contain />
  return <div className="grid h-full w-full place-items-center" style={{ fontSize: size }}>🍽️</div>
}

function BoldHero() {
  const s = useSite()
  const slides = useMemo(() => boldSlides(s), [s])
  const [i, setI] = useState(0)
  const [paused, setPaused] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const art = useRef<HTMLDivElement>(null)
  const word = useRef<HTMLDivElement>(null)
  const copy = useRef<HTMLDivElement>(null)
  const level = effectiveLevel(s.c.motion.level)
  const n = slides.length
  const sl = slides[i % n]
  const fg = onColor(sl.color)
  useEffect(() => setI((x) => (x >= n ? 0 : x)), [n])
  useEffect(() => {
    if (n < 2 || paused || level === 'off') return
    const t = setTimeout(() => setI((x) => (x + 1) % n), 5600)
    return () => clearTimeout(t)
  }, [i, n, paused, level])
  useLayoutEffect(() => {
    if (!root.current) return
    if (level === 'off') return void gsap.set(root.current, { backgroundColor: sl.color })
    const ctx = gsap.context(() => {
      gsap.to(root.current, { backgroundColor: sl.color, duration: 0.9, ease: 'power2.inOut' })
      gsap.fromTo(word.current, { yPercent: 40, autoAlpha: 0, letterSpacing: '0.04em' }, { yPercent: 0, autoAlpha: 1, letterSpacing: '-0.02em', duration: 1, ease: 'power4.out' })
      gsap.fromTo(art.current, { scale: 0.7, rotate: -18, autoAlpha: 0, y: 40 }, { scale: 1, rotate: 0, autoAlpha: 1, y: 0, duration: 1.1, ease: 'back.out(1.4)' })
      if (copy.current) gsap.fromTo(copy.current.children, { y: 16, autoAlpha: 0 }, { y: 0, autoAlpha: 1, stagger: 0.07, duration: 0.6, ease: 'power3.out', delay: 0.15 })
    }, root)
    return () => ctx.revert()
  }, [i, sl.color, level])
  const go = (d: number) => (setI((x) => (x + d + n) % n), setPaused(true))
  const side = [slides[(i + n - 1) % n], slides[(i + 1) % n]]
  const stats = statsOf(s).slice(0, 3)
  return (
    <div ref={root} className="relative isolate overflow-hidden" style={{ backgroundColor: sl.color, color: fg }} onPointerEnter={() => setPaused(true)} onPointerLeave={() => setPaused(false)}>
      <div className="relative mx-auto flex min-h-[min(84vh,760px)] max-w-7xl flex-col items-center justify-center px-4 pt-6 pb-40 @3xl:pb-32">
        <div ref={word} aria-hidden className="bz-h pointer-events-none absolute inset-x-0 top-[8%] text-center leading-[0.8] font-black whitespace-nowrap uppercase select-none @3xl:top-[10%]" style={{ fontSize: `clamp(5rem, ${Math.min(30, 150 / Math.max(4, sl.word.length))}cqw, 24rem)`, color: fg === '#ffffff' ? 'rgb(255 250 240 / 0.95)' : 'rgb(20 14 10 / 0.9)' }}>{sl.word}</div>
        {n > 1 && side.map((x, k) => (
          <div key={k} aria-hidden className={`bz-float absolute bottom-[26%] hidden size-28 overflow-hidden rounded-full opacity-80 blur-[2px] @3xl:block @5xl:size-36 ${k === 0 ? 'left-[6%]' : 'right-[6%]'}`} style={{ animationDelay: `${k * 1.3}s`, boxShadow: '0 30px 60px -20px rgb(0 0 0 / 0.5)' }}><SlideArt sl={x} size={64} /></div>
        ))}
        <div ref={art} className="relative z-10 mt-[8cqw] aspect-square w-[min(60cqw,380px)] overflow-hidden rounded-full @3xl:mt-[6cqw]" style={{ boxShadow: '0 50px 80px -30px rgb(0 0 0 / 0.55)' }}><SlideArt sl={sl} size={170} /></div>
        {s.c.logo && <img src={s.c.logo} alt="" className="absolute top-6 left-6 hidden size-16 rounded-full object-cover ring-4 ring-white/40 @3xl:block" />}
      </div>
      <div className="absolute inset-x-0 bottom-0 z-20 px-3 pb-3 @3xl:px-6 @3xl:pb-6">
        <div className="mx-auto grid max-w-7xl items-center gap-4 p-4 @3xl:grid-cols-[1.2fr_auto_1fr] @3xl:p-5" style={{ background: 'var(--bz-bg)', color: 'var(--bz-fg)', borderRadius: 'calc(var(--bz-r) + 10px)', boxShadow: '0 30px 60px -30px rgb(0 0 0 / 0.5)' }}>
          <div ref={copy} className="order-2 text-center @3xl:order-1 @3xl:text-left">
            <div className="bz-h text-lg font-extrabold uppercase">{sl.title}</div>
            {sl.text && <p className="bz-muted mt-1 line-clamp-2 text-[13px] font-semibold tracking-wide uppercase">{sl.text}</p>}
            {sl.item && <div className="mt-1 text-sm font-bold" style={{ color: 'var(--bz-p)' }}>{inr(sl.item.variants[0]?.price ?? sl.item.price)}</div>}
          </div>
          <div className="order-1 flex items-center justify-center gap-2 @3xl:order-2">
            {n > 1 && <button data-h="magnet" onClick={() => go(-1)} className="bz-btn h-11 px-4 text-sm" style={{ background: 'var(--bz-p)', color: 'var(--bz-p-fg)' }} aria-label="Previous dish"><ArrowLeft size={16} /> Prev</button>}
            {sl.item && s.canOrder ? (
              <button data-h="magnet" onClick={() => s.add(sl.item!)} className="bz-btn h-11 px-5 text-sm font-extrabold uppercase" style={{ boxShadow: 'inset 0 0 0 2px var(--bz-p)', color: 'var(--bz-p)' }}>Order now</button>
            ) : (
              <PageLink data-h="magnet" to="menu" className="bz-btn h-11 px-5 text-sm font-extrabold uppercase" style={{ boxShadow: 'inset 0 0 0 2px var(--bz-p)', color: 'var(--bz-p)' }}>{heroText(s).cta}</PageLink>
            )}
            {n > 1 && <button data-h="magnet" onClick={() => go(1)} className="bz-btn h-11 px-4 text-sm" style={{ background: 'var(--bz-p)', color: 'var(--bz-p-fg)' }} aria-label="Next dish">Next <ArrowRight size={16} /></button>}
          </div>
          <div className="order-3 hidden justify-end gap-6 @3xl:flex">
            {stats.map((x) => (
              <div key={x.label} className="text-right">
                <div className="bz-h text-2xl leading-none font-extrabold">{x.value}</div>
                <div className="bz-faint mt-1 text-[11px] font-semibold">{x.label}</div>
              </div>
            ))}
          </div>
        </div>
        {n > 1 && (
          <div className="mt-3 flex justify-center gap-1.5">
            {slides.map((_, k) => <button key={k} onClick={() => (setI(k), setPaused(true))} aria-label={`Slide ${k + 1}`} className="h-1.5 rounded-full transition-all" style={{ width: k === i % n ? 26 : 8, background: fg, opacity: k === i % n ? 1 : 0.45 }} />)}
          </div>
        )}
      </div>
    </div>
  )
}

function MarketHero() {
  const s = useSite()
  const h = heroText(s)
  const [q, setQ] = useState('')
  const submit = (e: FormEvent) => (e.preventDefault(), s.go('menu', { q: q.trim() }))
  const pick = s.featured.find((m) => m.image) ?? s.featured[0]
  return (
    <Wrap className="pt-4 @3xl:pt-6">
      <div className="relative overflow-hidden px-5 py-10 @3xl:px-12 @3xl:py-14" style={{ background: 'var(--bz-soft)', borderRadius: 'calc(var(--bz-r) + 12px)' }}>
        <div aria-hidden className="absolute -top-24 -right-20 size-80 rounded-full opacity-60 blur-3xl" style={{ background: 'var(--bz-soft-a)' }} />
        <div className="relative grid items-center gap-10 @3xl:grid-cols-[1.1fr_1fr]">
          <div data-a="intro" className="min-w-0">
            {h.kicker && <div className="mb-3 text-xs font-bold tracking-[0.18em] uppercase" style={{ color: 'var(--bz-p)' }}>{h.kicker}</div>}
            <Words as="h1" text={h.title} className={`bz-h block leading-[1.04] font-bold ${h.title.length > 48 ? 'text-[clamp(2.1rem,5cqw,3.4rem)]' : 'text-[clamp(2.4rem,7cqw,4.6rem)]'}`} />
            {h.text && <p className="bz-muted mt-4 max-w-lg text-[1.08rem]">{h.text}</p>}
            {s.c.home.hero.search && s.data.menu.length > 0 ? (
              <form onSubmit={submit} className="mt-7 flex max-w-lg items-center gap-2 p-1.5 shadow-lg" style={{ background: 'var(--bz-bg)', borderRadius: 'var(--bz-btn-r)' }}>
                <Search size={18} className="bz-faint ml-3 shrink-0" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search for a dish…" className="min-w-0 flex-1 bg-transparent py-2 text-[0.98rem] outline-none" aria-label="Search the menu" />
                <button className="bz-btn h-11 shrink-0 px-4 text-sm @md:px-5" style={{ background: 'var(--bz-a)', color: 'var(--bz-a-fg)' }}><Search size={15} className="@md:hidden" /><span className="hidden @md:inline">{h.cta}</span></button>
              </form>
            ) : (
              <div className="mt-7 flex flex-wrap gap-3"><MainCta /><Cta2 /></div>
            )}
            <div className="mt-6"><StatusChips /></div>
          </div>
          <div className="relative">
            <div data-a="scale" className="relative mx-auto aspect-square w-full max-w-md overflow-hidden" style={{ borderRadius: '42% 58% 55% 45% / 48% 42% 58% 52%', background: 'var(--bz-soft-a)' }}>
              {h.image ? <img data-a="parallax" src={h.image} alt="" className="h-[112%] w-full object-cover" /> : pick ? <Dish m={pick} big={150} contain /> : null}
            </div>
            {s.reviews && (
              <div className="bz-float absolute bottom-6 left-0 flex items-center gap-2.5 px-4 py-3 shadow-xl @3xl:-left-6" style={{ background: 'var(--bz-bg)', borderRadius: 'var(--bz-r)' }}>
                <GoogleG size={22} /><div><div className="text-lg leading-none font-bold">{s.reviews.rating.toFixed(1)}</div><Stars value={s.reviews.rating} size={11} /></div>
              </div>
            )}
            {h.badge && (
              <div className="bz-float absolute top-6 right-0 px-4 py-2.5 text-sm font-bold shadow-xl" style={{ background: 'var(--bz-p)', color: 'var(--bz-p-fg)', borderRadius: 'var(--bz-r)', animationDelay: '1.4s' }}>{h.badge}</div>
            )}
          </div>
        </div>
      </div>
    </Wrap>
  )
}

function CafeHero() {
  const s = useSite()
  const h = heroText(s)
  const pick = s.featured.find((m) => m.image) ?? s.featured[0]
  return (
    <div className="relative isolate overflow-hidden" style={{ background: 'color-mix(in srgb, var(--bz-p) 26%, #0d0907)', color: '#fbf6ef' }}>
      {h.image && <div className="absolute inset-0 -z-10 opacity-25"><img data-a="parallax" src={h.image} alt="" className="h-[116%] w-full object-cover blur-sm" /></div>}
      <div className="mx-auto grid min-h-[min(80vh,700px)] max-w-6xl items-center gap-8 px-4 py-14 @3xl:grid-cols-[1.05fr_1fr] @3xl:px-6">
        <div data-a="intro" className="min-w-0">
          {h.kicker && <div className="mb-4 text-sm font-semibold tracking-wide" style={{ color: 'var(--bz-a)' }}>{h.kicker}</div>}
          <Words as="h1" text={h.title} className={`bz-h block leading-[1.04] font-semibold ${h.title.length > 48 ? 'text-[clamp(2.2rem,5.2cqw,3.7rem)]' : 'text-[clamp(2.6rem,7.6cqw,5.2rem)]'}`} />
          {h.text && <p className="mt-5 max-w-md text-[1.02rem] opacity-80">{h.text}</p>}
          <div className="mt-8 flex flex-wrap gap-3"><MainCta /><Cta2 light /></div>
          <div className="mt-6"><StatusChips light /></div>
        </div>
        <div className="relative mx-auto w-full max-w-md">
          <div data-a="scale" className="relative aspect-square overflow-hidden" style={{ borderRadius: 'calc(var(--bz-r) * 2)', boxShadow: '0 50px 80px -30px rgb(0 0 0 / 0.7)' }}>
            {h.image ? <img data-a="parallax" data-speed="0.8" src={h.image} alt="" className="h-[114%] w-full object-cover" /> : pick ? <Dish m={pick} big={150} /> : null}
          </div>
          {h.badge && (
            <div className="absolute -top-5 right-0 grid size-28 place-items-center rounded-full text-center shadow-2xl @3xl:-right-8 @3xl:size-32" style={{ background: 'var(--bz-a)', color: 'var(--bz-a-fg)' }}>
              <svg viewBox="0 0 100 100" className="bz-spin absolute inset-1.5" aria-hidden><defs><path id="bzc" d="M50,50 m-40,0 a40,40 0 1,1 80,0 a40,40 0 1,1 -80,0" /></defs><text fontSize="9" fontWeight="700" letterSpacing="3" fill="currentColor"><textPath href="#bzc">{`${s.name} · ${s.name} · `.toUpperCase().slice(0, 44)}</textPath></text></svg>
              <span className="bz-h relative px-4 text-lg leading-tight font-bold">{h.badge}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export function Hero() {
  const { tpl } = useSite()
  return tpl === 'bold' ? <BoldHero /> : tpl === 'market' ? <MarketHero /> : tpl === 'cafe' ? <CafeHero /> : <ClassicHero />
}

// ------------------------------------------------------------------ blocks

const T = (s: SiteCtx, k: HomeBlock, title: string, sub = '') => ({ title: s.c.home.blocks[k].title || title, sub: s.c.home.blocks[k].sub || sub })

function Highlights() {
  const s = useSite()
  const list = highlightsOf(s)
  const dark = s.tpl === 'cafe'
  return (
    <Wrap className={s.tpl === 'market' ? 'pt-6' : 'pt-14 @3xl:pt-20'}>
      <div data-a="stagger" className={`grid gap-3 @md:grid-cols-2 ${list.length >= 4 ? '@4xl:grid-cols-4' : '@4xl:grid-cols-3'}`}>
        {list.map((x, i) => (
          <div key={i} className="flex items-center gap-3.5 p-4" style={s.tpl === 'market' ? { background: 'var(--bz-card)', border: '1px solid var(--bz-line)', borderRadius: 'var(--bz-r)' } : s.tpl === 'bold' ? { background: 'var(--bz-soft)', borderRadius: 'calc(var(--bz-r) + 4px)' } : dark ? { borderLeft: '2px solid var(--bz-a)' } : undefined}>
            <span className="grid size-12 shrink-0 place-items-center rounded-full" style={{ background: i % 2 ? 'var(--bz-soft-a)' : 'var(--bz-soft)', color: 'var(--bz-p)' }}><Icon k={x.icon} /></span>
            <div className="min-w-0"><div className="leading-snug font-bold">{x.title}</div>{x.text && <div className="bz-muted text-sm">{x.text}</div>}</div>
          </div>
        ))}
      </div>
    </Wrap>
  )
}

function Categories() {
  const s = useSite()
  const { title, sub } = T(s, 'categories', s.tpl === 'cafe' ? 'Categories' : s.tpl === 'bold' ? 'Pick your craving' : s.tpl === 'market' ? 'Shop by category' : 'What we cook', s.tpl === 'cafe' ? 'Pick a category and enjoy' : '')
  const cats = s.cats.slice(0, 8)
  if (!cats.length) return null
  const more = { to: 'menu' as const, label: 'Full menu' }
  if (s.tpl === 'cafe')
    return (
      <Wrap className="pt-20 @3xl:pt-28">
        <SectionHead title={title} sub={sub} more={more} />
        <div data-a="stagger" className={`bz-noscroll -mx-4 flex snap-x gap-4 overflow-x-auto px-4 @3xl:mx-0 @3xl:grid @3xl:grid-cols-3 @3xl:px-0 ${cats.length % 4 === 0 ? '@5xl:grid-cols-4' : ''}`}>
          {cats.map((g) => (
            <PageLink key={g.cat.id} to="menu" cat={g.cat.id} className="bz-zoom group relative block aspect-[3/4] min-w-[62%] snap-start overflow-hidden @md:min-w-[40%] @3xl:min-w-0" style={{ borderRadius: 'var(--bz-r)' }}>
              {g.image ? <img src={g.image} alt="" loading="lazy" className="h-full w-full object-cover" /> : <Dish m={g.sample} big={90} />}
              <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, transparent 40%, rgb(0 0 0 / 0.78))' }} />
              <div className="absolute inset-x-0 bottom-0 p-4 text-white">
                <div className="bz-h text-xl font-semibold">{g.cat.name}</div>
                <div className="mt-1 text-xs opacity-80">{g.items.length} item{g.items.length > 1 ? 's' : ''}{g.items[0] ? ` · from ${inr(Math.min(...g.items.map((m) => m.price)))}` : ''}</div>
                <div className="bz-arrow mt-2 inline-flex items-center gap-1 text-xs font-bold">Order now <ArrowRight size={13} /></div>
              </div>
            </PageLink>
          ))}
        </div>
      </Wrap>
    )
  if (s.tpl === 'market')
    return (
      <Wrap className="pt-16 @3xl:pt-20">
        <SectionHead title={title} sub={sub} more={more} />
        <div data-a="stagger" className="bz-noscroll -mx-4 flex gap-3 overflow-x-auto px-4 @3xl:mx-0 @3xl:grid @3xl:grid-cols-4 @3xl:px-0 @5xl:grid-cols-8">
          {cats.map((g) => (
            <PageLink key={g.cat.id} to="menu" cat={g.cat.id} className="bz-lift flex w-28 shrink-0 flex-col items-center gap-2 p-3 text-center @3xl:w-auto" style={{ background: 'var(--bz-card)', border: '1px solid var(--bz-line)', borderRadius: 'var(--bz-r)' }}>
              <span className="bz-zoom grid size-16 place-items-center overflow-hidden rounded-full" style={{ background: 'var(--bz-soft)' }}>{g.image ? <img src={g.image} alt="" loading="lazy" className="h-full w-full object-cover" /> : <span className="text-3xl">{g.cat.emoji || g.sample.emoji}</span>}</span>
              <span className="text-[13px] leading-tight font-semibold">{g.cat.name}</span>
            </PageLink>
          ))}
        </div>
      </Wrap>
    )
  if (s.tpl === 'bold')
    return (
      <Wrap className="pt-20 @3xl:pt-28">
        <SectionHead kicker="Menu" title={title} sub={sub} more={more} />
        <div data-a="stagger" className="grid gap-3">
          {cats.map((g, i) => (
            <PageLink key={g.cat.id} to="menu" cat={g.cat.id} className="group flex items-center gap-4 border-b py-4 @3xl:py-5" style={{ borderColor: 'var(--bz-line)' }}>
              <span className="bz-faint w-10 font-mono text-sm">{String(i + 1).padStart(2, '0')}</span>
              <span className="bz-h flex-1 text-[clamp(1.6rem,5cqw,3.2rem)] leading-none font-extrabold uppercase transition-transform duration-500 group-hover:translate-x-3">{g.cat.name}</span>
              <span className="bz-zoom hidden size-16 overflow-hidden rounded-full @md:block">{g.image ? <img src={g.image} alt="" loading="lazy" className="h-full w-full object-cover" /> : <Dish m={g.sample} big={34} />}</span>
              <span className="grid size-11 place-items-center rounded-full transition group-hover:rotate-[-45deg]" style={{ background: 'var(--bz-p)', color: 'var(--bz-p-fg)' }}><ArrowRight size={18} /></span>
            </PageLink>
          ))}
        </div>
      </Wrap>
    )
  return (
    <Wrap className="pt-20 @3xl:pt-28">
      <SectionHead kicker="Our menu" title={title} sub={sub} more={more} />
      <div data-a="stagger" className="grid grid-cols-2 gap-3 @3xl:grid-cols-4">
        {cats.map((g) => (
          <PageLink key={g.cat.id} to="menu" cat={g.cat.id} className="bz-card bz-lift bz-zoom group overflow-hidden">
            <div className="aspect-[4/3] overflow-hidden">{g.image ? <img src={g.image} alt="" loading="lazy" className="h-full w-full object-cover" /> : <Dish m={g.sample} big={52} />}</div>
            <div className="flex items-center justify-between gap-2 p-3.5"><span className="font-semibold">{g.cat.name}</span><span className="bz-faint text-xs font-bold">{g.items.length}</span></div>
          </PageLink>
        ))}
      </div>
    </Wrap>
  )
}

function Featured() {
  const s = useSite()
  const { title, sub } = T(s, 'featured', s.tpl === 'market' ? 'Popular picks' : s.tpl === 'cafe' ? 'Popular right now' : s.tpl === 'bold' ? 'Fan favourites' : 'Our most loved dishes', s.tpl === 'classic' ? (s.canOrder ? 'Add to your order in a tap.' : '') : '')
  if (!s.featured.length) return null
  return (
    <Wrap className="pt-20 @3xl:pt-28">
      <SectionHead kicker="Popular" title={title} sub={sub} more={{ to: 'menu', label: 'See all' }} />
      <div data-a="stagger" className={`grid gap-4 ${s.tpl === 'market' || s.tpl === 'cafe' ? 'grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4' : '@xl:grid-cols-2 @5xl:grid-cols-3'}`}>
        {s.featured.map((m) => <ItemCard key={m.id} m={m} />)}
      </div>
    </Wrap>
  )
}

function OfferCode({ code, light }: { code: string; light?: boolean }) {
  const [copied, setCopied] = useState(false)
  return (
    <button onClick={() => (navigator.clipboard?.writeText(code).catch(() => {}), setCopied(true), setTimeout(() => setCopied(false), 1600))} className="mt-4 inline-flex items-center gap-2 rounded-full border border-dashed px-3 py-1.5 font-mono text-sm font-bold" style={{ borderColor: light ? 'currentColor' : 'var(--bz-p)', color: light ? 'inherit' : 'var(--bz-p)' }}>
      {code} {copied ? <Check size={14} /> : <Copy size={14} />}
    </button>
  )
}
function offerColor(s: SiteCtx, o: Offer, i: number) {
  if (o.color) return o.color
  const [h] = hexToHsl(s.t.primary)
  const dark = s.t.mode === 'dark'
  return [hslToHex(h, 45, dark ? 22 : 90), hslToHex(h + 150, 55, dark ? 24 : 88), hslToHex(h + 60, 60, dark ? 22 : 86), hslToHex(h - 60, 50, dark ? 24 : 90)][i % 4]
}
function OfferTile({ o, i, big }: { o: Offer; i: number; big?: boolean }) {
  const s = useSite()
  const bg = offerColor(s, o, i)
  const fg = onColor(bg)
  return (
    <div data-h="tilt" className={`bz-zoom relative flex flex-col justify-between overflow-hidden p-6 ${big ? 'min-h-[300px] @3xl:row-span-2' : 'min-h-[180px]'}`} style={{ background: bg, color: fg, borderRadius: 'var(--bz-r)' }}>
      {o.image && <div className="absolute inset-y-0 right-0 w-1/2"><img src={o.image} alt="" loading="lazy" className="h-full w-full object-cover" style={{ maskImage: 'linear-gradient(90deg, transparent, #000 40%)', WebkitMaskImage: 'linear-gradient(90deg, transparent, #000 40%)' }} /></div>}
      {!o.image && <Sparkles size={big ? 140 : 90} className="absolute -right-4 -bottom-4 opacity-15" />}
      <div className={`relative ${o.image ? 'max-w-[58%]' : ''}`}>
        <div className="flex items-center gap-1.5 text-xs font-bold tracking-wider uppercase opacity-80"><Tag size={12} /> Offer</div>
        <div className={`bz-h mt-2 font-bold ${big ? 'text-[clamp(1.8rem,4.6cqw,2.8rem)] leading-tight' : 'text-2xl'}`}>{o.title}</div>
        {o.text && <p className="mt-1.5 text-sm opacity-80">{o.text}</p>}
      </div>
      <div className="relative flex flex-wrap items-center gap-3">
        {o.code && <OfferCode code={o.code} light />}
        {(o.cta || s.canOrder) && <PageLink to="menu" className="bz-btn bz-arrow mt-4 h-10 px-4 text-sm" style={{ background: fg, color: bg }}>{o.cta || 'Order now'} <ArrowRight size={15} /></PageLink>}
      </div>
    </div>
  )
}
function Promos() {
  const s = useSite()
  const offers = s.c.offers
  const { title, sub } = T(s, 'promos', 'Offers for you')
  if (!offers.length) return null
  if (s.tpl === 'market' || s.tpl === 'cafe' || s.tpl === 'bold')
    return (
      <Wrap className="pt-20 @3xl:pt-24">
        {(s.c.home.blocks.promos.title || s.tpl === 'bold') && <SectionHead kicker="Deals" title={title} sub={sub} />}
        <div data-a="stagger" className={`grid gap-4 ${offers.length >= 3 ? '@3xl:grid-cols-[1.25fr_1fr]' : offers.length === 2 ? '@3xl:grid-cols-2' : ''}`}>
          {offers.map((o, i) => <OfferTile key={i} o={o} i={i} big={i === 0 && offers.length >= 3} />)}
        </div>
      </Wrap>
    )
  return (
    <Wrap className="pt-14 @3xl:pt-16">
      <div data-a="stagger" className="bz-noscroll -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 @3xl:mx-0 @3xl:grid @3xl:grid-cols-3 @3xl:px-0">
        {offers.map((o, i) => (
          <div key={i} className="relative min-w-[78%] snap-start overflow-hidden p-5 @md:min-w-[60%] @3xl:min-w-0" style={{ background: o.color || (i % 2 ? 'var(--bz-soft-a)' : 'var(--bz-soft)'), color: o.color ? onColor(o.color) : undefined, borderRadius: 'var(--bz-r)' }}>
            <Sparkles size={64} className="absolute -top-3 -right-3 opacity-10" />
            <div className="flex items-center gap-2 text-xs font-bold tracking-wider uppercase" style={{ color: o.color ? 'inherit' : 'var(--bz-p)' }}><Tag size={13} /> Offer</div>
            <div className="bz-h mt-2 text-2xl font-semibold">{o.title}</div>
            {o.text && <p className="mt-1.5 text-sm opacity-75">{o.text}</p>}
            {o.code && <OfferCode code={o.code} light={!!o.color} />}
          </div>
        ))}
      </div>
    </Wrap>
  )
}

function About() {
  const s = useSite()
  const { title, sub } = T(s, 'about', `About ${s.name}`)
  const paras = s.c.about.split(/\n{2,}|\n/).map((p) => p.trim()).filter(Boolean)
  if (!paras.length) return null
  const img = s.gallery[1] || s.gallery[0] || s.heroImg
  return (
    <Wrap className="pt-20 @3xl:pt-28">
      <div className={`grid items-center gap-10 ${img ? '@3xl:grid-cols-2' : ''}`}>
        {img && (
          <div className="relative">
            <div data-a="img" className="overflow-hidden" style={{ borderRadius: s.tpl === 'bold' ? '999px 999px var(--bz-r) var(--bz-r)' : 'calc(var(--bz-r) * 1.5)' }}><img src={img} alt={s.name} loading="lazy" className="aspect-[4/5] w-full object-cover @3xl:aspect-[4/4.6]" /></div>
            {s.reviews && (
              <div data-a="scale" className="absolute -bottom-5 left-5 flex items-center gap-3 p-4 shadow-xl @3xl:-right-6 @3xl:left-auto" style={{ background: 'var(--bz-bg)', borderRadius: 'var(--bz-r)' }}>
                <GoogleG size={28} />
                <div><div className="text-2xl leading-none font-bold">{s.reviews.rating.toFixed(1)}</div><Stars value={s.reviews.rating} size={12} /></div>
              </div>
            )}
          </div>
        )}
        <div>
          <SectionHead kicker="Our story" title={title} sub={sub} />
          <div data-a="stagger" className="bz-muted space-y-4 text-[1.06rem] leading-relaxed">{paras.map((p, i) => <p key={i}>{p}</p>)}</div>
          {s.data.restaurant.cuisines?.length > 0 && <div data-a="stagger" className="mt-6 flex flex-wrap gap-2">{s.data.restaurant.cuisines.map((x) => <span key={x} className="bz-chip">{x}</span>)}</div>}
        </div>
      </div>
    </Wrap>
  )
}

function Stats() {
  const s = useSite()
  const list = statsOf(s)
  if (!list.length) return null
  const band = s.tpl === 'cafe' || s.tpl === 'bold'
  return (
    <div className={band ? 'mt-20 py-14 @3xl:mt-28 @3xl:py-20' : 'pt-20 @3xl:pt-24'} style={band ? { background: s.tpl === 'cafe' ? 'color-mix(in srgb, var(--bz-p) 26%, #0d0907)' : 'var(--bz-p)', color: s.tpl === 'cafe' ? '#fbf6ef' : 'var(--bz-p-fg)' } : undefined}>
      <Wrap>
        <div data-a="stagger" className={`grid grid-cols-2 gap-6 text-center ${list.length >= 4 ? '@3xl:grid-cols-4' : '@3xl:grid-cols-3'}`}>
          {list.map((x) => (
            <div key={x.label} className={band ? '' : 'bz-card p-6'}>
              <Num value={x.value} className={`bz-h block leading-none font-bold ${s.tpl === 'bold' ? 'text-[clamp(3rem,9cqw,6rem)] font-black' : 'text-[clamp(2.4rem,6cqw,3.6rem)]'}`} />
              <div className={`mt-2 text-sm font-semibold ${band ? 'opacity-75' : 'bz-muted'}`}>{x.label}</div>
            </div>
          ))}
        </div>
      </Wrap>
    </div>
  )
}

function Gallery() {
  const s = useSite()
  const [open, setOpen] = useState<number | null>(null)
  const shown = s.gallery.slice(0, 12)
  const { title, sub } = T(s, 'gallery', 'A look inside')
  if (!shown.length) return null
  return (
    <Wrap className="pt-20 @3xl:pt-28">
      <SectionHead kicker="Gallery" title={title} sub={sub} />
      <div className="columns-2 gap-3 @3xl:columns-3 @3xl:gap-4">
        {shown.map((src, i) => (
          <button key={src + i} data-a="img" onClick={() => setOpen(i)} className="bz-zoom mb-3 block w-full overflow-hidden @3xl:mb-4" style={{ borderRadius: 'var(--bz-r)' }}>
            <img src={src} alt={`${s.name} photo ${i + 1}`} loading="lazy" className={`w-full object-cover ${i % 3 === 0 ? 'aspect-[4/5]' : i % 3 === 1 ? 'aspect-square' : 'aspect-[4/3]'}`} />
          </button>
        ))}
      </div>
      <Lightbox images={shown} open={open} setOpen={setOpen} preview={s.preview} />
    </Wrap>
  )
}

export function ReviewCard({ x, clamp = true }: { x: NonNullable<SiteCtx['reviews']>['items'][number]; clamp?: boolean }) {
  const [more, setMore] = useState(false)
  return (
    <figure className="bz-card flex h-full flex-col p-5">
      <div className="flex items-center gap-3">
        {x.photo ? <img src={x.photo} alt="" referrerPolicy="no-referrer" className="size-10 rounded-full object-cover" /> : <span className="grid size-10 place-items-center rounded-full font-bold" style={{ background: 'var(--bz-soft)' }}>{x.author.slice(0, 1)}</span>}
        <div className="min-w-0 flex-1">
          {x.link ? <a href={x.link} target="_blank" rel="noreferrer" className="bz-link block truncate text-sm font-bold">{x.author}</a> : <div className="truncate text-sm font-bold">{x.author}</div>}
          <div className="bz-faint text-xs">{x.when}</div>
        </div>
        <GoogleG size={18} />
      </div>
      <div className="mt-3"><Stars value={x.rating} size={14} /></div>
      <blockquote className={`bz-muted mt-2 text-[0.95rem] leading-relaxed ${clamp && !more ? 'line-clamp-5' : ''}`}>{x.text}</blockquote>
      {clamp && x.text.length > 240 && <button onClick={() => setMore(!more)} className="mt-2 self-start text-sm font-bold" style={{ color: 'var(--bz-p)' }}>{more ? 'Show less' : 'Read more'}</button>}
    </figure>
  )
}

export function RatingCard({ r }: { r: NonNullable<SiteCtx['reviews']> }) {
  return (
    <div className="bz-card flex items-center gap-4 px-5 py-4">
      <div className="text-[2.6rem] leading-none font-bold">{r.rating.toFixed(1)}</div>
      <div><Stars value={r.rating} size={16} /><div className="bz-muted mt-1 text-xs font-semibold">{r.total.toLocaleString('en-IN')} reviews on <GoogleWord /></div></div>
    </div>
  )
}

function ReviewsBlock() {
  const s = useSite()
  const r = s.reviews
  const { title, sub } = T(s, 'reviews', s.tpl === 'market' ? 'What our customers say' : s.tpl === 'cafe' ? 'Customer reviews' : 'What guests say')
  if (!r) return null
  return (
    <Wrap className="pt-20 @3xl:pt-28">
      <SectionHead kicker="Reviews" title={title} sub={sub} more={s.pages.includes('reviews') ? { to: 'reviews', label: 'All reviews' } : undefined} />
      <div data-a="up" className="mb-5"><RatingCard r={r} /></div>
      <div data-a="stagger" className="bz-noscroll -mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-2 @3xl:mx-0 @3xl:grid @3xl:grid-cols-3 @3xl:overflow-visible @3xl:px-0">
        {r.items.slice(0, 3).map((x, i) => <div key={i} className="min-w-[84%] snap-start @md:min-w-[62%] @3xl:min-w-0"><ReviewCard x={x} /></div>)}
      </div>
      <p className="bz-faint mt-4 text-xs">Reviews and ratings from Google.</p>
    </Wrap>
  )
}

export function HoursList() {
  const s = useSite()
  const today = (new Date(Date.now() + (new Date().getTimezoneOffset() + 330) * 60_000).getDay() + 6) % 7
  if (!s.c.hours) return null
  return (
    <dl className="grid gap-1 text-sm">
      {s.c.hours.map((d, i) => (
        <div key={i} className="flex justify-between gap-4 rounded-lg px-2 py-1" style={i === today ? { background: 'var(--bz-soft)', fontWeight: 700 } : undefined}>
          <dt className={i === today ? '' : 'bz-muted'}>{DAY_NAMES[i]}</dt>
          <dd>{d.closed ? 'Closed' : d.open === d.close ? 'Open 24 hours' : `${fmtTime(d.open)} – ${fmtTime(d.close)}`}</dd>
        </div>
      ))}
    </dl>
  )
}
export function MapCard({ className }: { className?: string }) {
  const s = useSite()
  const q = encodeURIComponent([s.name, s.address].filter(Boolean).join(', '))
  if (!s.address) return null
  return (
    <div data-a="scale" className={`bz-card min-h-[320px] overflow-hidden ${className ?? ''}`}>
      <iframe title={`Map to ${s.name}`} src={`https://maps.google.com/maps?q=${q}&z=15&output=embed`} loading="lazy" referrerPolicy="no-referrer-when-downgrade" className="h-full min-h-[320px] w-full border-0" style={{ filter: s.t.mode === 'dark' ? 'invert(0.9) hue-rotate(180deg) saturate(0.7)' : undefined }} />
    </div>
  )
}
export const directionsUrl = (s: SiteCtx) => s.c.contact.mapsUrl || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([s.name, s.address].filter(Boolean).join(', '))}`

function Visit() {
  const s = useSite()
  const { title, sub } = T(s, 'visit', 'Come say hello')
  return (
    <Wrap className="pt-20 @3xl:pt-28">
      <SectionHead kicker="Visit us" title={title} sub={sub} more={s.pages.includes('contact') ? { to: 'contact', label: 'Contact & hours' } : undefined} />
      <div className="grid gap-4 @4xl:grid-cols-[1fr_1.25fr]">
        <div data-a="up" className="bz-card space-y-6 p-6">
          {s.address && (
            <div className="flex gap-3">
              <MapPin size={20} className="mt-0.5 shrink-0" style={{ color: 'var(--bz-p)' }} />
              <div><div className="font-bold">Address</div><p className="bz-muted mt-1 text-sm">{s.address}</p><a href={directionsUrl(s)} target="_blank" rel="noreferrer" className="bz-arrow mt-2 inline-flex items-center gap-1.5 text-sm font-bold" style={{ color: 'var(--bz-p)' }}><Navigation size={14} /> Get directions</a></div>
            </div>
          )}
          {s.c.hours && (
            <div className="flex gap-3">
              <Clock size={20} className="mt-0.5 shrink-0" style={{ color: 'var(--bz-p)' }} />
              <div className="flex-1"><div className="mb-2 font-bold">Opening hours</div><HoursList /></div>
            </div>
          )}
          {s.phone && <a href={telHref(s.phone)} className="bz-btn bz-btn-p h-11 px-4 text-sm"><Phone size={16} /> {s.phone}</a>}
        </div>
        <MapCard />
      </div>
    </Wrap>
  )
}

function CtaBanner() {
  const s = useSite()
  const cta = s.c.home.cta
  if (!s.data.menu.length) return null
  const title = cta.title || (s.canOrder ? 'Hungry already?' : 'Come hungry, leave happy')
  const text = cta.text || (s.canOrder ? `Order online from ${s.name}. Pay securely and we start cooking right away.` : `See everything we cook at ${s.name}.`)
  return (
    <Wrap className="pt-20 @3xl:pt-28">
      <div data-a="scale" className="relative overflow-hidden px-6 py-12 text-center @3xl:px-12 @3xl:py-16" style={{ background: s.tpl === 'cafe' ? 'color-mix(in srgb, var(--bz-p) 26%, #0d0907)' : 'var(--bz-p)', color: s.tpl === 'cafe' ? '#fbf6ef' : 'var(--bz-p-fg)', borderRadius: 'calc(var(--bz-r) + 8px)' }}>
        <div aria-hidden className="absolute -top-20 -left-16 size-64 rounded-full opacity-25 blur-2xl" style={{ background: 'var(--bz-a)' }} />
        <div aria-hidden className="absolute -right-16 -bottom-20 size-64 rounded-full opacity-25 blur-2xl" style={{ background: 'var(--bz-a)' }} />
        <Words as="h2" text={title} className={`bz-h relative block text-[clamp(2rem,6cqw,3.6rem)] font-bold ${s.tpl === 'bold' ? 'uppercase' : ''}`} />
        <p data-a="up" className="relative mx-auto mt-3 max-w-xl opacity-85">{text}</p>
        <div data-a="up" className="relative mt-7 flex flex-wrap justify-center gap-3">
          <PageLink data-h="magnet" to="menu" className="bz-btn bz-arrow h-13 px-7 text-base" style={{ background: s.tpl === 'cafe' ? 'var(--bz-a)' : 'var(--bz-p-fg)', color: s.tpl === 'cafe' ? 'var(--bz-a-fg)' : 'var(--bz-p)' }}>{cta.button || (s.canOrder ? 'Order now' : 'See the menu')} <ArrowRight size={18} /></PageLink>
          {s.phone && <a data-h="magnet" href={telHref(s.phone)} className="bz-btn bz-btn-glass h-13 px-6 text-base"><Phone size={17} /> {s.phone}</a>}
        </div>
      </div>
    </Wrap>
  )
}

/** The scrolling band of category names used by the bold template. */
function Marquee() {
  const s = useSite()
  const names = (s.cats.length ? s.cats.map((g) => g.cat.name) : [s.name]).slice(0, 8)
  const row = [...names, ...names, ...names]
  return (
    <div aria-hidden className="overflow-hidden py-4" style={{ background: 'var(--bz-fg)', color: 'var(--bz-bg)' }}>
      <div className="bz-marquee" style={{ ['--bz-marquee-s' as string]: `${Math.max(20, names.length * 5)}s` }}>
        {[0, 1].map((k) => (
          <div key={k} className="flex shrink-0 items-center">
            {row.map((n, i) => <span key={i} className="bz-h flex items-center gap-6 px-6 text-2xl font-extrabold whitespace-nowrap uppercase @3xl:text-3xl">{n} <span style={{ color: 'var(--bz-a)' }}>✦</span></span>)}
          </div>
        ))}
      </div>
    </div>
  )
}

const BLOCKS: Record<HomeBlock, () => ReactNode> = { highlights: Highlights, categories: Categories, featured: Featured, promos: Promos, about: About, stats: Stats, gallery: Gallery, reviews: ReviewsBlock, visit: Visit, cta: CtaBanner }

export default function HomePage() {
  const s = useSite()
  const order = s.c.home.order.filter((k) => s.c.home.blocks[k].on)
  return (
    <>
      <Hero />
      {s.tpl === 'bold' && <Marquee />}
      {order.map((k) => {
        const B = BLOCKS[k]
        return <section key={k} id={`bz-${k}`} className="scroll-mt-20"><B /></section>
      })}
    </>
  )
}
