import { useState, type FormEvent, type ReactNode } from 'react'
import { motion } from 'motion/react'
import { ArrowRight, Flame, Heart, Plus, Menu as MenuIcon, Phone, Mail, MapPin, Clock, Check, CalendarDays, Users, Navigation, Bike, Store, ShoppingBag, LayoutGrid, ChevronRight } from 'lucide-react'
import { type SiteItem, inr } from './types'
import { useSite, PageLink, pageLabel, telHref, waHref, type PageId } from './ctx'
import { Words } from './motion'
import { Dish, Icon, Stars } from './blocks'
import { highlightsOf, statsOf, HoursList, MapCard, directionsUrl } from './home'
import { WhatsApp, GoogleG } from './icons'
import { classicText, Rail, Sidebar, Brand, tint, fromPrice, W, socialLinks, useScriptFont } from './classic'

// The Fresh market template: bright and friendly, white cards with soft shadows, a sunny blob behind the hero
// plate, a hot deal card, category cards, popular dishes with a round add button, an about / why us / book a
// table row, a special dish, gallery and reviews row, a location row and an order banner.

/** "Good food, good mood." → the last word is drawn in a handwriting font, in the main colour. */
export function Scripted({ text, className, as = 'h2' }: { text: string; className?: string; as?: 'h1' | 'h2' }) {
  const m = text.trim().match(/^(.*\s)(\S+?)([.!]?)$/s)
  const Tag = as
  if (!m || m[1].trim().length < 2) return <Words as={as} text={text} className={`bz-h block ${className ?? ''}`} />
  return (
    <Tag className={`bz-h block ${className ?? ''}`} aria-label={text}>
      <Words text={m[1]} />
      <span className="bz-script ml-[0.22em] inline-block text-[1.18em] leading-none" style={{ color: 'var(--bz-p)' }}>{m[2]}</span>
    </Tag>
  )
}

function Squiggle() {
  return <svg viewBox="0 0 40 10" className="ml-2 inline-block h-2.5 w-9 align-middle" aria-hidden><path d="M1 5 Q 6 0 11 5 T 21 5 T 31 5 T 39 5" fill="none" stroke="var(--bz-p)" strokeWidth="2.2" strokeLinecap="round" /></svg>
}

function Head({ title, link, to = 'menu' }: { title: string; link?: string; to?: PageId }) {
  return (
    <div data-a="up" className="mb-5 flex items-end justify-between gap-3">
      <h2 className="bz-h text-[clamp(1.35rem,2.6cqw,1.7rem)] font-bold">{title}<Squiggle /></h2>
      {link && <PageLink to={to} className="bz-arrow flex shrink-0 items-center gap-1 text-[13px] font-bold" style={{ color: 'color-mix(in srgb, var(--bz-p) 70%, var(--bz-fg))' }}>{link} <ArrowRight size={14} /></PageLink>}
    </div>
  )
}

const card = 'rounded-[calc(var(--bz-r)+2px)] bg-[var(--bz-card)] shadow-[0_14px_40px_-24px_rgb(0_0_0/0.28)] ring-1 ring-[var(--bz-line)]'

// ------------------------------------------------------------------ nav

