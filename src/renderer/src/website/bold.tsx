import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, ArrowRight, Search, ShoppingBag, ShoppingCart, Menu as MenuIcon, Phone, Mail, MapPin, Clock, Check, Star } from 'lucide-react'
import { type SiteItem, inr } from './types'
import { useSite, PageLink, pageLabel, telHref, waHref, type PageId } from './ctx'
import { Words, effectiveLevel } from './motion'
import { Dish, Icon, Stars } from './blocks'
import { highlightsOf } from './home'
import { WhatsApp } from './icons'
import { classicText, Rail, Sidebar, Brand, Showcase, tint, fromPrice, W, socialLinks } from './classic'

// The Bold slider template: big uppercase type with a coloured full stop, sharp lines and boxes, a dish slider
// in the hero, a category strip, product cards, an origins block, a club box and a review strip. All text comes
// from Website › Content (the same sections as every template) or from the restaurant's real data.

/** "Spices for modern cooks." → uppercase, with the full stop drawn in the main colour. */
export function Dotted({ text, className, as = 'h2' }: { text: string; className?: string; as?: 'h1' | 'h2' | 'div' }) {
  const clean = text.trim().replace(/[.!]+$/, '')
  const Tag = as
  return (
    <Tag className={`bz-h block uppercase ${className ?? ''}`} aria-label={text}>
      <Words text={clean} />
      <span style={{ color: 'var(--bz-p)' }}>.</span>
    </Tag>
  )
}

const line = { borderColor: 'var(--bz-line)' }

// ------------------------------------------------------------------ nav

