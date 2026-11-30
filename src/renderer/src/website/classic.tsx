import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowRight, ArrowLeft, Search, ShoppingBag, Menu as MenuIcon, X, Plus, Leaf, Phone, Mail, MapPin, Clock, Navigation, Bike, Store,
  ShieldCheck, Star, Send, Check, Home as HomeIcon, BookOpen, MessageSquare, Utensils, Quote, Sparkles, ChevronRight
} from 'lucide-react'
import { type SiteItem, type ClassicPoint, inr } from './types'
import { useSite, PageLink, pageLabel, telHref, waHref, type PageId, type SiteCtx, type CatInfo } from './ctx'
import { Words, lockScroll, scrollToTarget } from './motion'
import { Dish, Icon, Stars } from './blocks'
import { highlightsOf, statsOf, HoursList, MapCard, directionsUrl, ReviewCard } from './home'
import { Instagram, Facebook, Youtube, WhatsApp, GoogleG } from './icons'
import { BoldBanner } from './bold'
import { MarketBanner } from './market'
import { CafeBanner } from './cafe'

// The Classic template: a soft, rounded, fresh-market look. A big hero card with the restaurant's dishes, four
// centre sections, a sidebar menu, and its own Shop, Our story and Contact pages. Every text and photo can be
// changed in More tools › Website › Content; anything left empty is filled from the restaurant's real menu,
// photos, hours, reviews and contact details.

export const fromPrice = (m: SiteItem) => (m.variants.length ? Math.min(...m.variants.map((v) => v.price)) : m.price)
export const tint = (hue: number, l = 92) => `hsl(${hue} 80% ${l}%)`
export const W = 'mx-auto max-w-7xl px-4 @3xl:px-6'

/** "Good food. Good mood." → the part after the first full stop (or a new line) is drawn in the accent colour. */
export function TwoTone({ text, className, as = 'h2' }: { text: string; className?: string; as?: 'h1' | 'h2' }) {
  const m = text.match(/^(.+?[.!?])\s+(.+)$/s) ?? text.match(/^(.+?)\n(.+)$/s)
  const Tag = as
  if (!m) return <Words as={as} text={text} className={`bz-h block ${className ?? ''}`} />
  return (
    <Tag className={`bz-h block ${className ?? ''}`} aria-label={text}>
      <Words text={m[1]} className="block" />
      <Words text={m[2]} className="bz-cl-accent block italic" />
    </Tag>
  )
}

export function Kicker({ children, light }: { children: ReactNode; light?: boolean }) {
  return (
    <div data-a="up" className="mb-3 inline-flex items-center gap-2 text-[12px] font-bold tracking-[0.16em] uppercase" style={{ color: light ? 'inherit' : 'var(--bz-p)' }}>
      <Leaf size={14} style={{ color: 'var(--bz-a)' }} /> {children}
    </div>
  )
}

/** The real things that make this place worth ordering from, as small icon points. */
export const points = (s: SiteCtx) => highlightsOf(s)

// ------------------------------------------------------------------ content with real-data defaults

export function classicText(s: SiteCtx) {
  const k = s.c.classic
  const h = s.c.home.hero
  const cuisines = s.data.restaurant.cuisines ?? []
  const firstOffer = s.c.offers[0]
  const special = s.data.menu.find((m) => m.id === k.s4.special) ?? s.featured.find((m) => m.image) ?? s.featured[0]
  const pics = [...s.gallery, ...s.data.menu.filter((m) => m.image).map((m) => m.image)]
  return {
    hero: {
      kicker: h.kicker || (cuisines.length ? cuisines.slice(0, 3).join(' · ') : 'Fresh from our kitchen'),
      title: h.title || (s.tpl !== 'classic' && s.c.tagline ? s.c.tagline : s.c.tagline ? `${s.name}. ${s.c.tagline}` : `${s.name}. Made fresh, every day.`),
      text: h.text || (s.c.tagline && !h.title ? firstSentence(s.c.about) : s.c.tagline || firstSentence(s.c.about)) || `Discover the dishes our guests love${s.canOrder ? ', and order online in a few taps' : ''}.`,
      cta: h.cta || (s.canOrder ? 'Order now' : 'See the menu'),
      badge: h.badge || (s.minPrice ? `From ${inr(s.minPrice)}` : ''),
      image: h.image || s.heroImg,
      offerTitle: k.offer.title || (firstOffer?.title ?? ''),
      offerText: k.offer.text || (firstOffer ? [firstOffer.text, firstOffer.code && `Code ${firstOffer.code}`].filter(Boolean).join(' · ') : ''),
      offerImage: k.offer.image || firstOffer?.image || ''
    },
    s1: {
      kicker: k.s1.kicker || 'Bestsellers',
      title: k.s1.title || s.c.home.blocks.featured.title || 'Our most loved dishes',
      text: k.s1.text || s.c.home.blocks.featured.sub || `Handpicked favourites from ${s.name}, loved by our guests.`,
      button: k.s1.button || (s.canOrder ? 'Order online' : 'View full menu')
    },
    s2: {
      kicker: k.s2.kicker || 'Explore the menu',
      title: k.s2.title || 'Something for every craving.',
      text: k.s2.text || `${s.data.menu.length} dishes across ${s.cats.length} categories${s.minPrice ? `, from ${inr(s.minPrice)}` : ''}.`,
      tags: k.s2.tags.filter(Boolean).length ? k.s2.tags.filter(Boolean) : s.cats.slice(0, 4).map((g) => g.cat.name)
    },
    s3: {
      kicker: k.s3.kicker || 'About us',
      title: k.s3.title || (s.data.restaurant.city ? `Cooked with love. Served in ${s.data.restaurant.city}.` : 'Cooked with love. Served with a smile.'),
      text: k.s3.text || s.c.about || s.c.tagline || `At ${s.name}, every dish is cooked fresh in our own kitchen, with ingredients we would serve our own family.`,
      image: k.s3.image || s.gallery[0] || s.c.cover || pics[1] || pics[0] || '',
      badge: k.s3.badge || (s.reviews ? `${s.reviews.rating.toFixed(1)} stars from ${s.reviews.total.toLocaleString('en-IN')} Google reviews` : 'Cooked fresh when you order'),
      button: k.s3.button || 'Read our story',
      points: k.s3.points.filter(Boolean).length ? k.s3.points.filter(Boolean) : points(s).map((p) => p.title).slice(0, 4)
    },
    s4: {
      kicker: k.s4.kicker || (special ? 'Our special' : 'Every bite'),
      title: k.s4.title || 'Pure flavour. Every bite.',
      text: k.s4.text || (special?.description ? special.description : `Fresh ingredients, careful cooking and recipes we are proud of. That is what goes into every plate at ${s.name}.`),
      image: k.s4.image || s.gallery[1] || s.c.cover || special?.image || s.heroImg || '',
      special
    },
    banner: {
      title: k.banner.title || s.c.home.cta.title || (s.canOrder ? 'Hungry? Order in a few taps.' : 'Come hungry. Leave happy.'),
      text: k.banner.text || s.c.home.cta.text || (s.canOrder ? 'Choose your favourites, pay securely online, and we start cooking right away.' : `Visit ${s.name} today${s.hours.label ? ` · ${s.hours.label}` : ''}.`),
      button: k.banner.button || s.c.home.cta.button || (s.canOrder ? 'Order now' : 'See the menu'),
      image: k.banner.image || s.gallery[2] || ''
    }
  }
}
export const firstSentence = (t: string) => (t.trim().match(/^[^.!?]*[.!?]?/)?.[0] ?? '').slice(0, 200)

// ------------------------------------------------------------------ dish card

