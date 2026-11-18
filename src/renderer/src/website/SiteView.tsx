import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ShoppingBag, Search, X, Plus, Minus, MapPin, Phone, Clock, Star, ChevronLeft, ChevronRight, ArrowRight, Leaf, Mail, Navigation, Sparkles, Tag, Bike, Store, Copy, Check, Menu as MenuIcon } from 'lucide-react'
import './kit.css'
import { type SiteData, type SiteItem, type SectionKey, themeVars, ensureFonts, openState, fmtTime, DAY_NAMES, inr } from './types'
import { useCart, cartTotals, linePrice } from './cart'
import { Instagram, Facebook, Youtube, WhatsApp, GoogleWord, GoogleG } from './icons'
import Checkout from './Checkout'
import Track from './Track'

// One restaurant's website: hero, offers, menu with ordering, about, gallery, Google reviews, hours and map.
// The same component is the live site and the preview in More tools › Website. Layout follows the width of the
// page (container queries), so the phone preview in the editor looks exactly like a real phone.

const ease = [0.22, 1, 0.36, 1] as const
const reveal = { initial: { opacity: 0, y: 24 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: '-60px' }, transition: { duration: 0.6, ease } }

const telHref = (p: string) => `tel:${p.replace(/[^\d+]/g, '')}`
const waHref = (p: string, text = '') => `https://wa.me/${(p.replace(/\D/g, '').length === 10 ? '91' : '') + p.replace(/\D/g, '')}${text ? `?text=${encodeURIComponent(text)}` : ''}`

function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${value.toFixed(1)} out of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className="relative inline-block" style={{ width: size, height: size }}>
          <Star size={size} className="absolute inset-0" style={{ color: 'var(--bz-line)' }} fill="currentColor" strokeWidth={0} />
          <span className="absolute inset-0 overflow-hidden" style={{ width: `${Math.max(0, Math.min(1, value - i + 1)) * 100}%` }}>
            <Star size={size} style={{ color: '#f5b301' }} fill="currentColor" strokeWidth={0} />
          </span>
        </span>
      ))}
    </span>
  )
}

function Dish({ m, className, big }: { m: SiteItem; className?: string; big?: boolean }) {
  const [broken, setBroken] = useState(false)
  if (m.image && !broken) return <img src={m.image} alt={m.name} loading="lazy" onError={() => setBroken(true)} className={`h-full w-full object-cover ${className ?? ''}`} />
  return (
    <div className={`grid h-full w-full place-items-center ${className ?? ''}`} style={{ background: `radial-gradient(circle at 30% 25%, hsl(${m.hue} 85% 92% / 0.9), hsl(${m.hue} 60% 78% / 0.9))` }}>
      <span style={{ fontSize: big ? 72 : 44, filter: 'drop-shadow(0 6px 10px rgb(0 0 0 / 0.18))' }}>{m.emoji}</span>
    </div>
  )
}

function SectionHead({ kicker, title, sub, align = 'left', right }: { kicker?: string; title: ReactNode; sub?: string; align?: 'left' | 'center'; right?: ReactNode }) {
  return (
    <motion.div {...reveal} className={`mb-8 flex flex-wrap items-end gap-4 ${align === 'center' ? 'justify-center text-center' : 'justify-between'}`}>
      <div className={align === 'center' ? 'mx-auto max-w-2xl' : 'max-w-2xl'}>
        {kicker && <div className="mb-2 text-xs font-bold tracking-[0.18em] uppercase" style={{ color: 'var(--bz-p)' }}>{kicker}</div>}
        <h2 className="bz-h text-[clamp(1.9rem,5.2cqw,3.1rem)] font-semibold">{title}</h2>
        {sub && <p className="bz-muted mt-3 text-[1.02rem]">{sub}</p>}
      </div>
      {right}
    </motion.div>
  )
}

// ------------------------------------------------------------------ the page