export function BoldNav() {
  const s = useSite()
  const [open, setOpen] = useState(false)
  return (
    <>
      <header className="sticky top-0 z-30 border-b" style={{ ...line, background: 'color-mix(in srgb, var(--bz-bg) 90%, transparent)', backdropFilter: 'blur(14px)', WebkitBackdropFilter: 'blur(14px)' }}>
        <div className={`${W} flex h-[4.25rem] items-center gap-3`}>
          <button onClick={() => setOpen(true)} className="grid size-10 shrink-0 place-items-center @4xl:hidden" style={{ boxShadow: 'inset 0 0 0 1px var(--bz-line)', borderRadius: 'var(--bz-r-sm)' }} aria-label="Open menu"><MenuIcon size={19} /></button>
          <Brand />
          <nav className="mx-auto hidden items-center gap-7 @4xl:flex" aria-label="Main">
            {s.pages.map((p) => (
              <PageLink key={p} to={p} aria-current={s.page === p ? 'page' : undefined} className="relative py-2 text-[13.5px] font-semibold transition" style={{ opacity: s.page === p ? 1 : 0.7 }}>
                {pageLabel(s.tpl, p)}
                {s.page === p && <motion.span layoutId="bz-bold-nav" className="absolute inset-x-0 -bottom-0.5 h-[2px]" style={{ background: 'var(--bz-p)' }} />}
              </PageLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1 @4xl:ml-0">
            <button onClick={() => s.go('menu')} className="grid size-10 place-items-center" aria-label="Search dishes"><Search size={19} /></button>
            <span className="mx-1 hidden h-6 w-px @md:block" style={{ background: 'var(--bz-line)' }} />
            {s.phone && <a href={telHref(s.phone)} className="hidden size-10 place-items-center @md:grid" aria-label="Call us"><Phone size={18} /></a>}
            {s.canOrder && s.data.menu.length > 0 && (
              <button onClick={() => (s.cartCount ? s.openCart() : s.go('menu'))} className="relative grid size-10 place-items-center" aria-label="Cart">
                <ShoppingCart size={19} />
                <span key={s.cartCount} className="bz-pop absolute top-0.5 right-0 grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 text-[10px] font-bold" style={{ background: 'var(--bz-p)', color: 'var(--bz-p-fg)' }}>{s.cartCount}</span>
              </button>
            )}
          </div>
        </div>
      </header>
      <Sidebar open={open} onClose={() => setOpen(false)} />
    </>
  )
}

// ------------------------------------------------------------------ hero slider

type Slide = { title: string; text: string; image: string; item: SiteItem | null }

function useSlides(): Slide[] {
  const s = useSite()
  return useMemo(() => {
    const own = s.c.home.hero.slides
    const list: Slide[] = own.length
      ? own.map((x) => {
          const item = s.data.menu.find((m) => m.id === x.item) ?? null
          return { title: x.title || item?.name || s.name, text: x.text || item?.description || '', image: x.image || item?.image || '', item }
        })
      : s.featured.slice(0, 4).map((m) => ({ title: m.name, text: m.description, image: m.image, item: m }))
    return list.length ? list : [{ title: s.name, text: s.c.tagline, image: s.heroImg, item: null }]
  }, [s.c.home.hero.slides, s.data.menu, s.featured, s.name, s.c.tagline, s.heroImg])
}

function Hero() {
  const s = useSite()
  const x = classicText(s).hero
  const slides = useSlides()
  const [i, setI] = useState(0)
  const [paused, setPaused] = useState(false)
  const n = slides.length
  const sl = slides[i % n]
  const level = effectiveLevel(s.c.motion.level)
  useEffect(() => {
    if (n < 2 || paused || level === 'off') return
    const t = setTimeout(() => setI((v) => (v + 1) % n), 5200)
    return () => clearTimeout(t)
  }, [i, n, paused, level])
  const go = (d: number) => (setI((v) => (v + d + n) % n), setPaused(true))
  const kick = x.kicker.split(/\s*[·,|]\s*/).filter(Boolean).slice(0, 4)
  const words = classicText(s).s2.tags.slice(0, 4)
  const pad = (v: number) => String(v).padStart(2, '0')
  return (
    <section className="relative overflow-hidden border-b" style={line} onPointerEnter={() => setPaused(true)} onPointerLeave={() => setPaused(false)}>
      <div aria-hidden className="absolute top-0 right-0 hidden size-[22cqw] max-w-[300px] rounded-bl-full @4xl:block" style={{ background: 'var(--bz-a)' }} />
      <div className={`${W} relative grid items-center gap-8 pt-8 pb-10 @4xl:grid-cols-[1.08fr_1fr] @4xl:pt-12 @4xl:pb-14`}>
        <div data-a="intro" className="relative min-w-0 @4xl:pl-24">
          <div className="mb-5 text-[11px] leading-tight font-bold tracking-wider uppercase @4xl:absolute @4xl:top-1 @4xl:left-0 @4xl:mb-0 @4xl:w-20">
            {kick.map((k) => <div key={k}>{k}</div>)}
          </div>
          <Dotted as="h1" text={x.title} className={`leading-[0.92] font-extrabold tracking-[-0.035em] ${x.title.length > 40 ? 'text-[clamp(2.4rem,6.4cqw,4.8rem)]' : 'text-[clamp(2.8rem,8cqw,6rem)]'}`} />
          {x.text && <p className="bz-muted mt-6 max-w-md text-[1.02rem]">{x.text}</p>}
          <div className="mt-8 flex flex-wrap items-center gap-3">
            {s.data.menu.length > 0 && <PageLink data-h="magnet" to="menu" className="bz-btn bz-btn-p bz-arrow h-12 px-6" style={{ borderRadius: 'var(--bz-r-sm)' }}>{x.cta} <ArrowRight size={18} /></PageLink>}
            {s.pages.includes('story') && <PageLink to="story" className="bz-btn bz-btn-o h-12 px-6" style={{ borderRadius: 'var(--bz-r-sm)' }}>Our story</PageLink>}
          </div>
          {n > 1 && (
            <div className="mt-10 flex items-center gap-4">
              <span className="text-sm font-bold tabular-nums">{pad((i % n) + 1)} <span className="bz-faint">/ {pad(n)}</span></span>
              <div className="flex gap-1.5">
                {[-1, 1].map((d) => (
                  <button key={d} onClick={() => go(d)} className="grid size-10 place-items-center transition hover:bg-[var(--bz-fg)] hover:text-[var(--bz-bg)]" style={{ boxShadow: 'inset 0 0 0 1.5px var(--bz-fg)', borderRadius: 'var(--bz-r-sm)' }} aria-label={d < 0 ? 'Previous dish' : 'Next dish'}>{d < 0 ? <ArrowLeft size={16} /> : <ArrowRight size={16} />}</button>
                ))}
              </div>
              <div className="flex flex-1 gap-1">{slides.map((_, k) => <span key={k} className="h-[3px] flex-1 transition-colors" style={{ background: k === i % n ? 'var(--bz-p)' : 'var(--bz-line)' }} />)}</div>
            </div>
          )}
        </div>

        <div className="relative mx-auto w-full max-w-[560px]">
          <div className="relative aspect-square">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div key={i % n} initial={{ opacity: 0, scale: 0.86, rotate: -8 }} animate={{ opacity: 1, scale: 1, rotate: 0 }} exit={{ opacity: 0, scale: 1.06, rotate: 6 }} transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }} className="absolute inset-[4%] overflow-hidden rounded-full shadow-[0_50px_90px_-40px_rgb(0_0_0/0.6)]" style={{ background: sl.item ? tint(sl.item.hue, 86) : 'var(--bz-soft)' }}>
                {sl.image ? <img src={sl.image} alt={sl.title} className="size-full object-cover" /> : sl.item ? <Dish m={sl.item} big={150} contain /> : null}
              </motion.div>
            </AnimatePresence>
            {x.offerTitle && (
              <div className="bz-float absolute top-[4%] left-0 grid size-24 place-items-center rounded-full p-2 text-center shadow-xl @3xl:size-28" style={{ background: 'var(--bz-p)', color: 'var(--bz-p-fg)' }}>
                <span className="bz-h text-lg leading-none font-extrabold uppercase @3xl:text-xl">{x.offerTitle}</span>
              </div>
            )}
          </div>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={i % n} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.4 }} className="absolute bottom-[3%] left-0 flex max-w-[78%] items-center gap-3 p-3 pr-3.5 shadow-xl" style={{ background: 'var(--bz-bg)', borderRadius: 'var(--bz-r-sm)', boxShadow: '0 24px 50px -24px rgb(0 0 0 / 0.45), inset 0 0 0 1px var(--bz-line)' }}>
              <div className="min-w-0">
                <div className="bz-faint text-[10px] font-bold tracking-widest uppercase">{s.name}</div>
                <div className="bz-h truncate text-lg leading-tight font-extrabold">{sl.title}</div>
                {sl.item && <div className="text-sm font-bold" style={{ color: 'var(--bz-p)' }}>{inr(fromPrice(sl.item))}</div>}
              </div>
              {sl.item && s.canOrder && <button onClick={() => s.add(sl.item!)} className="grid size-10 shrink-0 place-items-center" style={{ background: 'var(--bz-fg)', color: 'var(--bz-bg)', borderRadius: 'var(--bz-r-sm)' }} aria-label={`Add ${sl.title}`}><ShoppingBag size={17} /></button>}
            </motion.div>
          </AnimatePresence>
          {words.length > 0 && (
            <div className="absolute top-[2%] right-0 z-10 hidden border-r-2 pr-3 text-right text-[11px] leading-snug font-extrabold tracking-wider uppercase @5xl:block" style={{ borderColor: 'var(--bz-fg)' }}>
              {words.map((w) => <div key={w}>{w}</div>)}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

// ------------------------------------------------------------------ category strip

function Categories() {
  const s = useSite()
  if (s.cats.length < 2) return null
  const cats = s.cats.slice(0, 6)
  return (
    <section className={`${W} pt-10 @3xl:pt-14`}>
      <div data-a="up" className="bz-noscroll flex overflow-x-auto border" style={line}>
        <PageLink to="menu" className="bz-arrow flex w-40 shrink-0 flex-col justify-between p-5 @3xl:w-48" style={{ background: 'var(--bz-a)', color: 'var(--bz-a-fg)' }}>
          <span className="bz-h text-xl leading-tight font-extrabold">Shop by<br />category</span>
          <span className="mt-6 flex items-center gap-2"><span className="h-px flex-1" style={{ background: 'currentColor' }} /><ArrowRight size={18} /></span>
        </PageLink>
        {cats.map((g) => (
          <PageLink key={g.cat.id} to="menu" cat={g.cat.id} className="group flex min-w-36 flex-1 shrink-0 flex-col items-center justify-center gap-3 border-l px-4 py-5 text-center transition hover:bg-[var(--bz-card)]" style={line}>
            <span className="grid size-16 place-items-center overflow-hidden rounded-full transition group-hover:scale-110" style={{ background: tint(g.sample?.hue ?? 30, 88) }}>
              {g.image ? <img src={g.image} alt="" loading="lazy" className="size-full object-cover" /> : <span className="text-3xl">{g.cat.emoji || g.sample?.emoji || '🍽️'}</span>}
            </span>
            <span className="text-[13px] font-semibold">{g.cat.name}</span>
          </PageLink>
        ))}
      </div>
    </section>
  )
}

// ------------------------------------------------------------------ product card

export function BoldCard({ m }: { m: SiteItem }) {
  const s = useSite()
  const qty = s.qtyOf(m.id)
  const cat = s.data.categories.find((c) => c.id === m.category)?.name ?? ''
  return (
    <div className="group flex h-full flex-col p-3" style={{ background: 'color-mix(in srgb, var(--bz-fg) 4%, var(--bz-bg))', borderRadius: 'var(--bz-r-sm)' }}>
      <div className="bz-zoom relative aspect-square overflow-hidden" style={{ background: tint(m.hue, 90), borderRadius: 'calc(var(--bz-r-sm) - 2px)' }}>
        <Dish m={m} big={70} contain={!m.image} />
        {m.tag && <span className="absolute top-2 left-2 px-2 py-0.5 text-[10px] font-extrabold tracking-wider uppercase" style={{ background: 'var(--bz-a)', color: 'var(--bz-a-fg)', borderRadius: 3 }}>{m.tag}</span>}
      </div>
      <div className="flex flex-1 flex-col px-1 pt-3">
        <div className="flex items-center gap-1.5 text-[15px] leading-snug font-bold"><span className="bz-veg" data-veg={m.veg} />{m.name}</div>
        <div className="bz-muted mt-0.5 line-clamp-1 text-[12.5px]">{m.description || cat}</div>
        <div className="mt-auto flex items-center justify-between pt-3">
          <span className="text-base font-extrabold">{m.variants.length ? <span className="bz-faint mr-1 text-[11px] font-semibold">from</span> : null}{inr(fromPrice(m))}</span>
          {s.canOrder ? (
            <button onClick={() => s.add(m)} aria-label={`Add ${m.name}`} className="grid size-9 place-items-center rounded-full transition active:scale-90" style={qty ? { background: 'var(--bz-p)', color: 'var(--bz-p-fg)' } : { boxShadow: 'inset 0 0 0 1.5px var(--bz-fg)' }}>
              {qty ? <span className="text-xs font-bold">{qty}</span> : <ShoppingCart size={15} />}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ section 1: signature dishes

function Signature() {
  const s = useSite()
  const x = classicText(s).s1
  const list = s.featured.slice(0, 10)
  if (!s.c.classic.s1.on || !list.length) return null
  return (
    <section className={`${W} pt-16 @3xl:pt-24`}>
      <div className="grid grid-cols-1 gap-8 @4xl:grid-cols-[280px_minmax(0,1fr)] @4xl:gap-10">
        <div className="@4xl:pt-2">
          <Dotted text={x.title} className="text-[clamp(2.2rem,5cqw,3.4rem)] leading-[0.95] font-extrabold tracking-tight normal-case" />
          <div className="my-5 h-px w-10" style={{ background: 'var(--bz-fg)' }} />
          <p data-a="up" className="bz-muted max-w-xs text-[15px]">{x.text}</p>
          <PageLink to="menu" className="bz-arrow mt-6 inline-flex items-center gap-2 text-sm font-bold underline underline-offset-4">{x.button} <ArrowRight size={16} /></PageLink>
        </div>
        <Rail label="dishes" itemClass="w-[62%] @md:w-[38%] @4xl:w-[calc(25%-12px)]" arrows="top">
          {list.map((m) => <BoldCard key={m.id} m={m} />)}
        </Rail>
      </div>
    </section>
  )
}

// ------------------------------------------------------------------ section 3: origins block

function Origins() {
  const s = useSite()
  const x = classicText(s).s3
  if (!s.c.classic.s3.on) return null
  const hl = highlightsOf(s)
  const overlay = x.kicker.length <= 26 ? x.kicker : 'From our kitchen'
  return (
    <section className={`${W} pt-16 @3xl:pt-24`}>
      <div data-a="up" className="grid border @4xl:grid-cols-[1.15fr_1fr_0.8fr]" style={line}>
        <div className="bz-zoom relative min-h-64 overflow-hidden @4xl:min-h-80">
          {x.image ? <img src={x.image} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" /> : <div className="absolute inset-0" style={{ background: 'var(--bz-soft)' }} />}
          <div className="absolute inset-0" style={{ background: 'linear-gradient(90deg, rgb(0 0 0 / 0.55), transparent 70%)' }} />
          <div className="bz-h absolute top-6 left-6 max-w-[70%] text-[clamp(1.8rem,4cqw,2.8rem)] leading-[0.95] font-extrabold text-white uppercase">{overlay}</div>
        </div>
        <div className="flex flex-col justify-center border-t p-6 @4xl:border-t-0 @4xl:border-l @4xl:p-10" style={line}>
          <Dotted text={x.title} className="text-[clamp(1.7rem,3.4cqw,2.3rem)] leading-[1.02] font-extrabold normal-case" />
          <p className="bz-muted mt-4 line-clamp-6 text-[15px]">{x.text}</p>
          {s.pages.includes('story') && <PageLink to="story" className="bz-arrow mt-6 inline-flex w-fit items-center gap-2 border-b-2 pb-0.5 text-sm font-bold" style={{ borderColor: 'var(--bz-fg)' }}>{x.button} <ArrowRight size={16} /></PageLink>}
        </div>
        <div className="grid border-t @4xl:border-t-0 @4xl:border-l" style={line}>
          {x.points.slice(0, 4).map((p, i) => (
            <div key={p} className="flex items-center gap-4 border-b px-6 py-4 last:border-b-0" style={line}>
              <span className="grid size-10 shrink-0 place-items-center rounded-full" style={{ boxShadow: 'inset 0 0 0 1.5px var(--bz-line)' }}><Icon k={hl[i % hl.length]?.icon ?? 'star'} size={18} /></span>
              <span className="text-[13.5px] font-semibold">{p}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

// ------------------------------------------------------------------ section 4: club box with the special dish

function Club() {
  const s = useSite()
  const x = classicText(s).s4
  if (!s.c.classic.s4.on) return null
  const sp = x.special
  const checks = highlightsOf(s).slice(0, 3).map((h) => h.title)
  return (
    <section className={`${W} pt-16 @3xl:pt-24`}>
      <div className="grid items-stretch overflow-hidden @4xl:grid-cols-[1fr_1.1fr_1fr]" style={{ background: 'color-mix(in srgb, var(--bz-fg) 4%, var(--bz-bg))', borderRadius: 'var(--bz-r-sm)' }}>
        <div className="flex flex-col justify-center p-6 @4xl:p-10">
          <div className="mb-3 text-[11px] font-extrabold tracking-[0.18em] uppercase" style={{ color: 'var(--bz-p)' }}>{x.kicker}</div>
          <Dotted text={x.title} className="text-[clamp(2rem,4.4cqw,3rem)] leading-[0.95] font-extrabold normal-case" />
          <p className="bz-muted mt-4 line-clamp-5 text-[15px]">{x.text}</p>
        </div>
        <div data-a="img" className="relative min-h-64">
          {(s.c.classic.s4.image || sp?.image || x.image) ? <img src={s.c.classic.s4.image || sp?.image || x.image} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" /> : sp ? <Dish m={sp} big={120} /> : null}
        </div>
        <div className="relative overflow-hidden p-6 @4xl:p-10" style={{ background: 'var(--bz-a)', color: 'var(--bz-a-fg)' }}>
          <div aria-hidden className="absolute -right-16 -bottom-16 size-48 rounded-full" style={{ background: 'var(--bz-p)' }} />
          <div className="relative space-y-3">
            {checks.map((c) => <div key={c} className="flex items-center gap-2.5 text-[15px] font-semibold"><Check size={18} strokeWidth={2.6} /> {c}</div>)}
          </div>
          {sp && (
            <div className="relative mt-7">
              <div className="text-[11px] font-bold tracking-widest uppercase opacity-70">Today's pick</div>
              <div className="bz-h text-2xl leading-tight font-extrabold">{sp.name}</div>
              <div className="text-lg font-bold">{inr(fromPrice(sp))}</div>
            </div>
          )}
          {s.canOrder && sp ? (
            <button onClick={() => s.add(sp)} className="bz-btn bz-arrow relative mt-6 h-12 px-6" style={{ background: 'var(--bz-fg)', color: 'var(--bz-bg)', borderRadius: 'var(--bz-r-sm)' }}>Add to order <ArrowRight size={17} /></button>
          ) : (
            <PageLink to="menu" className="bz-btn bz-arrow relative mt-6 h-12 px-6" style={{ background: 'var(--bz-fg)', color: 'var(--bz-bg)', borderRadius: 'var(--bz-r-sm)' }}>See the menu <ArrowRight size={17} /></PageLink>
          )}
        </div>
      </div>
    </section>
  )
}

// ------------------------------------------------------------------ reviews strip

function Avatar({ name, photo }: { name: string; photo?: string }) {
  return photo ? <img src={photo} alt="" className="size-14 shrink-0 rounded-full object-cover" /> : <span className="bz-h grid size-14 shrink-0 place-items-center rounded-full text-xl font-bold" style={{ background: 'var(--bz-soft)', color: 'var(--bz-p)' }}>{name.slice(0, 1)}</span>
}

function Loved() {
  const s = useSite()
  const r = s.reviews
  if (!r || !r.items.length) return null
  return (
    <section className={`${W} pt-16 @3xl:pt-24`}>
      <div className="grid grid-cols-1 items-center gap-6 border-y py-8 @4xl:grid-cols-[260px_minmax(0,1fr)]" style={line}>
        <div>
          <Dotted text="Loved by our guests" className="text-[clamp(1.8rem,3.6cqw,2.4rem)] leading-[0.98] font-extrabold normal-case" />
          <div className="mt-3 flex items-center gap-2 text-sm font-semibold"><Stars value={r.rating} size={14} /> {r.rating.toFixed(1)} · {r.total.toLocaleString('en-IN')} Google reviews</div>
        </div>
        <Rail label="reviews" itemClass="w-[88%] @3xl:w-[calc(50%-8px)]" arrows="top">
          {r.items.map((v, i) => (
            <div key={i} className="flex h-full gap-4 border-l pl-5" style={line}>
              <Avatar name={v.author} photo={v.photo} />
              <div className="min-w-0">
                <p className="line-clamp-4 text-[15px] font-medium">“{v.text}”</p>
                <div className="mt-2 flex items-center gap-2 text-[13px] font-semibold">— {v.author} <Stars value={v.rating} size={12} /></div>
              </div>
            </div>
          ))}
        </Rail>
      </div>
    </section>
  )
}

export function BoldHome() {
  return (
    <>
      <Hero />
      <Categories />
      <Signature />
      <Showcase />
      <Origins />
      <Club />
      <Loved />
    </>
  )
}

// ------------------------------------------------------------------ page banner

export function BoldBanner({ page, title, sub, image }: { page: PageId; title: string; sub?: string; image?: string }) {
  const s = useSite()
  return (
    <section className="relative overflow-hidden border-b" style={line}>
      <div aria-hidden className="absolute top-0 right-0 size-40 rounded-bl-full @3xl:size-60" style={{ background: 'var(--bz-a)' }} />
      <div className={`${W} relative grid items-center gap-8 py-12 @3xl:py-16 ${image ? '@4xl:grid-cols-[1.3fr_1fr]' : ''}`}>
        <div>
          <nav aria-label="Breadcrumb" className="bz-muted mb-4 flex items-center gap-2 text-xs font-bold tracking-wider uppercase">
            <PageLink to="home" className="bz-link">Home</PageLink><span>/</span><span>{pageLabel(s.tpl, page)}</span>
          </nav>
          <Dotted as="h1" text={title} className="text-[clamp(2.4rem,6.4cqw,4.6rem)] leading-[0.92] font-extrabold tracking-[-0.03em]" />
          {sub && <p data-a="up" className="bz-muted mt-5 max-w-xl text-[1.02rem]">{sub}</p>}
        </div>
        {image && <div data-a="scale" className="relative hidden @4xl:block"><div className="mx-auto aspect-square w-full max-w-[340px] overflow-hidden rounded-full shadow-2xl"><img src={image} alt="" className="size-full object-cover" /></div></div>}
      </div>
    </section>
  )
}

// ------------------------------------------------------------------ footer

export function BoldFooter() {
  const s = useSite()
  const c = s.c
  const x = classicText(s).banner
  const wa = c.contact.whatsapp
  const socials = socialLinks(s)
  return (
    <footer className="pt-16 pb-28 @3xl:pt-24 @3xl:pb-10">
      {c.classic.banner.on && (
        <div className={W}>
          <div data-a="scale" className="relative overflow-hidden px-6 py-12 @3xl:px-14 @3xl:py-16" style={{ background: 'var(--bz-fg)', color: 'var(--bz-bg)', borderRadius: 'var(--bz-r-sm)' }}>
            <div aria-hidden className="absolute -top-14 -right-14 size-32 rounded-full @3xl:-top-10 @3xl:-right-10 @3xl:size-64" style={{ background: 'var(--bz-p)' }} />
            <div aria-hidden className="absolute right-24 bottom-0 hidden h-24 w-40 rounded-t-full @3xl:block" style={{ background: 'var(--bz-a)' }} />
            <div className="relative max-w-2xl">
              <Dotted text={x.title} className="text-[clamp(2rem,5.4cqw,3.8rem)] leading-[0.94] font-extrabold" />
              <p className="mt-4 max-w-lg opacity-75">{x.text}</p>
              <PageLink data-h="magnet" to="menu" className="bz-btn bz-arrow mt-7 h-12 px-6" style={{ background: 'var(--bz-p)', color: 'var(--bz-p-fg)', borderRadius: 'var(--bz-r-sm)' }}>{x.button} <ArrowRight size={17} /></PageLink>
            </div>
          </div>
        </div>
      )}
      <div className={`${W} mt-14 grid gap-10 border-t pt-10 @3xl:grid-cols-[1.3fr_1fr_1fr_1.3fr]`} style={line}>
        <div>
          <Brand />
          {c.tagline && <p className="bz-muted mt-3 max-w-xs text-sm">{c.tagline}</p>}
          {socials.length > 0 && <div className="mt-5 flex gap-2">{socials.map((x) => <a key={x.label} href={x.href} target="_blank" rel="noreferrer" aria-label={x.label} className="grid size-9 place-items-center rounded-full transition hover:-translate-y-0.5" style={{ boxShadow: 'inset 0 0 0 1px var(--bz-line)' }}>{x.icon}</a>)}</div>}
        </div>
        <Col title={pageLabel(s.tpl, 'menu')}>{s.cats.slice(0, 6).map((g) => <PageLink key={g.cat.id} to="menu" cat={g.cat.id} className="bz-link w-fit">{g.cat.name}</PageLink>)}</Col>
        <Col title="About">{s.pages.map((p) => <PageLink key={p} to={p} className="bz-link w-fit">{pageLabel(s.tpl, p)}</PageLink>)}</Col>
        <div>
          <div className="text-[13px] font-extrabold tracking-wide uppercase">Visit & talk to us</div>
          <div className="bz-muted mt-3 grid gap-2 text-sm">
            <span className="flex items-center gap-2"><Clock size={14} /> {s.hours.label}</span>
            {s.address && <span className="flex items-start gap-2"><MapPin size={14} className="mt-0.5 shrink-0" /> {s.address}</span>}
            {s.phone && <a href={telHref(s.phone)} className="flex items-center gap-2"><Phone size={14} /> {s.phone}</a>}
            {c.contact.email && <a href={`mailto:${c.contact.email}`} className="flex items-center gap-2"><Mail size={14} /> {c.contact.email}</a>}
          </div>
          {wa && <a href={waHref(wa, `Hi ${s.name}! Please add me to your offers list.`)} target="_blank" rel="noreferrer" className="bz-btn bz-arrow mt-4 h-11 w-full justify-between px-4 text-sm" style={{ background: 'var(--bz-p)', color: 'var(--bz-p-fg)', borderRadius: 'var(--bz-r-sm)' }}><span className="flex items-center gap-2"><WhatsApp size={16} /> Get offers on WhatsApp</span><ArrowRight size={16} /></a>}
        </div>
      </div>
      <div className={`${W} bz-faint mt-10 flex flex-wrap items-center justify-between gap-2 text-xs`}>
        <span>© {new Date().getFullYear()} {s.name}{s.reviews ? <> · <Star size={11} className="inline" /> {s.reviews.rating.toFixed(1)} on Google</> : null}</span>
        <a href="https://bitechez.com" target="_blank" rel="noreferrer" className="hover:underline">Website by BiteChez</a>
      </div>
    </footer>
  )
}

function Col({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <div className="text-[13px] font-extrabold tracking-wide uppercase">{title}</div>
      <div className="bz-muted mt-3 grid gap-2 text-sm">{children}</div>
    </div>
  )
}