export function ClassicCard({ m, wide }: { m: SiteItem; wide?: boolean }) {
  const s = useSite()
  const qty = s.qtyOf(m.id)
  const cat = s.data.categories.find((c) => c.id === m.category)?.name ?? ''
  const sub = m.variants[0]?.name ? `${cat}${cat ? ' · ' : ''}${m.variants.length} sizes` : cat
  return (
    <div className={`bz-cl-card bz-lift group flex flex-col ${wide ? '' : 'text-center'}`}>
      <div className="bz-zoom relative aspect-[5/4] overflow-hidden" style={{ background: tint(m.hue), borderRadius: 'calc(var(--bz-r) - 4px)' }}>
        <Dish m={m} big={64} contain={!m.image} />
        <span className="absolute top-2.5 left-2.5 flex items-center gap-1.5 rounded-full bg-white/90 px-2.5 py-1 text-[10.5px] font-bold text-neutral-800 shadow-sm backdrop-blur">
          <span className="bz-veg" data-veg={m.veg} /> {m.tag || (m.veg ? 'Veg' : 'Non-veg')}
        </span>
      </div>
      <div className="flex flex-1 flex-col px-2 pt-3.5 pb-1">
        <div className="text-[1.02rem] leading-snug font-bold">{m.name}</div>
        <div className="bz-muted mt-0.5 line-clamp-1 text-[13px]">{m.description || sub}</div>
        <div className="mt-auto flex items-center justify-between gap-2 pt-3">
          <span className="text-[1.15rem] font-extrabold">{m.variants.length ? <span className="bz-faint mr-1 text-[11px] font-semibold">from</span> : null}{inr(fromPrice(m))}</span>
          {s.canOrder ? (
            <button onClick={() => s.add(m)} aria-label={`Add ${m.name}`} className="relative grid size-10 place-items-center rounded-full transition active:scale-90" style={qty ? { background: 'var(--bz-p)', color: 'var(--bz-p-fg)' } : { boxShadow: 'inset 0 0 0 1.5px var(--bz-fg)' }}>
              {qty ? <span className="text-sm font-bold">{qty}</span> : <Plus size={18} />}
            </button>
          ) : (
            <PageLink to="menu" q={m.name} aria-label={`See ${m.name}`} className="grid size-10 place-items-center rounded-full" style={{ boxShadow: 'inset 0 0 0 1.5px var(--bz-line)' }}><ChevronRight size={18} /></PageLink>
          )}
        </div>
      </div>
    </div>
  )
}

export function CatCard({ g }: { g: CatInfo }) {
  const s = useSite()
  const from = Math.min(...g.items.map(fromPrice).filter((p) => p > 0))
  const hue = g.sample?.hue ?? 30
  return (
    <PageLink to="menu" cat={g.cat.id} className="bz-cl-card bz-lift group flex w-full flex-col text-center">
      <div className="bz-zoom relative aspect-[5/4] overflow-hidden" style={{ background: tint(hue), borderRadius: 'calc(var(--bz-r) - 4px)' }}>
        {g.image ? <img src={g.image} alt="" loading="lazy" className="h-full w-full object-cover" /> : <div data-inner className="grid h-full place-items-center text-6xl">{g.cat.emoji || g.sample?.emoji || '🍽️'}</div>}
        <span className="absolute top-2.5 left-2.5 rounded-full bg-white/90 px-2.5 py-1 text-[10.5px] font-bold text-neutral-800 shadow-sm">{g.items.length} dish{g.items.length > 1 ? 'es' : ''}</span>
      </div>
      <div className="px-2 pt-3.5 pb-1">
        <div className="text-[1.02rem] font-bold">{g.cat.name}</div>
        <div className="mt-2 flex items-center justify-between">
          <span className="text-[1.05rem] font-extrabold">{Number.isFinite(from) ? <><span className="bz-faint mr-1 text-[11px] font-semibold">from</span>{inr(from)}</> : ''}</span>
          <span className="grid size-10 place-items-center rounded-full transition group-hover:translate-x-0.5" style={{ boxShadow: 'inset 0 0 0 1.5px var(--bz-fg)' }}><ArrowRight size={17} /></span>
        </div>
      </div>
      <span className="sr-only">{s.name}</span>
    </PageLink>
  )
}

/** A row that scrolls sideways, with round arrow buttons on wide screens. */
export function Rail({ children, label, itemClass, arrows = 'side' }: { children: ReactNode[]; label: string; itemClass: string; arrows?: 'side' | 'top' | 'none' }) {
  const ref = useRef<HTMLDivElement>(null)
  const [edge, setEdge] = useState({ start: true, end: false })
  const by = (d: number) => {
    const el = ref.current
    if (el) el.scrollBy({ left: d * Math.max(260, el.clientWidth * 0.8), behavior: 'smooth' })
  }
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const on = () => setEdge({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth > el.scrollWidth - 8 })
    on()
    el.addEventListener('scroll', on, { passive: true })
    return () => el.removeEventListener('scroll', on)
  }, [children.length])
  const btn = (d: -1 | 1, cls: string) => (
    <button onClick={() => by(d)} disabled={d < 0 ? edge.start : edge.end} aria-label={d < 0 ? `Previous ${label}` : `Next ${label}`} className={`bz-cl-arrow grid size-12 place-items-center rounded-full transition disabled:opacity-0 ${cls}`}>
      {d < 0 ? <ArrowLeft size={19} /> : <ArrowRight size={19} />}
    </button>
  )
  return (
    <div className="relative">
      {arrows === 'top' && <div className="mb-4 hidden justify-end gap-2 @3xl:flex">{btn(-1, '')}{btn(1, '')}</div>}
      <div ref={ref} data-lenis-prevent-wheel className="bz-noscroll -mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pt-1 pb-4 @3xl:mx-0 @3xl:px-0" aria-label={label}>
        {children.map((c, i) => <div key={i} className={`shrink-0 snap-start ${itemClass}`}>{c}</div>)}
      </div>
      {arrows === 'side' && (
        <>
          <div className="absolute top-1/2 -left-5 hidden -translate-y-1/2 @3xl:block">{btn(-1, '')}</div>
          <div className="absolute top-1/2 -right-5 hidden -translate-y-1/2 @3xl:block">{btn(1, '')}</div>
        </>
      )}
    </div>
  )
}

export function MainCta({ label, light }: { label: string; light?: boolean }) {
  const s = useSite()
  return (
    <PageLink data-h="magnet" to="menu" className="bz-cl-cta group" style={light ? { background: 'var(--bz-a)', color: 'var(--bz-a-fg)' } : undefined}>
      <span className="pl-6">{label}</span>
      <span className="grid size-11 place-items-center rounded-full bg-white text-neutral-900 transition group-hover:rotate-[-12deg]">{s.canOrder ? <ShoppingBag size={18} /> : <Utensils size={18} />}</span>
    </PageLink>
  )
}

// ------------------------------------------------------------------ hero

function RoundBadge({ text }: { text: string }) {
  const t = `${text} · ${text} · `.toUpperCase()
  return (
    <div className="relative grid size-28 place-items-center rounded-full shadow-xl @3xl:size-32" style={{ background: 'var(--bz-p)', color: 'var(--bz-p-fg)' }}>
      <svg viewBox="0 0 100 100" className="bz-spin absolute inset-0 size-full" aria-hidden>
        <defs><path id="bz-cl-circle" d="M50,50 m-37,0 a37,37 0 1,1 74,0 a37,37 0 1,1 -74,0" /></defs>
        <text fontSize="8.6" fontWeight="700" letterSpacing="1.6" fill="currentColor"><textPath href="#bz-cl-circle">{t}</textPath></text>
      </svg>
      <Leaf size={26} />
    </div>
  )
}