export function MarketNav() {
  const s = useSite()
  const [open, setOpen] = useState(false)
  useScriptFont()
  return (
    <>
      <header className="sticky top-0 z-30" style={{ background: 'color-mix(in srgb, var(--bz-bg) 88%, transparent)', backdropFilter: 'blur(14px)', WebkitBackdropFilter: 'blur(14px)' }}>
        <div className={`${W} flex h-[4.25rem] items-center gap-3`}>
          <Brand />
          <nav className="mx-auto hidden items-center gap-1 @4xl:flex" aria-label="Main">
            {s.pages.map((p) => (
              <PageLink key={p} to={p} aria-current={s.page === p ? 'page' : undefined} className="rounded-full px-4 py-2 text-[13.5px] font-semibold transition" style={s.page === p ? { background: 'var(--bz-p)', color: 'var(--bz-p-fg)' } : { opacity: 0.75 }}>{pageLabel(s.tpl, p)}</PageLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2 @4xl:ml-0">
            {s.canOrder && s.data.menu.length > 0 ? (
              <button data-h="magnet" onClick={() => (s.cartCount ? s.openCart() : s.go('menu'))} className="bz-btn h-11 px-4 text-sm" style={{ background: 'var(--bz-p)', color: 'var(--bz-p-fg)' }}>
                <ShoppingBag size={17} /><span className="hidden @md:inline">{s.cartCount ? 'Cart' : 'Order now'}</span>
                {s.cartCount > 0 && <span key={s.cartCount} className="bz-pop grid h-5 min-w-5 place-items-center rounded-full px-1 text-[11px] font-bold" style={{ background: 'var(--bz-fg)', color: 'var(--bz-bg)' }}>{s.cartCount}</span>}
              </button>
            ) : s.phone ? <a href={telHref(s.phone)} className="bz-btn h-11 px-4 text-sm" style={{ background: 'var(--bz-p)', color: 'var(--bz-p-fg)' }}><Phone size={16} /> Call</a> : null}
            <button onClick={() => setOpen(true)} className="grid size-11 place-items-center rounded-full @4xl:hidden" style={{ boxShadow: 'inset 0 0 0 1px var(--bz-line)' }} aria-label="Open menu"><MenuIcon size={19} /></button>
          </div>
        </div>
      </header>
      <Sidebar open={open} onClose={() => setOpen(false)} />
    </>
  )
}

// ------------------------------------------------------------------ hero

function Hero() {
  const s = useSite()
  const x = classicText(s).hero
  const stats = statsOf(s).slice(0, 3)
  const icons = ['chef', 'clock', 'award'] as const
  const pick = s.featured.find((m) => m.image) ?? s.featured[0]
  return (
    <section className="relative overflow-hidden">
      <div aria-hidden className="absolute -top-24 -right-32 hidden aspect-square w-[52cqw] rounded-full @4xl:block" style={{ background: 'color-mix(in srgb, var(--bz-p) 85%, var(--bz-bg))' }} />
      <div aria-hidden className="absolute top-[38%] right-[30%] hidden size-40 rounded-full opacity-60 blur-2xl @4xl:block" style={{ background: 'color-mix(in srgb, var(--bz-p) 45%, transparent)' }} />
      <div className={`${W} relative grid items-center gap-10 pt-8 pb-12 @4xl:grid-cols-[1fr_1.05fr] @4xl:pt-12 @4xl:pb-16`}>
        <div data-a="intro" className="min-w-0">
          <span className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[11.5px] font-bold tracking-wide uppercase" style={{ background: 'color-mix(in srgb, var(--bz-a) 10%, var(--bz-bg))', color: 'var(--bz-a)' }}><Flame size={13} /> {x.kicker}</span>
          <Scripted as="h1" text={x.title.replace(/\s*\n\s*/g, ' ')} className={`mt-5 leading-[1.02] font-extrabold tracking-tight ${x.title.length > 44 ? 'text-[clamp(2.3rem,5.6cqw,4rem)]' : 'text-[clamp(2.7rem,7.2cqw,5.2rem)]'}`} />
          {x.text && <p className="bz-muted mt-5 max-w-md text-[1.02rem]">{x.text}</p>}
          <div className="mt-8 flex flex-wrap items-center gap-3">
            {s.data.menu.length > 0 && (
              <PageLink data-h="magnet" to="menu" className="bz-btn group h-[3.3rem] gap-3 pr-1.5 pl-6 font-bold" style={{ background: 'var(--bz-p)', color: 'var(--bz-p-fg)', borderRadius: 999 }}>
                {x.cta}<span className="grid size-10 place-items-center rounded-full bg-white text-neutral-900 transition group-hover:translate-x-0.5"><ArrowRight size={17} /></span>
              </PageLink>
            )}
            <PageLink to="menu" className="bz-btn h-[3.3rem] gap-3 px-6 font-bold shadow-[0_10px_30px_-18px_rgb(0_0_0/0.4)]" style={{ background: 'var(--bz-card)', borderRadius: 999 }}>Explore menu <LayoutGrid size={17} /></PageLink>
          </div>
          {stats.length > 0 && (
            <div className="mt-10 grid max-w-lg grid-cols-3 gap-4">
              {stats.map((st, i) => (
                <div key={st.label} className="flex items-start gap-2.5">
                  <span className="mt-0.5 shrink-0" style={{ color: 'color-mix(in srgb, var(--bz-p) 80%, var(--bz-fg))' }}><Icon k={icons[i]} size={20} /></span>
                  <span><span className="bz-h block text-xl leading-none font-extrabold">{st.value}</span><span className="bz-muted mt-1 block text-[12px] font-medium">{st.label}</span></span>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="relative mx-auto w-full max-w-[540px]">
          <div data-a="scale" className="relative aspect-square">
            <div className="absolute inset-[3%] overflow-hidden rounded-full shadow-[0_40px_80px_-30px_rgb(0_0_0/0.45)] ring-[10px] ring-white" style={{ background: pick ? tint(pick.hue, 86) : 'var(--bz-soft)' }}>
              {(s.c.home.hero.image || pick?.image || x.image) ? <img data-a="parallax" data-speed="0.85" src={s.c.home.hero.image || pick?.image || x.image} alt={s.name} className="h-[110%] w-full object-cover" /> : pick ? <Dish m={pick} big={150} contain /> : null}
            </div>
            {['top-[6%] left-[4%]', 'right-[2%] top-[42%]', 'bottom-[10%] left-[10%]'].map((pos, i) => (
              <span key={pos} aria-hidden className={`bz-float absolute ${pos} grid size-9 place-items-center rounded-full shadow-lg`} style={{ background: i === 1 ? 'var(--bz-a)' : '#fff', animationDelay: `${i * 0.9}s`, color: i === 1 ? 'var(--bz-a-fg)' : 'var(--bz-p)' }}><Icon k={i === 0 ? 'leaf' : i === 1 ? 'flame' : 'heart'} size={16} /></span>
            ))}
          </div>
          {x.offerTitle && (
            <div className="bz-float absolute -bottom-2 right-0 w-48 p-4 @3xl:-right-2 @3xl:w-52" style={{ background: 'var(--bz-card)', borderRadius: 'calc(var(--bz-r) + 2px)', boxShadow: '0 30px 60px -28px rgb(0 0 0 / 0.5)' }}>
              <div className="flex items-center gap-1.5 text-[12px] font-bold" style={{ color: 'var(--bz-a)' }}><Flame size={14} /> Hot deal</div>
              <div className="bz-h mt-1 text-[1.35rem] leading-tight font-extrabold">{x.offerTitle}</div>
              {x.offerText && <div className="bz-muted mt-0.5 text-[12.5px]">{x.offerText}</div>}
              <PageLink to="menu" className="bz-btn mt-3 h-9 px-4 text-[12.5px]" style={{ background: 'var(--bz-p)', color: 'var(--bz-p-fg)', borderRadius: 999 }}>Order now</PageLink>
            </div>
          )}
          {!x.offerTitle && s.reviews && (
            <div className="bz-float absolute right-0 bottom-4 flex items-center gap-2.5 px-4 py-3" style={{ background: 'var(--bz-card)', borderRadius: 'var(--bz-r)', boxShadow: '0 24px 50px -24px rgb(0 0 0 / 0.5)' }}>
              <GoogleG size={22} /><div><div className="text-lg leading-none font-bold">{s.reviews.rating.toFixed(1)}</div><Stars value={s.reviews.rating} size={11} /></div>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

// ------------------------------------------------------------------ categories

function Categories() {
  const s = useSite()
  if (s.cats.length < 2) return null
  return (
    <section className={`${W} pt-10 @3xl:pt-14`}>
      <Head title="Categories" link="View all categories" />
      <div data-a="stagger" className="bz-noscroll -mx-4 flex gap-3 overflow-x-auto px-4 pb-3 @3xl:mx-0 @3xl:grid @3xl:px-0" style={{ gridTemplateColumns: `repeat(${Math.min(6, s.cats.length)}, minmax(0, 1fr))` }}>
        {s.cats.slice(0, 6).map((g) => (
          <PageLink key={g.cat.id} to="menu" cat={g.cat.id} className={`${card} bz-lift group flex w-32 shrink-0 flex-col items-center gap-3 px-3 pt-4 pb-4 text-center @3xl:w-auto`}>
            <span className="grid size-20 place-items-center overflow-hidden rounded-full transition group-hover:scale-105" style={{ background: tint(g.sample?.hue ?? 30, 90) }}>
              {g.image ? <img src={g.image} alt="" loading="lazy" className="size-full object-cover" /> : <span className="text-4xl">{g.cat.emoji || g.sample?.emoji || '🍽️'}</span>}
            </span>
            <span className="text-[13.5px] font-bold">{g.cat.name}</span>
          </PageLink>
        ))}
      </div>
    </section>
  )
}

// ------------------------------------------------------------------ dish card

export function MarketCard({ m }: { m: SiteItem }) {
  const s = useSite()
  const qty = s.qtyOf(m.id)
  const [fav, setFav] = useState(false)
  const cat = s.data.categories.find((c) => c.id === m.category)?.name ?? ''
  return (
    <div className={`${card} bz-lift group flex h-full flex-col p-3`}>
      <div className="bz-zoom relative aspect-[4/3] overflow-hidden rounded-[calc(var(--bz-r)-4px)]" style={{ background: tint(m.hue, 90) }}>
        <Dish m={m} big={64} contain={!m.image} />
        <button onClick={() => setFav((v) => !v)} className="absolute top-2 right-2 grid size-8 place-items-center rounded-full bg-white/90 shadow-sm" aria-label="Favourite" aria-pressed={fav}><Heart size={15} fill={fav ? '#e11d48' : 'none'} color={fav ? '#e11d48' : '#333'} /></button>
        {m.tag && <span className="absolute top-2 left-2 rounded-full px-2.5 py-1 text-[10.5px] font-bold" style={{ background: 'var(--bz-p)', color: 'var(--bz-p-fg)' }}>{m.tag}</span>}
      </div>
      <div className="flex flex-1 flex-col px-1 pt-3">
        <div className="flex items-center gap-1.5 text-[14.5px] leading-snug font-bold"><span className="bz-veg" data-veg={m.veg} /><span className="line-clamp-1">{m.name}</span></div>
        <div className="bz-muted mt-0.5 line-clamp-1 text-[12px]">{m.description || cat}</div>
        <div className="mt-auto flex items-center justify-between pt-3">
          <span className="text-[1.1rem] font-extrabold">{m.variants.length ? <span className="bz-faint mr-1 text-[11px] font-semibold">from</span> : null}{inr(fromPrice(m))}</span>
          {s.canOrder && (
            <button onClick={() => s.add(m)} aria-label={`Add ${m.name}`} className="grid size-9 place-items-center rounded-full shadow-md transition active:scale-90" style={{ background: 'var(--bz-p)', color: 'var(--bz-p-fg)' }}>
              {qty ? <span className="text-xs font-bold">{qty}</span> : <Plus size={18} strokeWidth={2.6} />}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function Popular() {
  const s = useSite()
  const x = classicText(s).s1
  const list = s.featured.slice(0, 8)
  if (!s.c.classic.s1.on || !list.length) return null
  return (
    <section className={`${W} pt-12 @3xl:pt-16`}>
      <Head title={x.title} link={x.button} />
      <div data-a="stagger" className="grid grid-cols-2 gap-3 @3xl:grid-cols-3 @3xl:gap-4 @5xl:grid-cols-4">
        {list.map((m) => <MarketCard key={m.id} m={m} />)}
      </div>
    </section>
  )
}

// ------------------------------------------------------------------ about, why us, book a table

function AboutRow() {
  const s = useSite()
  const x = classicText(s).s3
  const hl = highlightsOf(s)
  const stat = statsOf(s)[0]
  return (
    <section className={`${W} pt-12 @3xl:pt-16`}>
      <div className="grid gap-4 @4xl:grid-cols-[1.45fr_1fr_1.1fr]">
        {s.c.classic.s3.on && (
          <div data-a="up" className={`${card} grid gap-4 p-5 @md:grid-cols-[1fr_0.9fr]`}>
            <div className="min-w-0">
              <div className="text-[12px] font-bold" style={{ color: 'color-mix(in srgb, var(--bz-p) 70%, var(--bz-fg))' }}>{x.kicker}<Squiggle /></div>
              <h3 className="bz-h mt-2 text-[1.45rem] leading-tight font-extrabold">{x.title}</h3>
              <p className="bz-muted mt-2 line-clamp-4 text-[13px]">{x.text}</p>
              <div className="mt-3 grid gap-1.5">{x.points.slice(0, 4).map((p) => <span key={p} className="flex items-center gap-2 text-[13px] font-medium"><Check size={15} style={{ color: '#16a34a' }} strokeWidth={2.6} /> {p}</span>)}</div>
              {s.pages.includes('story') && <PageLink to="story" className="bz-arrow mt-4 inline-flex items-center gap-1 text-[13px] font-bold">{x.button} <ArrowRight size={14} /></PageLink>}
            </div>
            <div className="relative min-h-52 overflow-hidden rounded-[calc(var(--bz-r)-4px)]" style={{ background: 'var(--bz-soft)' }}>
              {x.image && <img src={x.image} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />}
              {stat && <div className="absolute bottom-3 left-3 rounded-2xl px-3.5 py-2.5 text-center shadow-lg" style={{ background: 'var(--bz-p)', color: 'var(--bz-p-fg)' }}><div className="bz-h text-2xl leading-none font-extrabold">{stat.value}</div><div className="mt-0.5 max-w-20 text-[10.5px] leading-tight font-semibold">{stat.label}</div></div>}
            </div>
          </div>
        )}
        <div data-a="up" className={`${card} p-5`}>
          <h3 className="bz-h text-[1.2rem] font-bold">Why choose us?<Squiggle /></h3>
          <div className="mt-4 grid gap-4">
            {hl.slice(0, 4).map((h) => (
              <div key={h.title} className="flex items-center gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl" style={{ background: 'color-mix(in srgb, var(--bz-p) 16%, var(--bz-bg))', color: 'color-mix(in srgb, var(--bz-p) 60%, var(--bz-fg))' }}><Icon k={h.icon} size={19} /></span>
                <span className="min-w-0"><span className="block text-[13.5px] font-bold">{h.title}</span><span className="bz-muted block truncate text-[12px]">{h.text}</span></span>
              </div>
            ))}
          </div>
        </div>
        <Booking />
      </div>
    </section>
  )
}

function Booking() {
  const s = useSite()
  const wa = s.c.contact.whatsapp
  const [f, setF] = useState({ date: '', time: '', people: '2', name: '' })
  if (!wa && !s.phone) return null
  const send = (e: FormEvent) => {
    e.preventDefault()
    const msg = `Hi ${s.name}! I'd like to book a table for ${f.people} ${Number(f.people) === 1 ? 'person' : 'people'}${f.date ? ` on ${f.date}` : ''}${f.time ? ` at ${f.time}` : ''}.${f.name.trim() ? `\n\n— ${f.name.trim()}` : ''}`
    if (wa) window.open(waHref(wa, msg), '_blank', 'noopener')
    else location.href = telHref(s.phone)
  }
  const inp = 'bz-input h-11 rounded-xl text-[13px]'
  return (
    <form data-a="up" onSubmit={send} className={`${card} p-5`}>
      <h3 className="bz-h text-[1.2rem] font-bold">Reserve your table<Squiggle /></h3>
      <p className="bz-muted mt-1 text-[12.5px]">Pick a time and we'll confirm on {wa ? 'WhatsApp' : 'the phone'}.</p>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <label className="relative"><span className="sr-only">Date</span><input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} className={inp} /></label>
        <label className="relative"><span className="sr-only">Time</span><input type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} className={inp} /></label>
        <label className="relative col-span-2 flex items-center"><Users size={15} className="bz-faint absolute left-3" /><span className="sr-only">Guests</span>
          <select value={f.people} onChange={(e) => setF({ ...f, people: e.target.value })} className={`${inp} pl-9`}>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1} guest{i ? 's' : ''}</option>)}</select>
        </label>
        <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value.slice(0, 60) })} placeholder="Your name" className={`${inp} col-span-2`} />
      </div>
      <button className="bz-btn mt-3 h-11 w-full text-sm" style={{ background: 'var(--bz-p)', color: 'var(--bz-p-fg)', borderRadius: 12 }}><CalendarDays size={16} /> Book now</button>
    </form>
  )
}

// ------------------------------------------------------------------ special, gallery, reviews

function SpecialRow() {
  const s = useSite()
  const x = classicText(s).s4
  const sp = x.special
  const k2 = s.c.classic.s2
  const pics = k2.source === 'categories' ? s.cats.filter((g) => g.image).map((g) => ({ src: g.image, label: g.cat.name })) : [...s.gallery.map((g) => ({ src: g, label: '' })), ...s.featured.filter((m) => m.image).map((m) => ({ src: m.image, label: m.name }))]
  const r = s.reviews
  const [ri, setRi] = useState(0)
  const show4 = s.c.classic.s4.on && sp
  const show2 = k2.on && pics.length > 1
  if (!show4 && !show2 && !r) return null
  return (
    <section className={`${W} pt-12 @3xl:pt-16`}>
      <div className="grid grid-cols-1 gap-6 @4xl:grid-cols-[1fr_1.35fr_1fr]">
        {show4 && sp && (
          <div data-a="up" className="min-w-0">
            <Head title={x.kicker} />
            <div className="flex gap-4">
              <div className="relative aspect-[3/4] w-[44%] shrink-0 overflow-hidden rounded-[var(--bz-r)]" style={{ background: tint(sp.hue, 88) }}>{(s.c.classic.s4.image || sp.image || x.image) ? <img src={s.c.classic.s4.image || sp.image || x.image} alt="" loading="lazy" className="size-full object-cover" /> : <Dish m={sp} big={60} />}</div>
              <div className="min-w-0">
                <div className="bz-h text-[1.15rem] leading-tight font-bold">{sp.name}</div>
                <div className="mt-0.5 text-[12.5px] font-bold" style={{ color: 'color-mix(in srgb, var(--bz-p) 70%, var(--bz-fg))' }}>{x.title}</div>
                <p className="bz-muted mt-2 line-clamp-4 text-[12.5px]">{x.text}</p>
                <div className="mt-2 text-lg font-extrabold">{inr(fromPrice(sp))}</div>
                {s.canOrder ? <button onClick={() => s.add(sp)} className="bz-arrow mt-2 inline-flex items-center gap-1 text-[13px] font-bold">Add to order <ArrowRight size={14} /></button> : <PageLink to="menu" q={sp.name} className="bz-arrow mt-2 inline-flex items-center gap-1 text-[13px] font-bold">See it <ArrowRight size={14} /></PageLink>}
              </div>
            </div>
          </div>
        )}
        {show2 && (
          <div data-a="up" className="min-w-0">
            <Head title={classicText(s).s2.kicker} link={pageLabel(s.tpl, 'menu')} />
            <Rail label="photos" itemClass="w-[44%] @3xl:w-[calc(25%-12px)]" arrows="none">
              {pics.slice(0, 10).map((p, i) => (
                <div key={p.src + i} className="relative aspect-[3/4] overflow-hidden rounded-[var(--bz-r)]">
                  <img src={p.src} alt={p.label} loading="lazy" className="size-full object-cover transition duration-700 hover:scale-105" />
                  {p.label && <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-2.5 pt-8 text-[12px] font-bold text-white">{p.label}</span>}
                </div>
              ))}
            </Rail>
          </div>
        )}
        {r && r.items.length > 0 && (
          <div data-a="up" className="min-w-0">
            <Head title="What our customers say" link="All reviews" to={s.pages.includes('reviews') ? 'reviews' : 'contact'} />
            <div className={`${card} p-5`}>
              <motion.div key={ri} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }}>
                <div className="bz-script text-5xl leading-none" style={{ color: 'var(--bz-p)' }}>“</div>
                <p className="-mt-2 line-clamp-4 text-[15px] font-medium">{r.items[ri % r.items.length].text}</p>
                <div className="mt-3"><Stars value={r.items[ri % r.items.length].rating} size={15} /></div>
                <div className="mt-3 flex items-center gap-2.5">
                  {r.items[ri % r.items.length].photo ? <img src={r.items[ri % r.items.length].photo} alt="" className="size-9 rounded-full object-cover" /> : <span className="grid size-9 place-items-center rounded-full text-sm font-bold" style={{ background: 'var(--bz-soft)' }}>{r.items[ri % r.items.length].author.slice(0, 1)}</span>}
                  <span className="text-[13.5px] font-bold">{r.items[ri % r.items.length].author}</span>
                  {r.items.length > 1 && <button onClick={() => setRi((v) => v + 1)} className="ml-auto grid size-9 place-items-center rounded-full" style={{ boxShadow: 'inset 0 0 0 1px var(--bz-line)' }} aria-label="Next review"><ChevronRight size={17} /></button>}
                </div>
              </motion.div>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}

// ------------------------------------------------------------------ location

function Location() {
  const s = useSite()
  return (
    <section className={`${W} pt-12 @3xl:pt-16`}>
      <Head title="Our location" to="contact" link={s.pages.includes('contact') ? 'Contact us' : undefined} />
      <div data-a="up" className="grid gap-4 @3xl:grid-cols-2 @5xl:grid-cols-[1.2fr_1fr_1fr_1.1fr]">
        <MapCard className="min-h-56 overflow-hidden rounded-[var(--bz-r)]" />
        <div className={`${card} p-5`}>
          <div className="bz-h text-[1.1rem] font-bold">Visit us</div>
          <div className="bz-muted mt-3 grid gap-2.5 text-[13px]">
            {s.address && <span className="flex items-start gap-2"><MapPin size={15} className="mt-0.5 shrink-0" style={{ color: 'var(--bz-a)' }} /> {s.address}</span>}
            {s.phone && <a href={telHref(s.phone)} className="flex items-center gap-2"><Phone size={15} style={{ color: 'var(--bz-a)' }} /> {s.phone}</a>}
            {s.c.contact.email && <a href={`mailto:${s.c.contact.email}`} className="flex items-center gap-2"><Mail size={15} style={{ color: 'var(--bz-a)' }} /> {s.c.contact.email}</a>}
          </div>
          <div className="mt-4 flex gap-2">{socialLinks(s).map((x) => <a key={x.label} href={x.href} target="_blank" rel="noreferrer" aria-label={x.label} className="grid size-9 place-items-center rounded-full" style={{ boxShadow: 'inset 0 0 0 1px var(--bz-line)' }}>{x.icon}</a>)}</div>
        </div>
        <div className={`${card} flex flex-col p-5`}>
          <div className="bz-h flex items-center gap-2 text-[1.1rem] font-bold"><Clock size={17} /> Opening hours</div>
          <div className="mt-2 text-[13px]"><HoursList /></div>
          <a href={directionsUrl(s)} target="_blank" rel="noreferrer" className="bz-btn mt-auto h-10 w-full text-[13px]" style={{ boxShadow: 'inset 0 0 0 1.5px var(--bz-p)' }}><Navigation size={15} /> Get directions</a>
        </div>
        <div className="relative hidden min-h-56 overflow-hidden rounded-[var(--bz-r)] @5xl:block" style={{ background: 'var(--bz-soft)' }}>
          {(s.c.cover || s.gallery[0]) && <img src={s.c.cover || s.gallery[0]} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />}
        </div>
      </div>
    </section>
  )
}

export function MarketHome() {
  return (
    <>
      <Hero />
      <Categories />
      <Popular />
      <AboutRow />
      <SpecialRow />
      <Location />
    </>
  )
}

// ------------------------------------------------------------------ page banner

export function MarketBanner({ page, title, sub, image }: { page: PageId; title: string; sub?: string; image?: string }) {
  const s = useSite()
  useScriptFont()
  return (
    <section className="relative overflow-hidden">
      <div aria-hidden className="absolute -top-20 -right-24 aspect-square w-[42cqw] max-w-[460px] rounded-full" style={{ background: 'color-mix(in srgb, var(--bz-p) 85%, var(--bz-bg))' }} />
      <div className={`${W} relative grid items-center gap-8 py-10 @3xl:py-14 ${image ? '@4xl:grid-cols-[1.3fr_1fr]' : ''}`}>
        <div>
          <nav aria-label="Breadcrumb" className="bz-muted mb-3 flex items-center gap-1.5 text-xs font-semibold">
            <PageLink to="home" className="bz-link">Home</PageLink><ChevronRight size={12} /><span>{pageLabel(s.tpl, page)}</span>
          </nav>
          <Scripted as="h1" text={title.replace(/\s*\n\s*/g, ' ')} className="text-[clamp(2.3rem,6cqw,4.2rem)] leading-[1.04] font-extrabold tracking-tight" />
          {sub && <p data-a="up" className="bz-muted mt-4 max-w-xl text-[1.02rem]">{sub}</p>}
        </div>
        {image && <div data-a="scale" className="relative hidden @4xl:block"><div className="mx-auto aspect-square w-full max-w-[320px] overflow-hidden rounded-full shadow-2xl ring-[10px] ring-white"><img src={image} alt="" className="size-full object-cover" /></div></div>}
      </div>
    </section>
  )
}

// ------------------------------------------------------------------ footer

export function MarketFooter() {
  const s = useSite()
  const c = s.c
  const x = classicText(s).banner
  const pic = x.image || s.featured.find((m) => m.image)?.image || ''
  return (
    <footer className="pt-14 pb-28 @3xl:pt-20 @3xl:pb-10">
      {c.classic.banner.on && (
        <div className={W}>
          <div data-a="scale" className="relative grid items-center gap-6 overflow-hidden p-6 @3xl:grid-cols-[1.4fr_1fr] @3xl:p-10" style={{ background: 'color-mix(in srgb, var(--bz-p) 16%, var(--bz-bg))', borderRadius: 'calc(var(--bz-r) + 6px)' }}>
            <div className="relative">
              <Scripted text={x.title.replace(/\s*\n\s*/g, ' ')} className="text-[clamp(1.8rem,4cqw,2.8rem)] leading-tight font-extrabold" />
              <p className="bz-muted mt-3 max-w-lg">{x.text}</p>
              <div className="mt-6 flex flex-wrap gap-2.5">
                <PageLink data-h="magnet" to="menu" className="bz-btn bz-arrow h-12 px-6" style={{ background: 'var(--bz-fg)', color: 'var(--bz-bg)', borderRadius: 14 }}><ShoppingBag size={17} /> {x.button} <ArrowRight size={16} /></PageLink>
                {c.contact.whatsapp && <a href={waHref(c.contact.whatsapp, `Hi ${s.name}!`)} target="_blank" rel="noreferrer" className="bz-btn h-12 px-6" style={{ background: 'var(--bz-fg)', color: 'var(--bz-bg)', borderRadius: 14 }}><WhatsApp size={17} /> WhatsApp us</a>}
              </div>
              <div className="bz-muted mt-5 flex flex-wrap gap-4 text-[13px] font-semibold">
                {c.ordering.delivery && s.canOrder && <span className="flex items-center gap-1.5"><Bike size={15} /> Home delivery</span>}
                {c.ordering.pickup && s.canOrder && <span className="flex items-center gap-1.5"><Store size={15} /> Pickup</span>}
              </div>
            </div>
            {pic && <div className="relative mx-auto hidden aspect-square w-full max-w-64 overflow-hidden rounded-full shadow-2xl ring-8 ring-white @3xl:block"><img src={pic} alt="" loading="lazy" className="size-full object-cover" /></div>}
          </div>
        </div>
      )}
      <div className={`${W} mt-14 grid gap-10 @3xl:grid-cols-[1.4fr_1fr_1fr_1.3fr]`}>
        <div>
          <Brand />
          {c.tagline && <p className="bz-muted mt-3 max-w-xs text-sm">{c.tagline}</p>}
          <div className="mt-4 flex gap-2">{socialLinks(s).map((x) => <a key={x.label} href={x.href} target="_blank" rel="noreferrer" aria-label={x.label} className="grid size-9 place-items-center rounded-full" style={{ boxShadow: 'inset 0 0 0 1px var(--bz-line)' }}>{x.icon}</a>)}</div>
        </div>
        <FootCol title="Quick links">{s.pages.map((p) => <PageLink key={p} to={p} className="bz-link w-fit">{pageLabel(s.tpl, p)}</PageLink>)}</FootCol>
        <FootCol title="Our menu">{s.cats.slice(0, 6).map((g) => <PageLink key={g.cat.id} to="menu" cat={g.cat.id} className="bz-link w-fit">{g.cat.name}</PageLink>)}</FootCol>
        <FootCol title="Contact us">
          {s.address && <span className="flex items-start gap-2"><MapPin size={14} className="mt-0.5 shrink-0" style={{ color: 'var(--bz-a)' }} /> {s.address}</span>}
          {s.phone && <a href={telHref(s.phone)} className="flex items-center gap-2"><Phone size={14} style={{ color: 'var(--bz-a)' }} /> {s.phone}</a>}
          {c.contact.email && <a href={`mailto:${c.contact.email}`} className="flex items-center gap-2"><Mail size={14} style={{ color: 'var(--bz-a)' }} /> {c.contact.email}</a>}
          <span className="flex items-center gap-2"><Clock size={14} style={{ color: 'var(--bz-a)' }} /> {s.hours.label}</span>
        </FootCol>
      </div>
      <div className={`${W} bz-faint mt-10 flex flex-wrap items-center justify-between gap-2 border-t pt-5 text-xs`} style={{ borderColor: 'var(--bz-line)' }}>
        <span>© {new Date().getFullYear()} {s.name}</span>
        <a href="https://bitechez.com" target="_blank" rel="noreferrer" className="hover:underline">Website by BiteChez</a>
      </div>
    </footer>
  )
}

function FootCol({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <div className="bz-h text-[15px] font-bold">{title}</div>
      <div className="bz-muted mt-3 grid gap-2 text-sm">{children}</div>
    </div>
  )
}