export default function SiteView({ data, preview = false }: { data: SiteData; preview?: boolean }) {
  const c = data.config
  const t = c.theme
  const vars = useMemo(() => themeVars(t) as CSSProperties, [t])
  useEffect(() => ensureFonts(t), [t.headingFont, t.bodyFont]) // eslint-disable-line react-hooks/exhaustive-deps

  const cart = useCart()
  useEffect(() => cart.init(data.slug, !preview), [data.slug, preview]) // eslint-disable-line react-hooks/exhaustive-deps

  const [item, setItem] = useState<SiteItem | null>(null)
  const [cartOpen, setCartOpen] = useState(false)
  const [track, setTrack] = useState<{ id: string; token: string } | null>(null)
  const [navOpen, setNavOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  // Order tracking lives at #/order/<id>?t=<token>, so a refresh or a shared link opens it again.
  useEffect(() => {
    if (preview) return
    const read = () => {
      const m = location.hash.match(/^#\/order\/([0-9a-f-]{36})\?t=([\w-]+)/)
      setTrack(m ? { id: m[1], token: m[2] } : null)
    }
    read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [preview])

  const name = c.name || data.restaurant.name
  const hours = openState(c.hours)
  const phone = data.outlet?.phone || c.contact.phone
  const address = data.outlet?.address || c.contact.address
  const canOrder = data.ordering.available
  const reviews = c.reviews.show && data.reviews && data.reviews.total > 0 ? data.reviews : null
  const gallery = c.gallery.filter(Boolean)
  const heroImg = c.cover || gallery[0] || data.menu.find((m) => m.image)?.image || ''
  const heroStyle = t.hero === 'minimal' || !heroImg ? 'minimal' : t.hero

  const totals = cartTotals(data.menu, cart.lines, { gstRate: data.outlet?.gstRate ?? 5, mode: 'delivery', deliveryFee: 0, freeAbove: 0 })
  const qtyOf = (id: string) => cart.lines.filter((l) => l.id === id).reduce((s, l) => s + l.qty, 0)

  const go = (id: string) => {
    setNavOpen(false)
    rootRef.current?.querySelector(`#bz-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  const add = (m: SiteItem) => {
    if (m.variants.length || m.addOns.length) return setItem(m)
    cart.add({ id: m.id, addOns: [], qty: 1 })
  }

  const show = (k: SectionKey) => {
    if (!c.sections[k]) return false
    if (k === 'offers') return c.offers.length > 0
    if (k === 'about') return !!c.about.trim()
    if (k === 'gallery') return gallery.length > 0
    if (k === 'reviews') return !!reviews
    if (k === 'menu') return data.menu.length > 0
    return true
  }
  const sections = c.order.filter(show)
  const navLinks = sections.filter((k) => k !== 'offers').map((k) => ({ id: k, label: k === 'menu' ? 'Menu' : k === 'about' ? 'About' : k === 'gallery' ? 'Gallery' : k === 'reviews' ? 'Reviews' : 'Visit us' }))

  return (
    <div ref={rootRef} className={`bz-root relative min-h-full ${t.buttons === 'outline' ? 'bz-outline' : ''}`} style={vars}>
      {c.announcement.active && c.announcement.text && (
        <div className="px-4 py-2 text-center text-[13px] font-semibold" style={{ background: 'var(--bz-a)', color: 'var(--bz-a-fg)' }}>{c.announcement.text}</div>
      )}

      {/* ---------------------------------------------------------------- navigation */}
      <header className="sticky top-0 z-30 border-b" style={{ background: `color-mix(in srgb, var(--bz-bg) 84%, transparent)`, backdropFilter: 'blur(14px) saturate(1.4)', WebkitBackdropFilter: 'blur(14px) saturate(1.4)', borderColor: 'var(--bz-line)' }}>
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 @3xl:px-6">
          <button onClick={() => (rootRef.current?.scrollIntoView({ behavior: 'smooth' }), window.scrollTo({ top: 0, behavior: 'smooth' }))} className="flex min-w-0 items-center gap-2.5 text-left">
            {c.logo ? <img src={c.logo} alt="" className="size-9 shrink-0 object-cover" style={{ borderRadius: 'var(--bz-r-sm)' }} /> : <span className="bz-h grid size-9 shrink-0 place-items-center text-lg font-bold" style={{ background: 'var(--bz-p)', color: 'var(--bz-p-fg)', borderRadius: 'var(--bz-r-sm)' }}>{name.slice(0, 1)}</span>}
            <span className="bz-h truncate text-[1.15rem] font-semibold">{name}</span>
          </button>
          <nav className="ml-auto hidden items-center gap-1 @4xl:flex">
            {navLinks.map((l) => (
              <button key={l.id} onClick={() => go(l.id)} className="bz-muted rounded-full px-3.5 py-2 text-sm font-semibold transition hover:opacity-100" style={{ color: 'var(--bz-fg)', opacity: 0.75 }}>{l.label}</button>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2 @4xl:ml-2">
            {canOrder && data.menu.length > 0 && (
              <button onClick={() => (totals.count ? setCartOpen(true) : go('menu'))} className="bz-btn bz-btn-p h-10 px-4 text-sm">
                <ShoppingBag size={16} />
                <span className="hidden @md:inline">{totals.count ? 'Cart' : 'Order online'}</span>
                {totals.count > 0 && <span key={totals.count} className="bz-pop grid h-5 min-w-5 place-items-center rounded-full px-1 text-[11px] font-bold" style={{ background: 'var(--bz-p-fg)', color: 'var(--bz-p)' }}>{totals.count}</span>}
              </button>
            )}
            {navLinks.length > 0 && (
              <button onClick={() => setNavOpen((v) => !v)} className="grid size-10 place-items-center rounded-full @4xl:hidden" style={{ boxShadow: 'inset 0 0 0 1px var(--bz-line)' }} aria-label="Menu">
                {navOpen ? <X size={18} /> : <MenuIcon size={18} />}
              </button>
            )}
          </div>
        </div>
        <AnimatePresence>
          {navOpen && (
            <motion.nav initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease }} className="overflow-hidden border-t @4xl:hidden" style={{ borderColor: 'var(--bz-line)' }}>
              <div className="grid gap-1 px-4 py-3">
                {navLinks.map((l) => (
                  <button key={l.id} onClick={() => go(l.id)} className="bz-h flex items-center justify-between py-2.5 text-left text-xl font-semibold">{l.label}<ArrowRight size={18} className="bz-faint" /></button>
                ))}
              </div>
            </motion.nav>
          )}
        </AnimatePresence>
      </header>

      {/* ---------------------------------------------------------------- hero */}
      <Hero data={data} style={heroStyle} img={heroImg} name={name} hours={hours} reviews={reviews} canOrder={canOrder} onOrder={() => go('menu')} onVisit={() => go('visit')} phone={phone} />

      {sections.map((k) => (
        <section key={k} id={`bz-${k}`} className="scroll-mt-16">
          {k === 'offers' && <Offers offers={c.offers} />}
          {k === 'menu' && <MenuSection data={data} canOrder={canOrder} qtyOf={qtyOf} onAdd={add} onDec={(m) => {
            const l = [...cart.lines].reverse().find((x) => x.id === m.id)
            if (l) cart.setQty(l.key, l.qty - 1)
          }} />}
          {k === 'about' && <About data={data} img={gallery[1] || gallery[0] || heroImg} name={name} reviews={reviews} />}
          {k === 'gallery' && <Gallery images={gallery} name={name} />}
          {k === 'reviews' && reviews && <ReviewsSection r={reviews} writeUrl={data.outlet?.googleReviewUrl} />}
          {k === 'visit' && <Visit data={data} name={name} address={address} phone={phone} />}
        </section>
      ))}

      <Footer data={data} name={name} phone={phone} onGo={go} links={navLinks} />

      {/* ---------------------------------------------------------------- floating cart bar (phones) */}
      <AnimatePresence>
        {canOrder && totals.count > 0 && !cartOpen && (
          <motion.div initial={{ y: 90, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 90, opacity: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 34 }} className={`${preview ? 'absolute' : 'fixed'} inset-x-0 bottom-0 z-40 p-3 @3xl:hidden`} style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
            <button onClick={() => setCartOpen(true)} className="bz-btn bz-btn-p h-14 w-full justify-between px-5 text-base shadow-2xl">
              <span className="flex items-center gap-2"><ShoppingBag size={18} /> {totals.count} item{totals.count > 1 ? 's' : ''} · {inr(totals.subtotal)}</span>
              <span className="flex items-center gap-1">View cart <ArrowRight size={18} /></span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <ItemSheet item={item} onClose={() => setItem(null)} preview={preview} />
      <Checkout open={cartOpen} onClose={() => setCartOpen(false)} data={data} preview={preview} hoursOpen={hours.open} hoursLabel={hours.label} onPlaced={(o) => {
        setCartOpen(false)
        if (!preview) location.hash = `#/order/${o.id}?t=${o.token}`
      }} />
      <AnimatePresence>{track && <Track key={track.id} id={track.id} token={track.token} data={data} phone={phone} onClose={() => (history.replaceState(null, '', location.pathname + location.search), setTrack(null))} />}</AnimatePresence>
    </div>
  )
}

// ------------------------------------------------------------------ hero

function Hero({ data, style, img, name, hours, reviews, canOrder, onOrder, onVisit, phone }: { data: SiteData; style: 'image' | 'split' | 'minimal'; img: string; name: string; hours: { open: boolean; label: string }; reviews: SiteData['reviews']; canOrder: boolean; onOrder: () => void; onVisit: () => void; phone: string }) {
  const c = data.config
  const cuisines = data.restaurant.cuisines?.slice(0, 3).join(' · ')
  const chips = (
    <div className="flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold" style={style === 'image' ? { background: 'rgb(255 255 255 / 0.16)', color: '#fff', backdropFilter: 'blur(8px)' } : { background: 'var(--bz-soft)' }}>
        <span className="size-2 rounded-full" style={{ background: hours.open ? '#22c55e' : '#f97316' }} /> {hours.open ? hours.label : hours.label}
      </span>
      {reviews && (
        <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold" style={style === 'image' ? { background: 'rgb(255 255 255 / 0.16)', color: '#fff', backdropFilter: 'blur(8px)' } : { background: 'var(--bz-soft)' }}>
          <Star size={13} fill="#f5b301" strokeWidth={0} /> {reviews.rating.toFixed(1)} <span className="opacity-75">({reviews.total.toLocaleString('en-IN')} Google reviews)</span>
        </span>
      )}
      {cuisines && style !== 'image' && <span className="bz-muted text-[13px] font-semibold">{cuisines}</span>}
    </div>
  )
  const ctas = (light: boolean) => (
    <div className="flex flex-wrap gap-3">
      {canOrder && data.menu.length > 0 ? (
        <button onClick={onOrder} className="bz-btn bz-btn-p h-13 px-6 text-base">Order online <ArrowRight size={18} /></button>
      ) : data.menu.length > 0 ? (
        <button onClick={onOrder} className="bz-btn bz-btn-p h-13 px-6 text-base">See the menu <ArrowRight size={18} /></button>
      ) : null}
      {phone ? (
        <a href={telHref(phone)} className={`bz-btn h-13 px-6 text-base ${light ? 'bz-btn-glass' : 'bz-btn-o'}`}><Phone size={17} /> Call</a>
      ) : (
        <button onClick={onVisit} className={`bz-btn h-13 px-6 text-base ${light ? 'bz-btn-glass' : 'bz-btn-o'}`}><MapPin size={17} /> Visit us</button>
      )}
    </div>
  )

  if (style === 'image')
    return (
      <div className="relative isolate overflow-hidden">
        <motion.img src={img} alt="" initial={{ scale: 1.08 }} animate={{ scale: 1 }} transition={{ duration: 1.6, ease }} className="absolute inset-0 -z-10 h-full w-full object-cover" />
        <div className="bz-hero-shade absolute inset-0 -z-10" />
        <div className="mx-auto flex min-h-[min(88vh,760px)] max-w-6xl flex-col justify-end px-4 pt-28 pb-12 text-white @3xl:px-6 @3xl:pb-16">
          {c.logo && <motion.img initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease }} src={c.logo} alt="" className="mb-5 size-16 object-cover shadow-xl ring-2 ring-white/40" style={{ borderRadius: 'var(--bz-r)' }} />}
          <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.1, ease }}>
            {cuisines && <div className="mb-3 text-xs font-bold tracking-[0.2em] text-white/80 uppercase">{cuisines}</div>}
            <h1 className="bz-h max-w-4xl text-[clamp(2.7rem,9cqw,6.2rem)] font-semibold">{name}</h1>
            {c.tagline && <p className="mt-4 max-w-2xl text-[clamp(1.05rem,2.4cqw,1.35rem)] text-white/88">{c.tagline}</p>}
          </motion.div>
          <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.22, ease }} className="mt-7 space-y-5">
            {ctas(true)}
            {chips}
          </motion.div>
        </div>
      </div>
    )

  if (style === 'split')
    return (
      <div className="bz-grain">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 @3xl:grid-cols-[1.05fr_1fr] @3xl:px-6 @3xl:py-20">
          <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease }} className="space-y-6">
            {chips}
            <h1 className="bz-h text-[clamp(2.6rem,7.5cqw,5.4rem)] font-semibold">{name}</h1>
            {c.tagline && <p className="bz-muted max-w-xl text-[clamp(1.05rem,2.2cqw,1.3rem)]">{c.tagline}</p>}
            {ctas(false)}
          </motion.div>
          <motion.div initial={{ opacity: 0, scale: 0.94, rotate: 2 }} animate={{ opacity: 1, scale: 1, rotate: 0 }} transition={{ duration: 0.9, ease }} className="relative">
            <div className="absolute -inset-3 -z-0 rotate-3" style={{ background: 'var(--bz-soft-a)', borderRadius: 'calc(var(--bz-r) * 1.6)' }} />
            <img src={img} alt="" className="relative aspect-[4/3.6] w-full object-cover shadow-2xl" style={{ borderRadius: 'calc(var(--bz-r) * 1.6)' }} />
          </motion.div>
        </div>
      </div>
    )

  return (
    <div className="bz-grain">
      <div className="mx-auto max-w-4xl px-4 py-16 text-center @3xl:py-24">
        <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease }} className="flex flex-col items-center gap-6">
          {c.logo && <img src={c.logo} alt="" className="size-20 object-cover shadow-lg" style={{ borderRadius: 'var(--bz-r)' }} />}
          <h1 className="bz-h text-[clamp(2.7rem,9cqw,6rem)] font-semibold">{name}</h1>
          {c.tagline && <p className="bz-muted max-w-2xl text-[clamp(1.05rem,2.4cqw,1.35rem)]">{c.tagline}</p>}
          {ctas(false)}
          {chips}
        </motion.div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ offers