function Hero() {
  const s = useSite()
  const x = classicText(s).hero
  const pts = points(s).slice(0, 3)
  const art = s.featured.filter((m) => m.image).slice(0, 3)
  return (
    <section className={`${W} pt-4 @3xl:pt-6`}>
      <div className="bz-cl-hero relative overflow-hidden">
        <div aria-hidden className="bz-cl-dots absolute inset-0 opacity-60" />
        <div className="relative grid items-center gap-8 px-5 pt-10 pb-8 @3xl:px-12 @3xl:pt-14 @5xl:grid-cols-[1.05fr_1fr] @5xl:gap-6">
          <div data-a="intro" className="min-w-0">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/80 px-3.5 py-1.5 text-[12px] font-bold tracking-wide shadow-sm backdrop-blur" style={{ color: 'var(--bz-p)' }}>
              <Leaf size={14} style={{ color: 'var(--bz-a)' }} /> {x.kicker}
            </span>
            <TwoTone as="h1" text={x.title} className="mt-5 text-[clamp(2.6rem,7.2cqw,5.2rem)] leading-[1.02] font-bold tracking-tight" />
            {x.text && <p className="bz-muted mt-5 max-w-xl text-[clamp(1rem,1.9cqw,1.15rem)]">{x.text}</p>}
            <div className="mt-7 flex flex-wrap items-center gap-3">
              {s.data.menu.length > 0 && <MainCta label={x.cta} />}
              {s.pages.includes('story') ? (
                <PageLink to="story" className="bz-btn bz-btn-o h-[3.4rem] bg-white/60 px-6">Our story</PageLink>
              ) : s.phone ? (
                <a href={telHref(s.phone)} className="bz-btn bz-btn-o h-[3.4rem] bg-white/60 px-6"><Phone size={16} /> Call us</a>
              ) : null}
            </div>
            <div className="mt-8 grid max-w-xl grid-cols-1 gap-3 @md:grid-cols-3">
              {pts.map((p, i) => (
                <div key={i} className="flex items-center gap-2.5">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white shadow-sm" style={{ color: 'var(--bz-p)' }}><Icon k={p.icon} size={17} /></span>
                  <span className="min-w-0"><span className="block truncate text-[13px] font-bold">{p.title}</span><span className="bz-muted block truncate text-[11.5px]">{p.text}</span></span>
                </div>
              ))}
            </div>
          </div>

          <div data-a="scale" className="relative mx-auto w-full max-w-[560px]">
            {x.image ? (
              <div className="bz-cl-blob relative aspect-square overflow-hidden shadow-2xl">
                <img data-a="parallax" data-speed="1.15" src={x.image} alt={s.name} className="h-[110%] w-full object-cover" />
              </div>
            ) : (
              <div className="grid aspect-square grid-cols-2 gap-3">
                {(art.length ? art : s.featured.slice(0, 3)).map((m, i) => (
                  <div key={m.id} className={`overflow-hidden shadow-xl ${i === 0 ? 'row-span-2' : ''}`} style={{ borderRadius: 'calc(var(--bz-r) * 1.4)', background: tint(m.hue) }}><Dish m={m} big={90} contain={!m.image} /></div>
                ))}
              </div>
            )}
            {x.badge && <div className="absolute -top-3 -left-2 @3xl:-left-6"><RoundBadge text={x.badge} /></div>}
            {x.offerTitle && (
              <div className="bz-float absolute right-0 bottom-[18%] flex max-w-[260px] items-center gap-3 rounded-full bg-white py-2 pr-5 pl-2 text-neutral-900 shadow-2xl @3xl:-right-6">
                <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-full" style={{ background: 'var(--bz-soft-a)' }}>
                  {x.offerImage ? <img src={x.offerImage} alt="" className="size-full object-cover" /> : <Sparkles size={20} style={{ color: 'var(--bz-a)' }} />}
                </span>
                <span className="min-w-0"><span className="block text-[15px] leading-tight font-extrabold" style={{ color: 'var(--bz-a)' }}>{x.offerTitle}</span>{x.offerText && <span className="line-clamp-2 block text-[11.5px] leading-snug font-semibold text-neutral-600">{x.offerText}</span>}</span>
              </div>
            )}
            {s.reviews && (
              <div className="absolute bottom-2 left-2 flex items-center gap-2 rounded-2xl bg-white px-3.5 py-2.5 text-neutral-900 shadow-xl @3xl:-left-4">
                <GoogleG size={20} />
                <span><span className="block text-sm leading-none font-extrabold">{s.reviews.rating.toFixed(1)} <Star size={12} className="inline -translate-y-px" fill="#f5b301" strokeWidth={0} /></span><span className="text-[11px] text-neutral-500">{s.reviews.total.toLocaleString('en-IN')} reviews</span></span>
              </div>
            )}
          </div>
        </div>

        {s.cats.length > 0 && (
          <div className="relative px-5 pb-8 @3xl:px-12 @3xl:pb-12">
            <div className="mb-4 flex items-end justify-between gap-3">
              <div className="text-lg font-bold">Shop by category</div>
              <PageLink to="menu" className="bz-arrow flex items-center gap-1 text-sm font-bold" style={{ color: 'var(--bz-p)' }}>See all <ArrowRight size={15} /></PageLink>
            </div>
            <Rail label="categories" itemClass="w-[58%] @md:w-[40%] @3xl:w-[calc((100%-3rem)/4)]">
              {s.cats.map((g) => <CatCard key={g.cat.id} g={g} />)}
            </Rail>
          </div>
        )}
      </div>
    </section>
  )
}

// ------------------------------------------------------------------ centre 1: bestsellers + why us