function Offers({ offers }: { offers: SiteData['config']['offers'] }) {
  const [copied, setCopied] = useState('')
  return (
    <div className="mx-auto max-w-6xl px-4 pt-12 @3xl:px-6 @3xl:pt-16">
      <div className="bz-noscroll -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 @3xl:mx-0 @3xl:grid @3xl:grid-cols-3 @3xl:px-0">
        {offers.map((o, i) => (
          <motion.div key={i} {...reveal} transition={{ ...reveal.transition, delay: i * 0.06 }} className="relative min-w-[78%] snap-start overflow-hidden p-5 @md:min-w-[60%] @3xl:min-w-0" style={{ background: i % 2 ? 'var(--bz-soft-a)' : 'var(--bz-soft)', borderRadius: 'var(--bz-r)' }}>
            <Sparkles size={64} className="absolute -top-3 -right-3 opacity-10" />
            <div className="flex items-center gap-2 text-xs font-bold tracking-wider uppercase" style={{ color: 'var(--bz-p)' }}><Tag size={13} /> Offer</div>
            <div className="bz-h mt-2 text-2xl font-semibold">{o.title}</div>
            {o.text && <p className="bz-muted mt-1.5 text-sm">{o.text}</p>}
            {o.code && (
              <button onClick={() => (navigator.clipboard?.writeText(o.code).catch(() => {}), setCopied(o.code), setTimeout(() => setCopied(''), 1600))} className="mt-4 inline-flex items-center gap-2 rounded-full border border-dashed px-3 py-1.5 font-mono text-sm font-bold" style={{ borderColor: 'var(--bz-p)', color: 'var(--bz-p)' }}>
                {o.code} {copied === o.code ? <Check size={14} /> : <Copy size={14} />}
              </button>
            )}
          </motion.div>
        ))}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ menu

function MenuSection({ data, canOrder, qtyOf, onAdd, onDec }: { data: SiteData; canOrder: boolean; qtyOf: (id: string) => number; onAdd: (m: SiteItem) => void; onDec: (m: SiteItem) => void }) {
  const layout = data.config.theme.menuLayout
  const [q, setQ] = useState('')
  const [veg, setVeg] = useState(false)
  const [active, setActive] = useState(data.categories[0]?.id ?? '')
  const refs = useRef<Record<string, HTMLDivElement | null>>({})
  const bar = useRef<HTMLDivElement>(null)
  const hasNonVeg = data.menu.some((m) => !m.veg)

  const groups = useMemo(() => {
    const term = q.trim().toLowerCase()
    return data.categories
      .map((cat) => ({ cat, items: data.menu.filter((m) => m.category === cat.id && (!veg || m.veg) && (!term || m.name.toLowerCase().includes(term) || m.description.toLowerCase().includes(term))) }))
      .filter((g) => g.items.length)
  }, [data.menu, data.categories, q, veg])

  useEffect(() => {
    const io = new IntersectionObserver((es) => {
      const hit = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
      if (hit) setActive((hit.target as HTMLElement).dataset.cat ?? '')
    }, { rootMargin: '-120px 0px -60% 0px' })
    Object.values(refs.current).forEach((el) => el && io.observe(el))
    return () => io.disconnect()
  }, [groups])
  useEffect(() => {
    // Slide the chip bar sideways only: scrollIntoView would also scroll the page.
    const el = bar.current
    const chip = el?.querySelector<HTMLElement>(`[data-chip="${active}"]`)
    if (el && chip) el.scrollTo({ left: chip.offsetLeft - (el.clientWidth - chip.offsetWidth) / 2, behavior: 'smooth' })
  }, [active])

  return (
    <div className="mx-auto max-w-6xl px-4 pt-16 pb-6 @3xl:px-6 @3xl:pt-24">
      <SectionHead kicker={canOrder ? 'Order online' : 'Our menu'} title={canOrder ? <>Hungry? <span className="bz-underline">Order in a few taps</span></> : 'The menu'} sub={canOrder ? `Fresh from our kitchen. Pay online${data.config.ordering.delivery ? ', get it delivered' : ''}${data.config.ordering.pickup ? `${data.config.ordering.delivery ? ' or' : ','} pick it up` : ''}.` : undefined} />
      <div className="sticky top-16 z-20 -mx-4 mb-6 px-4 py-3 @3xl:mx-0 @3xl:px-0" style={{ background: 'color-mix(in srgb, var(--bz-bg) 92%, transparent)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)' }}>
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1 @3xl:max-w-xs">
            <Search size={16} className="bz-faint absolute top-1/2 left-3.5 -translate-y-1/2" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search dishes" className="bz-input h-10 rounded-full pl-10" />
          </div>
          {hasNonVeg && (
            <button onClick={() => setVeg((v) => !v)} className="bz-chip h-10" data-on={veg}><Leaf size={14} /> Veg only</button>
          )}
        </div>
        <div ref={bar} className="bz-noscroll relative mt-3 flex gap-2 overflow-x-auto">
          {groups.map((g) => (
            <button key={g.cat.id} data-chip={g.cat.id} data-on={active === g.cat.id} onClick={() => refs.current[g.cat.id]?.scrollIntoView({ behavior: 'smooth', block: 'start' })} className="bz-chip">
              {g.cat.emoji && <span>{g.cat.emoji}</span>} {g.cat.name} <span className="opacity-50">{g.items.length}</span>
            </button>
          ))}
        </div>
      </div>

      {!groups.length && <div className="bz-muted py-16 text-center">Nothing matches “{q}”.</div>}
      <div className="space-y-12">
        {groups.map((g) => (
          <div key={g.cat.id} ref={(el) => { refs.current[g.cat.id] = el }} data-cat={g.cat.id} className="scroll-mt-44">
            <h3 className="bz-h mb-5 flex items-baseline gap-3 text-[1.7rem] font-semibold">{g.cat.name}<span className="bz-faint font-sans text-sm font-semibold">{g.items.length} item{g.items.length > 1 ? 's' : ''}</span></h3>
            <div className={layout === 'grid' ? 'grid gap-4 @xl:grid-cols-2 @5xl:grid-cols-3' : 'grid gap-x-8 @4xl:grid-cols-2'}>
              {g.items.map((m, i) => (
                <ItemCard key={m.id} m={m} i={i} layout={layout} qty={qtyOf(m.id)} canOrder={canOrder} onAdd={() => onAdd(m)} onDec={() => onDec(m)} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function AddControl({ m, qty, onAdd, onDec, className }: { m: SiteItem; qty: number; onAdd: () => void; onDec: () => void; className?: string }) {
  const custom = m.variants.length > 0 || m.addOns.length > 0
  if (qty > 0 && !custom)
    return (
      <div className={`inline-flex h-10 items-center overflow-hidden shadow-lg ${className ?? ''}`} style={{ background: 'var(--bz-p)', color: 'var(--bz-p-fg)', borderRadius: 'var(--bz-btn-r)' }}>
        <button onClick={onDec} className="grid size-10 place-items-center" aria-label="Remove one"><Minus size={16} /></button>
        <motion.span key={qty} initial={{ y: -8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="w-6 text-center text-sm font-bold">{qty}</motion.span>
        <button onClick={onAdd} className="grid size-10 place-items-center" aria-label="Add one"><Plus size={16} /></button>
      </div>
    )
  return (
    <button onClick={onAdd} className={`bz-btn h-10 px-4 text-sm shadow-lg ${className ?? ''}`} style={{ background: 'var(--bz-bg)', color: 'var(--bz-p)', boxShadow: '0 6px 18px -8px rgb(0 0 0 / 0.35), inset 0 0 0 1.5px var(--bz-p)' }}>
      {qty > 0 ? <>{qty} added · <Plus size={15} /></> : <>Add <Plus size={15} /></>}
    </button>
  )
}

function ItemCard({ m, i, layout, qty, canOrder, onAdd, onDec }: { m: SiteItem; i: number; layout: 'grid' | 'list'; qty: number; canOrder: boolean; onAdd: () => void; onDec: () => void }) {
  const from = m.variants.length ? Math.min(...m.variants.map((v) => v.price)) : m.price
  const price = <span className="font-bold">{m.variants.length ? <span className="bz-muted mr-1 text-xs font-semibold">from</span> : null}{inr(from)}</span>
  if (layout === 'list')
    return (
      <motion.div {...reveal} transition={{ ...reveal.transition, delay: Math.min(i, 6) * 0.04 }} className="flex gap-4 border-b py-5" style={{ borderColor: 'var(--bz-line)' }}>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2"><span className="bz-veg" data-veg={m.veg} />{m.tag && <span className="text-[11px] font-bold tracking-wide uppercase" style={{ color: 'var(--bz-a)' }}>{m.tag}</span>}</div>
          <div className="mt-1.5 text-[1.05rem] font-semibold">{m.name}</div>
          <div className="mt-1">{price}</div>
          {m.description && <p className="bz-muted mt-2 line-clamp-2 text-sm">{m.description}</p>}
        </div>
        <div className="relative w-32 shrink-0 @md:w-36">
          <div className="aspect-square overflow-hidden" style={{ borderRadius: 'var(--bz-r)' }}><Dish m={m} /></div>
          {canOrder && <div className="absolute inset-x-0 -bottom-3 flex justify-center"><AddControl m={m} qty={qty} onAdd={onAdd} onDec={onDec} /></div>}
        </div>
      </motion.div>
    )
  return (
    <motion.div {...reveal} transition={{ ...reveal.transition, delay: Math.min(i, 6) * 0.04 }} whileHover={{ y: -4 }} className="bz-card group flex flex-col overflow-hidden">
      <div className="relative aspect-[16/11] overflow-hidden">
        <div className="h-full w-full transition duration-700 group-hover:scale-105"><Dish m={m} /></div>
        {m.tag && <span className="absolute top-3 left-3 rounded-full px-2.5 py-1 text-[11px] font-bold tracking-wide uppercase shadow" style={{ background: 'var(--bz-a)', color: 'var(--bz-a-fg)' }}>{m.tag}</span>}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start gap-2"><span className="bz-veg mt-1" data-veg={m.veg} /><div className="min-w-0 flex-1 text-[1.04rem] leading-snug font-semibold">{m.name}</div></div>
        {m.description && <p className="bz-muted mt-1.5 line-clamp-2 text-sm">{m.description}</p>}
        <div className="mt-auto flex items-center justify-between gap-3 pt-4">
          <span className="text-[1.05rem]">{price}</span>
          {canOrder && <AddControl m={m} qty={qty} onAdd={onAdd} onDec={onDec} />}
        </div>
      </div>
    </motion.div>
  )
}

// ------------------------------------------------------------------ item options (size, add-ons, note)

function ItemSheet({ item, onClose, preview }: { item: SiteItem | null; onClose: () => void; preview: boolean }) {
  const add = useCart((s) => s.add)
  const [variant, setVariant] = useState('')
  const [adds, setAdds] = useState<string[]>([])
  const [qty, setQty] = useState(1)
  const [note, setNote] = useState('')
  useEffect(() => {
    if (item) (setVariant(item.variants[0]?.id ?? ''), setAdds([]), setQty(1), setNote(''))
  }, [item])
  const unit = item ? (item.variants.find((v) => v.id === variant)?.price ?? item.price) + item.addOns.filter((a) => adds.includes(a.id)).reduce((s, a) => s + a.price, 0) : 0
  return (
    <Sheet open={!!item} onClose={onClose} preview={preview}>
      {item && (
        <div>
          <div className="relative -mx-5 -mt-5 mb-4 aspect-[16/9] overflow-hidden @xl:-mx-6 @xl:-mt-6"><Dish m={item} big /></div>
          <div className="flex items-start gap-2"><span className="bz-veg mt-1.5" data-veg={item.veg} /><h3 className="bz-h text-2xl font-semibold">{item.name}</h3></div>
          {item.description && <p className="bz-muted mt-2 text-sm">{item.description}</p>}
          {item.variants.length > 0 && (
            <div className="mt-5">
              <div className="mb-2 text-sm font-bold">Choose a size</div>
              <div className="grid gap-2">
                {item.variants.map((v) => (
                  <button key={v.id} onClick={() => setVariant(v.id)} className="flex items-center justify-between rounded-xl px-4 py-3 text-left text-sm font-semibold transition" style={{ boxShadow: `inset 0 0 0 ${variant === v.id ? 2 : 1.5}px ${variant === v.id ? 'var(--bz-p)' : 'var(--bz-line)'}`, background: variant === v.id ? 'var(--bz-soft)' : undefined }}>
                    <span className="flex items-center gap-3"><span className="grid size-5 place-items-center rounded-full" style={{ boxShadow: `inset 0 0 0 2px ${variant === v.id ? 'var(--bz-p)' : 'var(--bz-line)'}` }}>{variant === v.id && <span className="size-2.5 rounded-full" style={{ background: 'var(--bz-p)' }} />}</span>{v.name}</span>
                    <span>{inr(v.price)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {item.addOns.length > 0 && (
            <div className="mt-5">
              <div className="mb-2 text-sm font-bold">Add extras <span className="bz-faint font-semibold">(optional)</span></div>
              <div className="grid gap-2">
                {item.addOns.map((a) => {
                  const on = adds.includes(a.id)
                  return (
                    <button key={a.id} onClick={() => setAdds((x) => (on ? x.filter((y) => y !== a.id) : [...x, a.id]))} className="flex items-center justify-between rounded-xl px-4 py-3 text-left text-sm font-semibold" style={{ boxShadow: `inset 0 0 0 ${on ? 2 : 1.5}px ${on ? 'var(--bz-p)' : 'var(--bz-line)'}`, background: on ? 'var(--bz-soft)' : undefined }}>
                      <span className="flex items-center gap-3"><span className="grid size-5 place-items-center rounded-md" style={{ background: on ? 'var(--bz-p)' : undefined, color: 'var(--bz-p-fg)', boxShadow: on ? undefined : 'inset 0 0 0 2px var(--bz-line)' }}>{on && <Check size={13} strokeWidth={3} />}</span>{a.name}</span>
                      <span>+{inr(a.price)}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}
          <input value={note} onChange={(e) => setNote(e.target.value.slice(0, 140))} placeholder="Cooking note (less spicy, no onion…)" className="bz-input mt-5" />
          <div className="mt-5 flex items-center gap-3">
            <div className="inline-flex h-12 items-center rounded-full" style={{ boxShadow: 'inset 0 0 0 1.5px var(--bz-line)' }}>
              <button onClick={() => setQty((q) => Math.max(1, q - 1))} className="grid size-12 place-items-center" aria-label="Less"><Minus size={16} /></button>
              <span className="w-6 text-center font-bold">{qty}</span>
              <button onClick={() => setQty((q) => Math.min(50, q + 1))} className="grid size-12 place-items-center" aria-label="More"><Plus size={16} /></button>
            </div>
            <button onClick={() => (add({ id: item.id, variant: variant || undefined, addOns: adds, qty, note: note.trim() || undefined }), onClose())} className="bz-btn bz-btn-p h-12 flex-1">Add · {inr(unit * qty)}</button>
          </div>
        </div>
      )}
    </Sheet>
  )
}

/** A bottom sheet on phones and a centred dialog on wide screens. */
export function Sheet({ open, onClose, children, preview, wide }: { open: boolean; onClose: () => void; children: ReactNode; preview: boolean; wide?: boolean }) {
  useEffect(() => {
    if (!open || preview) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => ((document.body.style.overflow = prev), window.removeEventListener('keydown', esc))
  }, [open, preview, onClose])
  return (
    <AnimatePresence>
      {open && (
        <div className={`${preview ? 'absolute' : 'fixed'} inset-0 z-50 flex items-end justify-center @3xl:items-center @3xl:p-6`}>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className="absolute inset-0 bg-black/45 backdrop-blur-[2px]" />
          <motion.div
            role="dialog"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 380, damping: 38 }}
            className={`relative max-h-[92%] w-full overflow-y-auto p-5 shadow-2xl @xl:p-6 @3xl:max-h-[88vh] ${wide ? '@3xl:max-w-2xl' : '@3xl:max-w-lg'}`}
            style={{ background: 'var(--bz-bg)', color: 'var(--bz-fg)', borderRadius: 'calc(var(--bz-r) + 6px) calc(var(--bz-r) + 6px) 0 0', paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}
          >
            <button onClick={onClose} className="absolute top-3 right-3 z-10 grid size-9 place-items-center rounded-full shadow" style={{ background: 'var(--bz-bg)' }} aria-label="Close"><X size={18} /></button>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}

// ------------------------------------------------------------------ about

function About({ data, img, name, reviews }: { data: SiteData; img: string; name: string; reviews: SiteData['reviews'] }) {
  const c = data.config
  const paras = c.about.split(/\n{2,}|\n/).map((p) => p.trim()).filter(Boolean)
  return (
    <div className="mx-auto max-w-6xl px-4 pt-20 @3xl:px-6 @3xl:pt-28">
      <div className={`grid items-center gap-10 ${img ? '@3xl:grid-cols-2' : ''}`}>
        {img && (
          <motion.div {...reveal} className="relative">
            <img src={img} alt={name} loading="lazy" className="aspect-[4/5] w-full object-cover @3xl:aspect-[4/4.6]" style={{ borderRadius: 'calc(var(--bz-r) * 1.5)' }} />
            {reviews && (
              <div className="absolute -bottom-5 left-5 flex items-center gap-3 p-4 shadow-xl @3xl:left-auto @3xl:-right-6" style={{ background: 'var(--bz-bg)', borderRadius: 'var(--bz-r)' }}>
                <GoogleG size={28} />
                <div><div className="text-2xl font-bold leading-none">{reviews.rating.toFixed(1)}</div><Stars value={reviews.rating} size={12} /></div>
              </div>
            )}
          </motion.div>
        )}
        <div>
          <SectionHead kicker="Our story" title={<>About {name}</>} />
          <motion.div {...reveal} className="bz-muted space-y-4 text-[1.06rem] leading-relaxed">
            {paras.map((p, i) => <p key={i}>{p}</p>)}
          </motion.div>
          {data.restaurant.cuisines?.length > 0 && (
            <motion.div {...reveal} className="mt-6 flex flex-wrap gap-2">
              {data.restaurant.cuisines.map((x) => <span key={x} className="bz-chip">{x}</span>)}
            </motion.div>
          )}
        </div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ gallery

function Gallery({ images, name }: { images: string[]; name: string }) {
  const [open, setOpen] = useState<number | null>(null)
  const shown = images.slice(0, 12)
  return (
    <div className="mx-auto max-w-6xl px-4 pt-20 @3xl:px-6 @3xl:pt-28">
      <SectionHead kicker="Gallery" title="A look inside" />
      <div className="columns-2 gap-3 @3xl:columns-3 @3xl:gap-4">
        {shown.map((src, i) => (
          <motion.button key={src + i} {...reveal} transition={{ ...reveal.transition, delay: (i % 6) * 0.05 }} onClick={() => setOpen(i)} className="group mb-3 block w-full overflow-hidden @3xl:mb-4" style={{ borderRadius: 'var(--bz-r)' }}>
            <img src={src} alt={`${name} photo ${i + 1}`} loading="lazy" className={`w-full object-cover transition duration-700 group-hover:scale-105 ${i % 3 === 0 ? 'aspect-[4/5]' : i % 3 === 1 ? 'aspect-square' : 'aspect-[4/3]'}`} />
          </motion.button>
        ))}
      </div>
      <AnimatePresence>
        {open !== null && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[60] grid place-items-center bg-black/90 p-4" onClick={() => setOpen(null)}>
            <motion.img key={open} initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} src={shown[open]} alt="" className="max-h-[86vh] max-w-full rounded-xl object-contain" onClick={(e) => e.stopPropagation()} />
            <button onClick={(e) => (e.stopPropagation(), setOpen((o) => ((o ?? 0) + shown.length - 1) % shown.length))} className="absolute left-3 grid size-11 place-items-center rounded-full bg-white/15 text-white" aria-label="Previous"><ChevronLeft /></button>
            <button onClick={(e) => (e.stopPropagation(), setOpen((o) => ((o ?? 0) + 1) % shown.length))} className="absolute right-3 grid size-11 place-items-center rounded-full bg-white/15 text-white" aria-label="Next"><ChevronRight /></button>
            <button onClick={() => setOpen(null)} className="absolute top-4 right-4 grid size-11 place-items-center rounded-full bg-white/15 text-white" aria-label="Close"><X /></button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ------------------------------------------------------------------ Google reviews

function ReviewsSection({ r, writeUrl }: { r: NonNullable<SiteData['reviews']>; writeUrl?: string }) {
  const [expanded, setExpanded] = useState<number | null>(null)
  return (
    <div className="mx-auto max-w-6xl px-4 pt-20 @3xl:px-6 @3xl:pt-28">
      <SectionHead
        kicker="Reviews"
        title="What guests say"
        right={
          <motion.div {...reveal} className="bz-card flex items-center gap-4 px-5 py-4">
            <div className="text-[2.6rem] leading-none font-bold">{r.rating.toFixed(1)}</div>
            <div>
              <Stars value={r.rating} size={16} />
              <div className="bz-muted mt-1 text-xs font-semibold">{r.total.toLocaleString('en-IN')} reviews on <GoogleWord /></div>
            </div>
          </motion.div>
        }
      />
      <div className="bz-noscroll -mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-2 @3xl:mx-0 @3xl:grid @3xl:grid-cols-3 @3xl:overflow-visible @3xl:px-0">
        {r.items.slice(0, 6).map((x, i) => (
          <motion.figure key={i} {...reveal} transition={{ ...reveal.transition, delay: i * 0.06 }} className="bz-card flex min-w-[84%] snap-start flex-col p-5 @md:min-w-[62%] @3xl:min-w-0">
            <div className="flex items-center gap-3">
              {x.photo ? <img src={x.photo} alt="" referrerPolicy="no-referrer" className="size-10 rounded-full object-cover" /> : <span className="grid size-10 place-items-center rounded-full font-bold" style={{ background: 'var(--bz-soft)' }}>{x.author.slice(0, 1)}</span>}
              <div className="min-w-0 flex-1">
                {x.link ? <a href={x.link} target="_blank" rel="noreferrer" className="block truncate text-sm font-bold hover:underline">{x.author}</a> : <div className="truncate text-sm font-bold">{x.author}</div>}
                <div className="bz-faint text-xs">{x.when}</div>
              </div>
              <GoogleG size={18} />
            </div>
            <Stars value={x.rating} size={14} />
            <blockquote className={`bz-muted mt-2 text-[0.95rem] leading-relaxed ${expanded === i ? '' : 'line-clamp-5'}`}>{x.text}</blockquote>
            {x.text.length > 240 && <button onClick={() => setExpanded(expanded === i ? null : i)} className="mt-2 self-start text-sm font-bold" style={{ color: 'var(--bz-p)' }}>{expanded === i ? 'Show less' : 'Read more'}</button>}
          </motion.figure>
        ))}
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        {r.url && <a href={r.url} target="_blank" rel="noreferrer" className="bz-btn bz-btn-o"><GoogleG size={16} /> All reviews on Google</a>}
        {writeUrl && <a href={writeUrl} target="_blank" rel="noreferrer" className="bz-btn bz-btn-o"><Star size={16} /> Write a review</a>}
        <span className="bz-faint text-xs">Reviews and ratings from Google.</span>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ hours, address, map

function Visit({ data, name, address, phone }: { data: SiteData; name: string; address: string; phone: string }) {
  const c = data.config
  const today = (new Date(Date.now() + (new Date().getTimezoneOffset() + 330) * 60_000).getDay() + 6) % 7
  const mapQ = encodeURIComponent([name, address].filter(Boolean).join(', '))
  const directions = c.contact.mapsUrl || `https://www.google.com/maps/search/?api=1&query=${mapQ}`
  const wa = c.contact.whatsapp || ''
  return (
    <div className="mx-auto max-w-6xl px-4 pt-20 @3xl:px-6 @3xl:pt-28">
      <SectionHead kicker="Visit us" title="Come say hello" />
      <div className="grid gap-4 @4xl:grid-cols-[1fr_1.25fr]">
        <motion.div {...reveal} className="bz-card space-y-6 p-6">
          {address && (
            <div className="flex gap-3">
              <MapPin size={20} className="mt-0.5 shrink-0" style={{ color: 'var(--bz-p)' }} />
              <div><div className="font-bold">Address</div><p className="bz-muted mt-1 text-sm">{address}</p><a href={directions} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1.5 text-sm font-bold" style={{ color: 'var(--bz-p)' }}><Navigation size={14} /> Get directions</a></div>
            </div>
          )}
          {c.hours && (
            <div className="flex gap-3">
              <Clock size={20} className="mt-0.5 shrink-0" style={{ color: 'var(--bz-p)' }} />
              <div className="flex-1">
                <div className="font-bold">Opening hours</div>
                <dl className="mt-2 grid gap-1 text-sm">
                  {c.hours.map((d, i) => (
                    <div key={i} className="flex justify-between gap-4 rounded-lg px-2 py-1" style={i === today ? { background: 'var(--bz-soft)', fontWeight: 700 } : undefined}>
                      <dt className={i === today ? '' : 'bz-muted'}>{DAY_NAMES[i]}</dt>
                      <dd>{d.closed ? 'Closed' : `${fmtTime(d.open)} – ${fmtTime(d.close)}`}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {phone && <a href={telHref(phone)} className="bz-btn bz-btn-p h-11 px-4 text-sm"><Phone size={16} /> {phone}</a>}
            {wa && <a href={waHref(wa, `Hi ${name}!`)} target="_blank" rel="noreferrer" className="bz-btn h-11 px-4 text-sm" style={{ background: '#25D366', color: '#fff' }}><WhatsApp size={16} /> WhatsApp</a>}
            {c.contact.email && <a href={`mailto:${c.contact.email}`} className="bz-btn bz-btn-o h-11 px-4 text-sm"><Mail size={16} /> Email</a>}
          </div>
        </motion.div>
        {address && (
          <motion.div {...reveal} className="bz-card min-h-[320px] overflow-hidden">
            <iframe title={`Map to ${name}`} src={`https://maps.google.com/maps?q=${mapQ}&z=15&output=embed`} loading="lazy" referrerPolicy="no-referrer-when-downgrade" className="h-full min-h-[320px] w-full border-0" style={{ filter: data.config.theme.mode === 'dark' ? 'invert(0.9) hue-rotate(180deg) saturate(0.7)' : undefined }} />
          </motion.div>
        )}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ footer

function Footer({ data, name, phone, onGo, links }: { data: SiteData; name: string; phone: string; onGo: (id: string) => void; links: { id: string; label: string }[] }) {
  const c = data.config
  const socials = [
    c.contact.instagram && { href: c.contact.instagram, icon: <Instagram />, label: 'Instagram' },
    c.contact.facebook && { href: c.contact.facebook, icon: <Facebook />, label: 'Facebook' },
    c.contact.youtube && { href: c.contact.youtube, icon: <Youtube />, label: 'YouTube' },
    c.contact.whatsapp && { href: waHref(c.contact.whatsapp), icon: <WhatsApp />, label: 'WhatsApp' }
  ].filter(Boolean) as { href: string; icon: ReactNode; label: string }[]
  return (
    <footer className="mt-24 border-t pb-28 @3xl:pb-10" style={{ borderColor: 'var(--bz-line)', background: 'var(--bz-card)' }}>
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 @3xl:grid-cols-[1.4fr_1fr_1fr] @3xl:px-6">
        <div>
          <div className="flex items-center gap-3">
            {c.logo ? <img src={c.logo} alt="" className="size-11 object-cover" style={{ borderRadius: 'var(--bz-r-sm)' }} /> : <span className="bz-h grid size-11 place-items-center text-xl font-bold" style={{ background: 'var(--bz-p)', color: 'var(--bz-p-fg)', borderRadius: 'var(--bz-r-sm)' }}>{name.slice(0, 1)}</span>}
            <div className="bz-h text-2xl font-semibold">{name}</div>
          </div>
          {c.tagline && <p className="bz-muted mt-3 max-w-sm text-sm">{c.tagline}</p>}
          {socials.length > 0 && (
            <div className="mt-5 flex gap-2">
              {socials.map((s) => <a key={s.label} href={s.href} target="_blank" rel="noreferrer" aria-label={s.label} className="grid size-10 place-items-center rounded-full transition hover:-translate-y-0.5" style={{ boxShadow: 'inset 0 0 0 1px var(--bz-line)' }}>{s.icon}</a>)}
            </div>
          )}
        </div>
        <div>
          <div className="text-xs font-bold tracking-widest uppercase" style={{ color: 'var(--bz-p)' }}>Explore</div>
          <div className="mt-3 grid gap-2 text-sm">{links.map((l) => <button key={l.id} onClick={() => onGo(l.id)} className="bz-muted text-left hover:underline">{l.label}</button>)}</div>
        </div>
        <div>
          <div className="text-xs font-bold tracking-widest uppercase" style={{ color: 'var(--bz-p)' }}>Order</div>
          <div className="bz-muted mt-3 grid gap-2 text-sm">
            {data.ordering.available ? (
              <>
                {c.ordering.delivery && <span className="flex items-center gap-2"><Bike size={15} /> Delivery{c.ordering.area ? `: ${c.ordering.area}` : ''}</span>}
                {c.ordering.pickup && <span className="flex items-center gap-2"><Store size={15} /> Pickup from the restaurant</span>}
                <span>Secure online payment</span>
              </>
            ) : (
              <span>{phone ? <>Call <a href={telHref(phone)} className="font-bold underline">{phone}</a> to order</> : 'Visit us to order'}</span>
            )}
          </div>
        </div>
      </div>
      <div className="bz-faint mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 text-xs @3xl:px-6">
        <span>© {new Date().getFullYear()} {name}</span>
        <a href="https://bitechez.com" target="_blank" rel="noreferrer" className="hover:underline">Website by BiteChez</a>
      </div>
    </footer>
  )
}

export { Stars, Dish, linePrice }