function Bestsellers() {
  const s = useSite()
  const x = classicText(s).s1
  const list = s.featured.slice(0, 8)
  if (!s.c.classic.s1.on || !list.length) return null
  return (
    <section id="bz-bestsellers" className="pt-20 @3xl:pt-28">
      <div className={`${W} grid items-start gap-8 @5xl:grid-cols-[300px_minmax(0,1fr)]`}>
        <div className="@5xl:sticky @5xl:top-28">
          <Kicker>{x.kicker}</Kicker>
          <TwoTone text={x.title} className="text-[clamp(2rem,4.6cqw,3rem)] leading-[1.05] font-bold" />
          <p data-a="up" className="bz-muted mt-4">{x.text}</p>
          <div data-a="up" className="mt-6"><PageLink data-h="magnet" to="menu" className="bz-btn bz-btn-p bz-arrow h-12 px-6">{x.button} <ArrowRight size={17} /></PageLink></div>
        </div>
        <div data-a="stagger" className="grid grid-cols-2 gap-3 @3xl:gap-4 @4xl:grid-cols-3 @6xl:grid-cols-4">
          {list.map((m) => <ClassicCard key={m.id} m={m} />)}
        </div>
      </div>
      <div className={`${W} mt-14`}>
        <div data-a="stagger" className="bz-cl-band grid gap-6 px-6 py-7 @md:grid-cols-2 @4xl:grid-cols-4 @3xl:px-10">
          {points(s).map((p, i) => (
            <div key={i} className="flex items-start gap-3.5">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white shadow-sm" style={{ color: 'var(--bz-p)' }}><Icon k={p.icon} size={21} /></span>
              <span><span className="block font-bold">{p.title}</span><span className="bz-muted mt-0.5 block text-[13.5px] leading-snug">{p.text}</span></span>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

// ------------------------------------------------------------------ centre 2: big headline + carousel

export function Showcase() {
  const s = useSite()
  const x = classicText(s).s2
  const k = s.c.classic.s2
  if (!k.on || !s.data.menu.length) return null
  const offer = s.c.offers[0]
  const dishes = (s.featured.length >= 6 ? s.featured : [...s.featured, ...s.data.menu.filter((m) => !s.featured.includes(m))]).slice(0, 10)
  const tiles: ReactNode[] =
    k.source === 'categories'
      ? s.cats.map((g) => (
          <PageLink key={g.cat.id} to="menu" cat={g.cat.id} className="bz-cl-tile group">
            {g.image ? <img src={g.image} alt="" loading="lazy" className="absolute inset-0 size-full object-cover transition duration-700 group-hover:scale-105" /> : <div className="absolute inset-0 grid place-items-center text-8xl" style={{ background: tint(g.sample?.hue ?? 30, 86) }}>{g.cat.emoji || g.sample?.emoji}</div>}
            <span className="bz-cl-tile-shade" />
            <span className="absolute inset-x-5 bottom-5 text-white"><span className="bz-h block text-2xl font-bold">{g.cat.name}</span><span className="text-sm opacity-85">{g.items.length} dishes</span></span>
          </PageLink>
        ))
      : dishes.map((m) => <DishTile key={m.id} m={m} />)
  if (offer) {
    tiles.splice(Math.min(1, tiles.length), 0, (
      <div key="offer" className="bz-cl-tile flex flex-col justify-between p-6" style={{ background: 'color-mix(in srgb, var(--bz-p) 70%, #000)', color: '#fff' }}>
        <span className="w-fit rounded-full px-3 py-1 text-[11px] font-extrabold tracking-wider uppercase" style={{ background: 'var(--bz-a)', color: 'var(--bz-a-fg)' }}>Offer</span>
        <div>
          <div className="bz-h text-[2rem] leading-[1.05] font-bold uppercase">{offer.title}</div>
          {offer.text && <p className="mt-3 text-sm opacity-85">{offer.text}</p>}
          {offer.code && <div className="mt-4 inline-flex rounded-xl border border-dashed border-white/50 px-3 py-1.5 font-mono text-sm font-bold tracking-widest">{offer.code}</div>}
        </div>
        <PageLink to="menu" className="bz-arrow inline-flex items-center gap-1.5 text-sm font-bold" style={{ color: 'var(--bz-a)' }}>{offer.cta || 'Order now'} <ArrowRight size={15} /></PageLink>
      </div>
    ))
  }
  const words = x.title
  const tags = x.tags
  return (
    <section className="pt-20 @3xl:pt-28">
      <div className={`${W} relative text-center`}>
        <Kicker>{x.kicker}</Kicker>
        <div className="relative mx-auto max-w-5xl">
          <Words as="h2" text={words} className="bz-h bz-cl-giant block font-black uppercase" />
          {tags.map((t, i) => (
            <span key={t + i} data-a="scale" className="bz-cl-tag absolute hidden @3xl:inline-flex" style={TAG_SPOTS[i % TAG_SPOTS.length]}>{t}</span>
          ))}
        </div>
        <p data-a="up" className="bz-muted mx-auto mt-4 max-w-xl">{x.text}</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2 @3xl:hidden">{tags.map((t) => <span key={t} className="bz-cl-tag">{t}</span>)}</div>
      </div>
      <div className={`${W} mt-10`}>
        <Rail label="dishes" arrows="top" itemClass="w-[78%] @md:w-[46%] @4xl:w-[calc((100%-2rem)/3)] @6xl:w-[calc((100%-3rem)/4)]">{tiles}</Rail>
      </div>
      <Mood />
    </section>
  )
}
const TAG_SPOTS: CSSProperties[] = [
  { left: '6%', top: '-14px', rotate: '-8deg', background: 'var(--bz-p)', color: 'var(--bz-p-fg)' },
  { right: '4%', top: '-6px', rotate: '7deg', background: 'var(--bz-a)', color: 'var(--bz-a-fg)' },
  { left: '18%', bottom: '-18px', rotate: '5deg' },
  { right: '16%', bottom: '-20px', rotate: '-6deg' }
]

export function DishTile({ m }: { m: SiteItem }) {
  const s = useSite()
  const qty = s.qtyOf(m.id)
  return (
    <div className="bz-cl-tile group" style={{ background: tint(m.hue, 86) }}>
      {m.image ? <img src={m.image} alt={m.name} loading="lazy" className="absolute inset-0 size-full object-cover transition duration-700 group-hover:scale-105" /> : <div className="absolute inset-0 grid place-items-center pb-16 text-[7rem]">{m.emoji}</div>}
      <span className="bz-cl-tile-shade" />
      {m.tag && <span className="absolute top-4 left-4 rounded-full bg-white px-3 py-1 text-[11px] font-extrabold tracking-wide text-neutral-900 uppercase">{m.tag}</span>}
      <div className="absolute inset-x-4 bottom-4 flex items-end justify-between gap-3 text-white">
        <div className="min-w-0">
          <div className="bz-h text-[1.45rem] leading-tight font-bold">{m.name}</div>
          <div className="mt-1 text-lg font-extrabold">{inr(fromPrice(m))}</div>
        </div>
        {s.canOrder && (
          <button onClick={() => s.add(m)} aria-label={`Add ${m.name}`} className="grid size-12 shrink-0 place-items-center rounded-full bg-white text-neutral-900 shadow-lg transition active:scale-90">
            {qty ? <span className="text-sm font-extrabold">{qty}</span> : <Plus size={20} />}
          </button>
        )}
      </div>
    </div>
  )
}

/** Rating and category chips under the carousel. */
function Mood() {
  const s = useSite()
  const st = statsOf(s)
  return (
    <div className={`${W} mt-8`}>
      <div data-a="up" className="bz-cl-mood grid items-center gap-6 px-6 py-7 @4xl:grid-cols-[auto_1px_minmax(0,1fr)] @3xl:px-10">
        {s.reviews ? (
          <div className="flex items-center gap-4">
            <div className="bz-h text-5xl font-black"><span data-a="count" data-to={s.reviews.rating} data-dec={1}>{s.reviews.rating.toFixed(1)}</span></div>
            <div><Stars value={s.reviews.rating} size={16} /><div className="bz-muted mt-1 text-sm">Based on {s.reviews.total.toLocaleString('en-IN')} Google reviews</div></div>
          </div>
        ) : (
          <div className="flex gap-8">
            {st.slice(0, 2).map((x) => <div key={x.label}><div className="bz-h text-4xl font-black">{x.value}</div><div className="bz-muted text-sm">{x.label}</div></div>)}
          </div>
        )}
        <span className="hidden h-14 w-px @4xl:block" style={{ background: 'var(--bz-line)' }} />
        <div className="flex flex-wrap gap-2">
          {s.cats.slice(0, 8).map((g) => <PageLink key={g.cat.id} to="menu" cat={g.cat.id} className="rounded-full px-4 py-2 text-[13px] font-bold tracking-wide uppercase transition hover:-translate-y-0.5" style={{ boxShadow: 'inset 0 0 0 1.5px var(--bz-fg)' }}>{g.cat.name}</PageLink>)}
        </div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ centre 3: about / what we believe

function Believe() {
  const s = useSite()
  const x = classicText(s).s3
  if (!s.c.classic.s3.on) return null
  return (
    <section className="pt-20 @3xl:pt-28">
      <div className={`${W} grid items-center gap-10 @4xl:grid-cols-2 @5xl:gap-16`}>
        <div className="@4xl:order-1">
          <Kicker>{x.kicker}</Kicker>
          <TwoTone text={x.title} className="text-[clamp(2rem,5cqw,3.4rem)] leading-[1.05] font-bold" />
          <p data-a="up" className="bz-muted mt-5 text-[1.03rem] leading-relaxed whitespace-pre-line">{x.text.length > 520 ? `${x.text.slice(0, 500).trim()}…` : x.text}</p>
          {x.points.length > 0 && (
            <ul data-a="stagger" className="mt-6 grid gap-3 @md:grid-cols-2">
              {x.points.map((p) => <li key={p} className="flex items-center gap-2.5 font-semibold"><span className="grid size-6 shrink-0 place-items-center rounded-full" style={{ background: 'var(--bz-p)', color: 'var(--bz-p-fg)' }}><Check size={14} strokeWidth={3} /></span>{p}</li>)}
            </ul>
          )}
          <div data-a="up" className="mt-8">
            {s.pages.includes('story') ? <PageLink to="story" className="bz-btn bz-btn-p bz-arrow h-12 px-6">{x.button} <ArrowRight size={17} /></PageLink> : <PageLink to="menu" className="bz-btn bz-btn-p bz-arrow h-12 px-6">See the menu <ArrowRight size={17} /></PageLink>}
          </div>
        </div>
        <div data-a="img" className="relative">
          {x.image ? (
            <div className="overflow-hidden shadow-2xl" style={{ borderRadius: 'calc(var(--bz-r) * 1.6)' }}><img data-a="parallax" src={x.image} alt={s.name} loading="lazy" className="aspect-[5/4] w-full scale-110 object-cover" /></div>
          ) : (
            <div className="grid aspect-[5/4] grid-cols-3 gap-3">
              {s.featured.slice(0, 6).map((m) => <div key={m.id} className="overflow-hidden" style={{ borderRadius: 'var(--bz-r)', background: tint(m.hue) }}><Dish m={m} big={50} contain={!m.image} /></div>)}
            </div>
          )}
          {x.badge && (
            <div className="absolute right-4 -bottom-5 flex max-w-[300px] items-center gap-3 rounded-2xl px-4 py-3 text-white shadow-2xl @3xl:-right-4" style={{ background: 'color-mix(in srgb, var(--bz-p) 75%, #000)' }}>
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white/15"><Leaf size={18} /></span>
              <span className="text-[13px] leading-snug font-semibold">{x.badge}</span>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

// ------------------------------------------------------------------ centre 4: mosaic photo + special + bestsellers list

const TILES = [
  [34, 0, 30, 12], [66, 0, 26, 12],
  [18, 15, 30, 13], [50, 15, 24, 13], [76, 15, 22, 13],
  [4, 31, 22, 16], [28, 31, 46, 16], [76, 31, 20, 16],
  [0, 50, 18, 18], [20, 50, 26, 18], [48, 50, 30, 18], [80, 50, 20, 18],
  [8, 71, 22, 14], [32, 71, 26, 14], [60, 71, 22, 14],
  [24, 88, 52, 12]
]
function Mosaic({ src }: { src: string }) {
  return (
    <div data-a="stagger" className="relative aspect-square w-full" aria-hidden>
      {TILES.map(([l, t, w, h], i) => (
        <span key={i} className="absolute" style={{ left: `${l}%`, top: `${t}%`, width: `${w}%`, height: `${h}%`, borderRadius: '18px', backgroundImage: `url("${src}")`, backgroundSize: `${(100 / w) * 100}% ${(100 / h) * 100}%`, backgroundPosition: `${w === 100 ? 0 : (l / (100 - w)) * 100}% ${h === 100 ? 0 : (t / (100 - h)) * 100}%`, boxShadow: '0 10px 30px -18px rgb(0 0 0 / 0.5)' }} />
      ))}
    </div>
  )
}

export function Goodness() {
  const s = useSite()
  const x = classicText(s).s4
  if (!s.c.classic.s4.on) return null
  const sp = x.special
  const more = s.featured.filter((m) => m.id !== sp?.id).slice(0, 3)
  return (
    <section className="pt-20 @3xl:pt-28">
      <div className={`${W} grid items-center gap-10 @5xl:grid-cols-[1fr_1.35fr_1fr] @5xl:gap-8`}>
        <div className="space-y-7">
          <div>
            <Kicker>{x.kicker}</Kicker>
            <TwoTone text={x.title} className="text-[clamp(2.2rem,5cqw,3.6rem)] leading-[1.02] font-bold" />
            <div data-a="up" className="mt-6"><MainCta label={s.canOrder ? 'Explore dishes' : 'See the menu'} /></div>
          </div>
          {sp && (
            <div data-a="up" className="relative overflow-hidden shadow-xl" style={{ borderRadius: 'calc(var(--bz-r) * 1.2)', background: tint(sp.hue, 88) }}>
              <div className="aspect-[4/3]"><Dish m={sp} big={90} contain={!sp.image} /></div>
              <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2 rounded-full bg-white/95 py-1.5 pr-1.5 pl-4 text-neutral-900 shadow-lg">
                <span className="min-w-0"><span className="block truncate text-sm font-bold">{sp.name}</span><span className="text-xs font-semibold text-neutral-500">{inr(fromPrice(sp))}</span></span>
                {s.canOrder ? <button onClick={() => s.add(sp)} className="bz-btn bz-btn-p h-10 px-4 text-sm">Buy now <ArrowRight size={15} /></button> : <PageLink to="menu" q={sp.name} className="bz-btn bz-btn-p h-10 px-4 text-sm">See it <ArrowRight size={15} /></PageLink>}
              </div>
            </div>
          )}
        </div>
        <div className="mx-auto w-full max-w-[560px]">
          {x.image ? <Mosaic src={x.image} /> : <div className="grid aspect-square grid-cols-2 gap-3">{s.featured.slice(0, 4).map((m) => <div key={m.id} className="overflow-hidden" style={{ borderRadius: 'calc(var(--bz-r) * 1.2)', background: tint(m.hue) }}><Dish m={m} big={70} contain={!m.image} /></div>)}</div>}
        </div>
        <div className="space-y-7">
          <p data-a="up" className="bz-muted text-[1.02rem] leading-relaxed">{x.text}</p>
          {s.reviews && s.reviews.items[0] && (
            <div data-a="up" className="bz-cl-card p-4">
              <div className="flex items-center gap-2 text-sm font-bold"><GoogleG size={16} /> {s.reviews.rating.toFixed(1)} <Stars value={s.reviews.rating} size={12} /></div>
              <p className="mt-2 line-clamp-3 text-sm">“{s.reviews.items[0].text}”</p>
              <div className="bz-faint mt-2 text-xs font-semibold">{s.reviews.items[0].author}</div>
            </div>
          )}
          {more.length > 0 && (
            <div>
              <div data-a="up" className="bz-h mb-3 text-2xl font-bold">Best <span className="bz-cl-accent italic">selling</span></div>
              <div data-a="stagger" className="space-y-3">
                {more.map((m) => (
                  <div key={m.id} className="bz-cl-card flex items-center gap-3 p-2.5">
                    <div className="size-16 shrink-0 overflow-hidden" style={{ borderRadius: 'calc(var(--bz-r) - 8px)', background: tint(m.hue) }}><Dish m={m} big={30} contain={!m.image} /></div>
                    <div className="min-w-0 flex-1"><div className="truncate font-bold">{m.name}</div><div className="font-extrabold" style={{ color: 'var(--bz-p)' }}>{inr(fromPrice(m))}</div></div>
                    {s.canOrder && <button onClick={() => s.add(m)} aria-label={`Add ${m.name}`} className="grid size-9 shrink-0 place-items-center rounded-full" style={{ background: 'var(--bz-p)', color: 'var(--bz-p-fg)' }}><Plus size={17} /></button>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

export function ClassicHome() {
  return (
    <>
      <Hero />
      <Bestsellers />
      <Showcase />
      <Believe />
      <Goodness />
    </>
  )
}

// ------------------------------------------------------------------ navigation and sidebar

const PAGE_ICON: Record<PageId, typeof HomeIcon> = { home: HomeIcon, menu: ShoppingBag, story: BookOpen, reviews: Star, contact: MessageSquare }

export function ClassicNav() {
  const s = useSite()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const search = (e: FormEvent) => {
    e.preventDefault()
    s.go('menu', { q: q.trim() })
  }
  return (
    <>
      <header className="sticky top-0 z-30" style={{ background: 'color-mix(in srgb, var(--bz-bg) 82%, transparent)', backdropFilter: 'blur(14px) saturate(1.4)', WebkitBackdropFilter: 'blur(14px) saturate(1.4)' }}>
        <div className={`${W} flex h-[4.5rem] items-center gap-3`}>
          <button onClick={() => setOpen(true)} className="grid size-11 shrink-0 place-items-center rounded-full transition hover:scale-105" style={{ boxShadow: 'inset 0 0 0 1px var(--bz-line)', background: 'var(--bz-card)' }} aria-label="Open menu">
            <MenuIcon size={19} />
          </button>
          <Brand />
          <form onSubmit={search} className="relative mx-auto hidden w-full max-w-md @4xl:block">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${s.cats.slice(0, 3).map((g) => g.cat.name.toLowerCase()).join(', ') || 'dishes'}…`} className="bz-input h-11 rounded-full pr-12 pl-5" style={{ background: 'var(--bz-card)' }} aria-label="Search dishes" />
            <button className="absolute top-1/2 right-1.5 grid size-8 -translate-y-1/2 place-items-center rounded-full" style={{ background: 'var(--bz-p)', color: 'var(--bz-p-fg)' }} aria-label="Search"><Search size={15} /></button>
          </form>
          <nav className="ml-auto hidden items-center gap-1 @6xl:flex" aria-label="Main">
            {s.pages.filter((p) => p !== 'home').map((p) => (
              <PageLink key={p} to={p} aria-current={s.page === p ? 'page' : undefined} className="rounded-full px-3.5 py-2 text-sm font-semibold transition" style={s.page === p ? { background: 'var(--bz-soft)', color: 'var(--bz-p)' } : { opacity: 0.75 }}>{pageLabel(s.tpl, p)}</PageLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2 @6xl:ml-1">
            {s.canOrder && s.data.menu.length > 0 ? (
              <button data-h="magnet" onClick={() => (s.cartCount ? s.openCart() : s.go('menu'))} className="bz-btn bz-btn-p h-11 px-4 text-sm">
                <ShoppingBag size={17} /><span className="hidden @md:inline">{s.cartCount ? 'Cart' : 'Order online'}</span>
                {s.cartCount > 0 && <span key={s.cartCount} className="bz-pop grid h-5 min-w-5 place-items-center rounded-full px-1 text-[11px] font-bold" style={{ background: 'var(--bz-p-fg)', color: 'var(--bz-p)' }}>{s.cartCount}</span>}
              </button>
            ) : s.phone ? (
              <a href={telHref(s.phone)} className="bz-btn bz-btn-p h-11 px-4 text-sm"><Phone size={16} /><span className="hidden @md:inline">Call us</span></a>
            ) : null}
          </div>
        </div>
      </header>
      <Sidebar open={open} onClose={() => setOpen(false)} />
    </>
  )
}

export function Brand({ big }: { big?: boolean }) {
  const s = useSite()
  const size = big ? 'size-11' : 'size-10'
  return (
    <PageLink to="home" className="flex min-w-0 items-center gap-2.5" aria-label={`${s.name} home`}>
      {s.c.logo ? <img src={s.c.logo} alt="" className={`${size} shrink-0 rounded-2xl object-cover`} /> : <span className={`bz-h grid ${size} shrink-0 place-items-center rounded-2xl text-lg font-bold`} style={{ background: 'var(--bz-p)', color: 'var(--bz-p-fg)' }}>{s.name.slice(0, 1)}</span>}
      <span className={`bz-h truncate font-bold ${big ? 'text-2xl' : 'text-[1.25rem]'}`}>{s.name}</span>
    </PageLink>
  )
}

export function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useSite()
  const [top, setTop] = useState(0)
  useEffect(() => {
    if (!open) return
    if (s.preview) {
      setTop(s.scroller?.scrollTop ?? 0)
      return
    }
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    lockScroll(true)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => ((document.body.style.overflow = prev), lockScroll(false), window.removeEventListener('keydown', esc))
  }, [open, s.preview, s.scroller, onClose])
  useEffect(() => onClose(), [s.page]) // eslint-disable-line react-hooks/exhaustive-deps
  const wa = s.c.contact.whatsapp
  const box: CSSProperties = s.preview ? { position: 'absolute', top, left: 0, right: 0, height: s.scroller?.clientHeight ?? 700 } : { position: 'fixed', inset: 0 }
  return (
    <AnimatePresence>
      {open && (
        <div className="z-[55]" style={box}>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className="absolute inset-0 bg-black/40 backdrop-blur-[3px]" />
          <motion.aside
            data-lenis-prevent
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 38 }}
            className="absolute inset-y-0 left-0 flex w-[min(360px,88%)] flex-col overflow-y-auto shadow-2xl"
            style={{ background: 'var(--bz-bg)', color: 'var(--bz-fg)', borderRadius: '0 28px 28px 0' }}
            aria-label="Site menu"
          >
            <div className="flex items-center justify-between gap-3 p-5 pb-3">
              <Brand big />
              <button onClick={onClose} className="grid size-10 shrink-0 place-items-center rounded-full" style={{ boxShadow: 'inset 0 0 0 1px var(--bz-line)' }} aria-label="Close menu"><X size={18} /></button>
            </div>
            <div className="px-5">
              <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-semibold" style={{ background: 'var(--bz-soft)' }}>
                <span className="size-2 rounded-full" style={{ background: s.hours.open ? '#22c55e' : '#f97316' }} /> {s.hours.label}
              </span>
            </div>
            <nav className="mt-5 grid gap-1 px-3" aria-label="Pages">
              {s.pages.map((p, i) => {
                const I = PAGE_ICON[p]
                const on = s.page === p
                return (
                  <motion.div key={p} initial={{ x: -16, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: 0.05 + i * 0.04 }}>
                    <PageLink to={p} className="flex items-center gap-3.5 rounded-2xl px-3 py-3 text-[1.05rem] font-bold transition" style={on ? { background: 'var(--bz-p)', color: 'var(--bz-p-fg)' } : undefined}>
                      <span className="grid size-10 place-items-center rounded-xl" style={on ? { background: 'rgb(255 255 255 / 0.18)' } : { background: 'var(--bz-soft)', color: 'var(--bz-p)' }}><I size={18} /></span>
                      {pageLabel(s.tpl, p)}
                      <ChevronRight size={17} className="ml-auto opacity-50" />
                    </PageLink>
                  </motion.div>
                )
              })}
            </nav>
            {s.cats.length > 0 && (
              <div className="mt-6 px-5">
                <div className="bz-faint mb-2 text-[11px] font-bold tracking-[0.16em] uppercase">Categories</div>
                <div className="flex flex-wrap gap-2">
                  {s.cats.slice(0, 10).map((g) => (
                    <PageLink key={g.cat.id} to="menu" cat={g.cat.id} className="bz-chip" style={{ background: 'var(--bz-card)' }}>{g.cat.emoji && <span>{g.cat.emoji}</span>}{g.cat.name}</PageLink>
                  ))}
                </div>
              </div>
            )}
            <div className="mt-auto space-y-3 p-5 pt-8">
              {(s.phone || wa) && (
                <div className="grid grid-cols-2 gap-2">
                  {s.phone && <a href={telHref(s.phone)} className="bz-btn bz-btn-o h-11 text-sm"><Phone size={15} /> Call</a>}
                  {wa && <a href={waHref(wa, `Hi ${s.name}!`)} target="_blank" rel="noreferrer" className="bz-btn bz-btn-o h-11 text-sm"><WhatsApp size={15} /> WhatsApp</a>}
                </div>
              )}
              {s.address && <p className="bz-muted flex items-start gap-2 text-[13px]"><MapPin size={15} className="mt-0.5 shrink-0" /> {s.address}</p>}
              {s.data.menu.length > 0 && <PageLink to="menu" className="bz-btn bz-btn-p bz-arrow h-12 w-full">{s.canOrder ? 'Order online' : 'See the menu'} <ArrowRight size={17} /></PageLink>}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  )
}

// ------------------------------------------------------------------ footer with the order banner

/** The restaurant's social and WhatsApp links, for footers. */
export function socialLinks(s: SiteCtx) {
  const c = s.c.contact
  return [
    c.instagram && { href: c.instagram, icon: <Instagram />, label: 'Instagram' },
    c.facebook && { href: c.facebook, icon: <Facebook />, label: 'Facebook' },
    c.youtube && { href: c.youtube, icon: <Youtube />, label: 'YouTube' },
    c.whatsapp && { href: waHref(c.whatsapp), icon: <WhatsApp />, label: 'WhatsApp' }
  ].filter(Boolean) as { href: string; icon: ReactNode; label: string }[]
}

/** Loads a handwriting font once, for the small script words in the Fresh market and Café templates. */
export function useScriptFont() {
  useEffect(() => {
    const href = 'https://fonts.googleapis.com/css2?family=Caveat:wght@600;700&display=swap'
    if (typeof document === 'undefined' || document.querySelector(`link[href="${href}"]`)) return
    const l = document.createElement('link')
    l.rel = 'stylesheet'
    l.href = href
    document.head.appendChild(l)
  }, [])
}

export function ClassicFooter() {
  const s = useSite()
  const c = s.c
  const x = classicText(s).banner
  const pics = [x.image, ...s.featured.filter((m) => m.image).map((m) => m.image)].filter(Boolean)
  const emo = s.featured.slice(0, 2)
  const socials = socialLinks(s)
  const feats = highlightsOf(s).slice(0, 3)
  return (
    <footer className="mt-24 @3xl:mt-32">
      {c.classic.banner.on && (
        <div className={W}>
          <div data-a="scale" className="bz-cl-banner relative overflow-hidden px-6 pt-12 pb-6 text-center text-white @3xl:px-12 @3xl:pt-16">
            {[0, 1].map((i) => (
              <div key={i} aria-hidden className={`absolute top-1/2 hidden size-44 -translate-y-1/2 overflow-hidden rounded-full opacity-90 shadow-2xl @4xl:block ${i ? '-right-10' : '-left-10'}`} style={{ rotate: i ? '12deg' : '-12deg' }}>
                {pics[i] ? <img src={pics[i]} alt="" className="size-full object-cover" /> : emo[i] ? <div className="grid size-full place-items-center text-7xl" style={{ background: tint(emo[i].hue, 80) }}>{emo[i].emoji}</div> : null}
              </div>
            ))}
            <TwoTone text={x.title} className="mx-auto max-w-2xl text-[clamp(2rem,5.4cqw,3.4rem)] leading-[1.05] font-bold" />
            <p data-a="up" className="mx-auto mt-4 max-w-xl text-white/80">{x.text}</p>
            <div data-a="up" className="mt-7 flex justify-center"><PageLink data-h="magnet" to="menu" className="bz-btn bz-arrow h-13 px-7 text-base" style={{ background: 'var(--bz-a)', color: 'var(--bz-a-fg)' }}>{x.button} <ArrowRight size={18} /></PageLink></div>
            <div className="mt-12 grid gap-4 border-t border-white/15 pt-6 text-left text-sm @md:grid-cols-3">
              {feats.map((f, i) => <div key={i} className="flex items-center justify-center gap-2.5"><Icon k={f.icon} size={18} style={{ color: 'var(--bz-a)' }} /><span className="font-semibold">{f.title}</span></div>)}
            </div>
          </div>
        </div>
      )}
      <div className="mt-14 pb-28 @3xl:pb-10" style={{ borderTop: '1px solid var(--bz-line)' }}>
        <div className={`${W} grid gap-10 py-12 @3xl:grid-cols-[1.4fr_1fr_1fr_1.2fr]`}>
          <div>
            <Brand big />
            {c.tagline && <p className="bz-muted mt-3 max-w-sm text-sm">{c.tagline}</p>}
            {s.reviews && <div className="bz-muted mt-3 flex items-center gap-2 text-sm"><Stars value={s.reviews.rating} size={13} /> {s.reviews.rating.toFixed(1)} on Google</div>}
            {socials.length > 0 && <div className="mt-5 flex gap-2">{socials.map((x) => <a key={x.label} href={x.href} target="_blank" rel="noreferrer" aria-label={x.label} className="grid size-10 place-items-center rounded-full transition hover:-translate-y-0.5" style={{ boxShadow: 'inset 0 0 0 1px var(--bz-line)' }}>{x.icon}</a>)}</div>}
          </div>
          <FootCol title="Pages">{s.pages.map((p) => <PageLink key={p} to={p} className="bz-link w-fit">{pageLabel(s.tpl, p)}</PageLink>)}</FootCol>
          <FootCol title="Menu">{s.cats.slice(0, 6).map((g) => <PageLink key={g.cat.id} to="menu" cat={g.cat.id} className="bz-link w-fit">{g.cat.name}</PageLink>)}</FootCol>
          <FootCol title="Visit us">
            <span className="flex items-start gap-2"><Clock size={15} className="mt-0.5 shrink-0" /> {s.hours.label}</span>
            {s.address && <a href={directionsUrl(s)} target="_blank" rel="noreferrer" className="flex items-start gap-2"><MapPin size={15} className="mt-0.5 shrink-0" /> {s.address}</a>}
            {s.phone && <a href={telHref(s.phone)} className="flex items-center gap-2"><Phone size={15} /> {s.phone}</a>}
            {c.contact.email && <a href={`mailto:${c.contact.email}`} className="flex items-center gap-2"><Mail size={15} /> {c.contact.email}</a>}
            {s.canOrder && c.ordering.delivery && <span className="flex items-center gap-2"><Bike size={15} /> Delivery{c.ordering.area ? `: ${c.ordering.area}` : ''}</span>}
          </FootCol>
        </div>
        <div className={`${W} bz-faint flex flex-wrap items-center justify-between gap-2 text-xs`}>
          <span>© {new Date().getFullYear()} {s.name}</span>
          <a href="https://bitechez.com" target="_blank" rel="noreferrer" className="hover:underline">Website by BiteChez</a>
        </div>
      </div>
    </footer>
  )
}
function FootCol({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <div className="text-xs font-bold tracking-widest uppercase" style={{ color: 'var(--bz-p)' }}>{title}</div>
      <div className="bz-muted mt-3 grid gap-2.5 text-sm">{children}</div>
    </div>
  )
}

// ------------------------------------------------------------------ page banner

type BannerProps = { page: PageId; title: string; sub?: string; image?: string }
/** The top of an inner page (Shop, Our story, Reviews, Contact) in the site's template. */
export function PageBanner(p: BannerProps) {
  const { tpl } = useSite()
  return tpl === 'bold' ? <BoldBanner {...p} /> : tpl === 'market' ? <MarketBanner {...p} /> : tpl === 'cafe' ? <CafeBanner {...p} /> : <ClassicBanner {...p} />
}

export function ClassicBanner({ page, title, sub, image }: BannerProps) {
  const s = useSite()
  return (
    <section className={`${W} pt-4 @3xl:pt-6`}>
      <div className="bz-cl-hero relative overflow-hidden">
        <div aria-hidden className="bz-cl-dots absolute inset-0 opacity-60" />
        <div className={`relative grid items-center gap-6 px-5 py-10 @3xl:px-12 @3xl:py-14 ${image ? '@4xl:grid-cols-[1.2fr_1fr]' : ''}`}>
          <div>
            <nav data-a="up" aria-label="Breadcrumb" className="bz-muted mb-4 flex items-center gap-2 text-xs font-semibold">
              <PageLink to="home" className="bz-link">Home</PageLink><ChevronRight size={12} /><span>{pageLabel(s.tpl, page)}</span>
            </nav>
            <TwoTone as="h1" text={title} className="text-[clamp(2.4rem,6.4cqw,4.4rem)] leading-[1.02] font-bold" />
            {sub && <p data-a="up" className="bz-muted mt-4 max-w-2xl text-[1.05rem]">{sub}</p>}
          </div>
          {image && <div data-a="scale" className="hidden @4xl:block"><div className="bz-cl-blob mx-auto aspect-square w-full max-w-[360px] overflow-hidden shadow-2xl"><img src={image} alt="" className="size-full object-cover" /></div></div>}
        </div>
      </div>
    </section>
  )
}

// ------------------------------------------------------------------ our story page

export function StoryPage() {
  const s = useSite()
  const k = s.c.classic.story
  const st = statsOf(s)
  const text = k.text || s.c.about || `${s.name} started with a simple idea: cook food we love, the way we would cook it at home, and share it with our neighbours. Every dish on our menu is made fresh in our own kitchen.`
  const paras = text.split(/\n{2,}|\n/).map((p) => p.trim()).filter(Boolean)
  const lead = paras[0] ?? ''
  const rest = paras.slice(1)
  const img = k.image || s.c.cover || s.gallery[0] || s.heroImg
  const img2 = k.image2 || s.gallery[1] || s.featured.find((m) => m.image && m.image !== img)?.image || ''
  const values: ClassicPoint[] = k.values.length ? k.values : highlightsOf(s)
  const pics = s.gallery.slice(0, 5)
  // 4 columns × 2 rows: one big photo and the rest filling the cells, with no gaps for 3, 4 or 5 photos.
  const span = (i: number) => (i === 0 ? 'col-span-2 row-span-2' : (pics.length === 3 && i > 0) || (pics.length === 4 && i === 1) ? 'col-span-2' : '')
  return (
    <>
      <PageBanner page="story" title={k.title || `Our story. Made with love.`} sub={k.kicker || s.c.tagline || (s.data.restaurant.city ? `${s.name}, ${s.data.restaurant.city}` : '')} image={img} />
      <section className={`${W} pt-16 @3xl:pt-24`}>
        <div className="grid items-start gap-10 @4xl:grid-cols-[1.1fr_1fr] @5xl:gap-16">
          <div>
            <Kicker>Who we are</Kicker>
            <p data-a="up" className="bz-h text-[clamp(1.5rem,3.2cqw,2.2rem)] leading-snug font-semibold">{lead}</p>
            <div className="bz-muted mt-6 space-y-4 text-[1.03rem] leading-relaxed">{rest.map((p, i) => <p key={i} data-a="up">{p}</p>)}</div>
            {st.length > 0 && (
              <div data-a="stagger" className="mt-10 grid grid-cols-2 gap-4 @3xl:grid-cols-4">
                {st.map((x) => <div key={x.label} className="bz-cl-band p-4"><div className="bz-h text-3xl font-black" style={{ color: 'var(--bz-p)' }}>{x.value}</div><div className="bz-muted mt-1 text-[13px] font-semibold">{x.label}</div></div>)}
              </div>
            )}
          </div>
          <div data-a="img" className="relative">
            {img2 ? <div className="overflow-hidden shadow-2xl" style={{ borderRadius: 'calc(var(--bz-r) * 1.6)' }}><img src={img2} alt="" loading="lazy" className="aspect-[4/5] w-full object-cover" /></div> : <div className="grid aspect-[4/5] grid-cols-2 gap-3">{s.featured.slice(0, 4).map((m) => <div key={m.id} className="overflow-hidden" style={{ borderRadius: 'var(--bz-r)', background: tint(m.hue) }}><Dish m={m} big={60} contain={!m.image} /></div>)}</div>}
            {s.reviews && (
              <div className="absolute -bottom-5 left-4 flex items-center gap-3 rounded-2xl bg-white px-4 py-3 text-neutral-900 shadow-2xl">
                <GoogleG size={22} /><span><span className="block font-extrabold">{s.reviews.rating.toFixed(1)} / 5</span><span className="text-xs text-neutral-500">{s.reviews.total.toLocaleString('en-IN')} Google reviews</span></span>
              </div>
            )}
          </div>
        </div>
      </section>

      {values.length > 0 && (
        <section className={`${W} pt-20 @3xl:pt-28`}>
          <div className="mx-auto max-w-2xl text-center"><Kicker>What we stand for</Kicker><TwoTone text="Our promise. On every plate." className="text-[clamp(2rem,5cqw,3.2rem)] font-bold" /></div>
          <div data-a="stagger" className="mt-10 grid gap-4 @md:grid-cols-2 @5xl:grid-cols-4">
            {values.map((v, i) => (
              <div key={i} className="bz-cl-card bz-lift p-6">
                <span className="grid size-14 place-items-center rounded-2xl" style={{ background: i % 2 ? 'var(--bz-soft-a)' : 'var(--bz-soft)', color: i % 2 ? 'var(--bz-a)' : 'var(--bz-p)' }}><Icon k={v.icon} size={24} /></span>
                <div className="mt-5 text-lg font-bold">{v.title}</div>
                <p className="bz-muted mt-1.5 text-sm leading-relaxed">{v.text}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {k.quote && (
        <section className={`${W} pt-20 @3xl:pt-28`}>
          <div data-a="scale" className="bz-cl-banner relative overflow-hidden px-6 py-14 text-center text-white @3xl:px-16">
            <Quote size={44} className="mx-auto opacity-40" />
            <p className="bz-h mx-auto mt-4 max-w-3xl text-[clamp(1.5rem,3.6cqw,2.4rem)] leading-snug font-semibold italic">“{k.quote}”</p>
            {k.quoteBy && <div className="mt-5 text-sm font-bold tracking-widest uppercase" style={{ color: 'var(--bz-a)' }}>{k.quoteBy}</div>}
          </div>
        </section>
      )}

      {pics.length >= 3 && (
        <section className={`${W} pt-20 @3xl:pt-28`}>
          <div className="mb-8 flex flex-wrap items-end justify-between gap-3"><div><Kicker>Inside {s.name}</Kicker><TwoTone text="Moments. From our kitchen." className="text-[clamp(2rem,5cqw,3rem)] font-bold" /></div></div>
          <div data-a="stagger" className="grid auto-rows-[160px] grid-cols-2 gap-3 @3xl:auto-rows-[220px] @3xl:grid-cols-4">
            {pics.map((g, i) => <div key={g + i} className={`overflow-hidden ${span(i)}`} style={{ borderRadius: 'var(--bz-r)' }}><img src={g} alt="" loading="lazy" className="size-full object-cover transition duration-700 hover:scale-105" /></div>)}
          </div>
        </section>
      )}

      {s.reviews && s.reviews.items.length > 0 && (
        <section className={`${W} pt-20 @3xl:pt-28`}>
          <div className="mb-8"><Kicker>Kind words</Kicker><TwoTone text="Loved by our guests." className="text-[clamp(2rem,5cqw,3rem)] font-bold" /></div>
          <div data-a="stagger" className="grid gap-4 @3xl:grid-cols-3">{s.reviews.items.slice(0, 3).map((x, i) => <ReviewCard key={i} x={x} />)}</div>
        </section>
      )}
    </>
  )
}

// ------------------------------------------------------------------ contact page

export function ClassicContact() {
  const s = useSite()
  const c = s.c.contact
  const k = s.c.classic.contact
  const wa = c.whatsapp || ''
  const [msg, setMsg] = useState({ name: '', phone: '', text: '' })
  const send = (e: FormEvent) => {
    e.preventDefault()
    const body = `Hi ${s.name}! ${msg.text.trim()}${msg.name.trim() ? `\n\n— ${msg.name.trim()}` : ''}${msg.phone.trim() ? ` (${msg.phone.trim()})` : ''}`
    if (wa) window.open(waHref(wa, body), '_blank', 'noopener')
    else if (c.email) location.href = `mailto:${c.email}?subject=${encodeURIComponent(`Message for ${s.name}`)}&body=${encodeURIComponent(body)}`
  }
  const ways = [
    s.phone && { icon: <Phone size={22} />, label: 'Call us', value: s.phone, href: telHref(s.phone), tone: 'p' },
    wa && { icon: <WhatsApp size={22} />, label: 'WhatsApp', value: 'Chat with us', href: waHref(wa, `Hi ${s.name}!`), tone: 'a' },
    c.email && { icon: <Mail size={22} />, label: 'Email', value: c.email, href: `mailto:${c.email}`, tone: 'p' },
    s.address && { icon: <Navigation size={22} />, label: 'Directions', value: 'Open in Google Maps', href: directionsUrl(s), tone: 'a' }
  ].filter(Boolean) as { icon: ReactNode; label: string; value: string; href: string; tone: 'p' | 'a' }[]
  const socials = [
    c.instagram && { href: c.instagram, icon: <Instagram />, label: 'Instagram' },
    c.facebook && { href: c.facebook, icon: <Facebook />, label: 'Facebook' },
    c.youtube && { href: c.youtube, icon: <Youtube />, label: 'YouTube' }
  ].filter(Boolean) as { href: string; icon: ReactNode; label: string }[]
  const img = k.image || s.gallery[2] || s.gallery[0] || s.c.cover || ''
  return (
    <>
      <PageBanner page="contact" title={k.title || "Let's talk. We'd love to hear from you."} sub={k.text || [s.hours.label, s.address].filter(Boolean).join(' · ')} image={img} />
      <section className={`${W} pt-12`}>
        {ways.length > 0 && (
          <div data-a="stagger" className="grid gap-3 @md:grid-cols-2 @5xl:grid-cols-4">
            {ways.map((w) => (
              <a key={w.label} href={w.href} target={w.href.startsWith('http') ? '_blank' : undefined} rel="noreferrer" className="bz-cl-card bz-lift group flex items-center gap-4 p-4">
                <span className="grid size-14 shrink-0 place-items-center rounded-2xl transition group-hover:rotate-[-6deg]" style={{ background: w.tone === 'a' ? 'var(--bz-a)' : 'var(--bz-p)', color: w.tone === 'a' ? 'var(--bz-a-fg)' : 'var(--bz-p-fg)' }}>{w.icon}</span>
                <span className="min-w-0"><span className="bz-faint block text-[11px] font-bold tracking-wider uppercase">{w.label}</span><span className="block truncate font-bold">{w.value}</span></span>
              </a>
            ))}
          </div>
        )}
        <div className="mt-6 grid gap-5 @4xl:grid-cols-[1.1fr_1fr]">
          {(wa || c.email) ? (
            <form data-a="up" onSubmit={send} className="bz-cl-card space-y-3 self-start p-6 @3xl:p-8">
              <Kicker>Send a message</Kicker>
              <div className="bz-h text-[2rem] leading-tight font-bold">Table booking, party order or a question?</div>
              <p className="bz-muted text-sm">{wa ? 'Your message opens in WhatsApp, ready to send.' : 'Your message opens in your email app.'}</p>
              <div className="grid gap-3 @md:grid-cols-2">
                <input value={msg.name} onChange={(e) => setMsg({ ...msg, name: e.target.value.slice(0, 60) })} placeholder="Your name" className="bz-input h-12 rounded-2xl" />
                <input value={msg.phone} onChange={(e) => setMsg({ ...msg, phone: e.target.value.replace(/[^\d+ ]/g, '').slice(0, 16) })} placeholder="Phone (optional)" inputMode="tel" className="bz-input h-12 rounded-2xl" />
              </div>
              <textarea value={msg.text} onChange={(e) => setMsg({ ...msg, text: e.target.value.slice(0, 600) })} placeholder="Write your message…" rows={5} className="bz-input rounded-2xl" required />
              <button className="bz-btn bz-btn-p h-12 w-full"><Send size={16} /> Send message</button>
              {socials.length > 0 && (
                <div className="flex items-center gap-2 pt-3"><span className="bz-muted mr-auto text-sm font-semibold">Follow us</span>{socials.map((x) => <a key={x.label} href={x.href} target="_blank" rel="noreferrer" aria-label={x.label} className="grid size-10 place-items-center rounded-full" style={{ boxShadow: 'inset 0 0 0 1px var(--bz-line)' }}>{x.icon}</a>)}</div>
              )}
            </form>
          ) : <div />}
          <div className="space-y-5">
            <MapCard className="min-h-[300px] overflow-hidden rounded-[var(--bz-r)]" />
            {s.c.hours && (
              <div data-a="up" className="bz-cl-card p-6">
                <div className="mb-3 flex items-center justify-between gap-2"><span className="flex items-center gap-2 font-bold"><Clock size={18} style={{ color: 'var(--bz-p)' }} /> Opening hours</span><span className="rounded-full px-2.5 py-1 text-xs font-bold" style={{ background: s.hours.open ? '#dcfce7' : '#ffedd5', color: s.hours.open ? '#166534' : '#9a3412' }}>{s.hours.label}</span></div>
                <HoursList />
              </div>
            )}
            {s.canOrder && (
              <div data-a="up" className="bz-cl-band space-y-2 p-6 text-sm">
                <div className="font-bold">Order online</div>
                {s.c.ordering.delivery && <div className="bz-muted flex items-center gap-2"><Bike size={15} /> Delivery{s.c.ordering.area ? `: ${s.c.ordering.area}` : ''}</div>}
                {s.c.ordering.pickup && <div className="bz-muted flex items-center gap-2"><Store size={15} /> Pickup from the restaurant</div>}
                <div className="bz-muted flex items-center gap-2"><ShieldCheck size={15} /> Secure online payment</div>
                <PageLink to="menu" className="bz-arrow mt-2 inline-flex items-center gap-1.5 font-bold" style={{ color: 'var(--bz-p)' }}>{s.canOrder ? "Order online" : `See the ${pageLabel(s.tpl, "menu").toLowerCase()}`} <ArrowRight size={15} /></PageLink>
              </div>
            )}
          </div>
        </div>
      </section>
    </>
  )
}

export { scrollToTarget }
