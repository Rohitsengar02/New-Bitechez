import { useState, type ReactNode } from 'react'
import { ArrowRight, Leaf, Phone, Mail, MapPin, Clock, Menu as MenuIcon, ShoppingBag, ChevronRight, Sprout } from 'lucide-react'
import { type SiteItem, inr } from './types'
import { useSite, PageLink, pageLabel, telHref, waHref, type PageId } from './ctx'
import { Words } from './motion'
import { Dish, Icon, Stars } from './blocks'
import { highlightsOf } from './home'
import { WhatsApp } from './icons'
import { classicText, Rail, Sidebar, tint, fromPrice, W, socialLinks, useScriptFont } from './classic'

// The Café template: calm and healthy. Deep green curves on cream, round plates with a dark rim, a photo
// collage with a handwritten "About us", a green feature band, a menu of side-by-side cards, reviews and a
// green footer.

/** "Good food for good health" → the second line in the main colour. */
export function GreenTitle({ text, className, as = 'h2' }: { text: string; className?: string; as?: 'h1' | 'h2' }) {
  const t = text.trim()
  const m = t.match(/^(.+?[.!?])\s+(.+)$/s) ?? t.match(/^(.+?)\n(.+)$/s) ?? t.match(/^(.+?\s(?:for|with|and|of|in|from|is))\s+(.+)$/i)
  const Tag = as
  if (!m) return <Words as={as} text={t} className={`bz-h block ${className ?? ''}`} />
  return (
    <Tag className={`bz-h block ${className ?? ''}`} aria-label={t}>
      <Words text={m[1].replace(/[.]$/, '')} className="block" />
      <Words text={m[2].replace(/[.]$/, '')} className="block" style={{ color: 'var(--bz-p)' }} />
    </Tag>
  )
}

function Script({ children, center }: { children: ReactNode; center?: boolean }) {
  return (
    <div data-a="up" className={`bz-script mb-1 flex items-center gap-2 text-[1.6rem] leading-none ${center ? 'justify-center' : ''}`} style={{ color: 'var(--bz-p)' }}>
      <Sprout size={20} strokeWidth={1.6} /> {children} <Leaf size={16} strokeWidth={1.6} />
    </div>
  )
}

const card = 'rounded-[calc(var(--bz-r)+2px)] bg-[var(--bz-card)] shadow-[0_18px_44px_-30px_rgb(0_0_0/0.35)] ring-1 ring-[var(--bz-line)]'
const greenBg = 'color-mix(in srgb, var(--bz-p) 92%, #000)'

// ------------------------------------------------------------------ nav

function Logo() {
  const s = useSite()
  return (
    <PageLink to="home" className="flex min-w-0 items-center gap-2" aria-label={`${s.name} home`}>
      {s.c.logo && <img src={s.c.logo} alt="" className="size-10 shrink-0 rounded-full object-cover" />}
      <span className="bz-script truncate pr-1 text-[2rem] leading-tight" style={{ color: 'var(--bz-p)' }}>{s.name}</span>
      <Leaf size={16} className="-mt-3 shrink-0" style={{ color: 'var(--bz-p)' }} />
    </PageLink>
  )
}

export function CafeNav() {
  const s = useSite()
  const [open, setOpen] = useState(false)
  useScriptFont()
  return (
    <>
      <header className="sticky top-0 z-30" style={{ background: 'color-mix(in srgb, var(--bz-bg) 88%, transparent)', backdropFilter: 'blur(14px)', WebkitBackdropFilter: 'blur(14px)' }}>
        <div className={`${W} flex h-[4.5rem] items-center gap-3`}>
          <Logo />
          <nav className="mx-auto hidden items-center gap-7 @4xl:flex" aria-label="Main">
            {s.pages.map((p) => (
              <PageLink key={p} to={p} aria-current={s.page === p ? 'page' : undefined} className="text-[14px] font-medium transition" style={s.page === p ? { color: 'var(--bz-p)', fontWeight: 700 } : { opacity: 0.8 }}>{pageLabel(s.tpl, p)}</PageLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2 @4xl:ml-0">
            {s.canOrder && s.data.menu.length > 0 ? (
              <button data-h="magnet" onClick={() => (s.cartCount ? s.openCart() : s.go('menu'))} className="bz-btn bz-btn-p h-11 px-5 text-sm">
                <ShoppingBag size={16} className="@md:hidden" /><span className="hidden @md:inline">{s.cartCount ? 'Cart' : 'Order now'}</span>
                {s.cartCount > 0 && <span key={s.cartCount} className="bz-pop grid h-5 min-w-5 place-items-center rounded-full px-1 text-[11px] font-bold" style={{ background: 'var(--bz-p-fg)', color: 'var(--bz-p)' }}>{s.cartCount}</span>}
              </button>
            ) : s.phone ? <a href={telHref(s.phone)} className="bz-btn bz-btn-p h-11 px-5 text-sm"><Phone size={16} /> Call us</a> : null}
            <button onClick={() => setOpen(true)} className="grid size-11 place-items-center rounded-full @4xl:hidden" style={{ boxShadow: 'inset 0 0 0 1px var(--bz-line)' }} aria-label="Open menu"><MenuIcon size={19} /></button>
          </div>
        </div>
      </header>
      <Sidebar open={open} onClose={() => setOpen(false)} />
    </>
  )
}

// ------------------------------------------------------------------ hero

function Plate({ src, item, className }: { src: string; item?: SiteItem; className?: string }) {
  return (
    <div className={`overflow-hidden rounded-full shadow-[0_40px_70px_-30px_rgb(0_0_0/0.6)] ring-[12px] ring-[#1c1c1c] ${className ?? ''}`} style={{ background: item ? tint(item.hue, 86) : '#eee' }}>
      {src ? <img src={src} alt="" className="size-full object-cover" /> : item ? <Dish m={item} big={140} contain /> : null}
    </div>
  )
}

function Hero() {
  const s = useSite()
  const x = classicText(s).hero
  const hl = highlightsOf(s).slice(0, 3)
  const pick = s.featured.find((m) => m.image) ?? s.featured[0]
  return (
    <section className="relative overflow-hidden">
      <div aria-hidden className="absolute top-0 right-0 hidden h-full w-[44%] @4xl:block" style={{ background: 'var(--bz-p)', borderRadius: '0 0 0 46% / 0 0 0 38%', clipPath: 'ellipse(100% 92% at 100% 0%)' }} />
      <div className={`${W} relative grid items-center gap-10 pt-10 pb-14 @4xl:grid-cols-[1fr_1fr] @4xl:pt-14 @4xl:pb-20`}>
        <div data-a="intro" className="min-w-0">
          <div className="bz-script mb-3 text-[1.5rem] leading-none" style={{ color: 'var(--bz-p)' }}>{x.kicker}</div>
          <GreenTitle as="h1" text={x.title} className={`leading-[1.06] ${x.title.length > 44 ? 'text-[clamp(2.4rem,5.6cqw,4rem)]' : 'text-[clamp(2.7rem,6.8cqw,4.8rem)]'}`} />
          {x.text && <p className="bz-muted mt-5 max-w-md text-[1.02rem] leading-relaxed">{x.text}</p>}
          <div className="mt-8 flex flex-wrap gap-3">
            {s.data.menu.length > 0 && <PageLink data-h="magnet" to="menu" className="bz-btn bz-btn-p h-12 px-7">{x.cta}</PageLink>}
            <PageLink to="menu" className="bz-btn h-12 px-7" style={{ boxShadow: 'inset 0 0 0 1.5px var(--bz-p)', color: 'var(--bz-p)' }}>See menu</PageLink>
          </div>
          {hl.length > 0 && (
            <div data-a="stagger" className="mt-10 grid max-w-lg grid-cols-3 gap-2.5">
              {hl.map((h) => (
                <div key={h.title} className={`${card} px-2 py-4 text-center`}>
                  <span className="mx-auto grid size-11 place-items-center" style={{ color: 'var(--bz-p)' }}><Icon k={h.icon} size={26} /></span>
                  <div className="mt-1 text-[12.5px] font-bold" style={{ color: 'var(--bz-p)' }}>{h.title}</div>
                  <div className="bz-muted mt-0.5 line-clamp-2 text-[11px]">{h.text}</div>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="relative mx-auto w-full max-w-[520px]">
          <div data-a="scale" className="relative aspect-square">
            <Plate src={s.c.home.hero.image || pick?.image || x.image} item={pick} className="absolute inset-[6%]" />
            <Leaf aria-hidden size={46} className="bz-float absolute top-[2%] left-[8%] rotate-[-30deg]" style={{ color: '#4c9a3a' }} />
            <Leaf aria-hidden size={34} className="bz-float absolute right-[4%] bottom-[8%] rotate-[40deg]" style={{ color: '#7cc15c', animationDelay: '1.2s' }} />
            <span aria-hidden className="bz-float absolute top-[18%] -right-1 size-7 rounded-full shadow-lg" style={{ background: 'var(--bz-a)', animationDelay: '0.6s' }} />
            <span aria-hidden className="bz-float absolute bottom-[14%] left-[2%] size-5 rounded-full shadow-lg" style={{ background: 'var(--bz-a)', animationDelay: '2s' }} />
          </div>
          {x.offerTitle && (
            <div className="bz-float absolute bottom-[4%] left-0 flex items-center gap-3 rounded-full py-2 pr-5 pl-2 shadow-xl" style={{ background: 'var(--bz-card)' }}>
              <span className="grid size-11 place-items-center rounded-full text-sm font-extrabold" style={{ background: 'var(--bz-a)', color: 'var(--bz-a-fg)' }}>%</span>
              <span><span className="block text-[15px] font-extrabold" style={{ color: 'var(--bz-p)' }}>{x.offerTitle}</span><span className="bz-muted block text-[11.5px]">{x.offerText}</span></span>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

// ------------------------------------------------------------------ about with a photo collage, then the green band

function About() {
  const s = useSite()
  const x = classicText(s).s3
  const pics = [x.image, ...s.gallery, ...s.featured.filter((m) => m.image).map((m) => m.image)].filter((v, i, a) => v && a.indexOf(v) === i).slice(0, 4)
  const hl = highlightsOf(s).slice(0, 3)
  return (
    <>
      {s.c.classic.s3.on && (
        <section className={`${W} pt-16 @3xl:pt-24`}>
          <div className="grid items-center gap-10 @4xl:grid-cols-[1.05fr_1fr] @4xl:gap-16">
            <div data-a="stagger" className="grid grid-cols-[1.25fr_1fr] gap-3">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className={`overflow-hidden rounded-[calc(var(--bz-r)+4px)] ${i === 0 ? 'aspect-[4/3.4]' : i === 1 ? 'mt-8 aspect-square' : i === 2 ? 'aspect-[4/4.4] w-[86%] justify-self-end' : 'aspect-[4/4.6]'}`} style={{ background: 'var(--bz-soft)' }}>
                  {pics[i] && <img src={pics[i]} alt="" loading="lazy" className="size-full object-cover transition duration-700 hover:scale-105" />}
                </div>
              ))}
            </div>
            <div>
              <Script>{x.kicker}</Script>
              <GreenTitle text={x.title} className="text-[clamp(2rem,4.6cqw,3rem)] leading-tight" />
              <p className="bz-muted mt-5 line-clamp-6 leading-relaxed">{x.text}</p>
              <div className="mt-7 flex flex-wrap gap-3">
                {s.pages.includes('story') && <PageLink to="story" className="bz-btn bz-btn-p h-11 px-6 text-sm">{x.button}</PageLink>}
                <PageLink to="menu" className="bz-btn h-11 px-6 text-sm" style={{ boxShadow: 'inset 0 0 0 1.5px var(--bz-p)', color: 'var(--bz-p)' }}>See menu</PageLink>
              </div>
            </div>
          </div>
        </section>
      )}
      {hl.length > 0 && (
        <section className={`${W} pt-16 @3xl:pt-24`}>
          <div data-a="up" className="grid gap-6 px-6 py-8 text-white @3xl:grid-cols-3 @3xl:px-10 @3xl:py-10" style={{ background: greenBg, borderRadius: 'calc(var(--bz-r) + 18px)' }}>
            {hl.map((h, i) => (
              <div key={h.title} className={`flex items-center gap-4 ${i ? '@3xl:border-l @3xl:border-white/20 @3xl:pl-6' : ''}`}>
                <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-white" style={{ color: 'var(--bz-p)' }}><Icon k={h.icon} size={28} /></span>
                <span><span className="bz-h block text-xl">{h.title}</span><span className="mt-1 block text-[13px] opacity-80">{h.text}</span></span>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  )
}

// ------------------------------------------------------------------ menu cards

export function CafeCard({ m }: { m: SiteItem }) {
  const s = useSite()
  const qty = s.qtyOf(m.id)
  return (
    <div className={`${card} bz-lift flex h-full items-center gap-4 p-3`}>
      <div className="bz-zoom relative aspect-square w-[42%] shrink-0 overflow-hidden rounded-[calc(var(--bz-r)-2px)]" style={{ background: tint(m.hue, 88) }}>
        <Dish m={m} big={52} contain={!m.image} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col self-stretch py-1">
        <div className="bz-h flex items-center gap-1.5 text-[1.12rem] leading-tight"><span className="bz-veg" data-veg={m.veg} /><span className="line-clamp-2">{m.name}</span></div>
        <p className="bz-muted mt-1 line-clamp-3 text-[12px] leading-snug">{m.description || m.tag}</p>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2">
          <span className="text-[1.05rem] font-bold" style={{ color: 'var(--bz-p)' }}>{inr(fromPrice(m))}</span>
          {s.canOrder && (
            <button onClick={() => s.add(m)} className="bz-btn h-8 px-3.5 text-[12px]" style={qty ? { background: 'var(--bz-p)', color: 'var(--bz-p-fg)' } : { boxShadow: 'inset 0 0 0 1.5px var(--bz-p)', color: 'var(--bz-p)' }}>{qty ? `${qty} added` : 'Order now'}</button>
          )}
        </div>
      </div>
    </div>
  )
}

function Menus() {
  const s = useSite()
  const x = classicText(s).s1
  const list = s.featured.slice(0, 6)
  if (!s.c.classic.s1.on || !list.length) return null
  return (
    <section className={`${W} pt-16 @3xl:pt-24`}>
      <div className="mb-9 text-center">
        <Script center>{x.kicker}</Script>
        <Words as="h2" text={x.title} className="bz-h block text-[clamp(2rem,4.6cqw,3rem)] leading-tight" />
        <div className="mx-auto mt-3 h-[3px] w-24 rounded-full" style={{ background: 'var(--bz-p)' }} />
      </div>
      <div data-a="stagger" className="grid gap-4 @xl:grid-cols-2 @5xl:grid-cols-3">
        {list.map((m) => <CafeCard key={m.id} m={m} />)}
      </div>
      <div className="mt-8 text-center"><PageLink to="menu" className="bz-btn bz-arrow h-11 px-6 text-sm" style={{ boxShadow: 'inset 0 0 0 1.5px var(--bz-line)' }}>{x.button} <ArrowRight size={16} /></PageLink></div>
    </section>
  )
}

// ------------------------------------------------------------------ categories rail (section 2)

function Explore() {
  const s = useSite()
  const k = s.c.classic.s2
  const x = classicText(s).s2
  if (!k.on || s.cats.length < 2) return null
  return (
    <section className="mt-16 py-14 @3xl:mt-24 @3xl:py-20" style={{ background: 'color-mix(in srgb, var(--bz-p) 6%, var(--bz-bg))' }}>
      <div className={W}>
        <div className="mb-8 grid items-end gap-4 @3xl:grid-cols-[1fr_auto]">
          <div>
            <Script>{x.kicker}</Script>
            <GreenTitle text={x.title} className="text-[clamp(1.9rem,4.2cqw,2.8rem)] leading-tight" />
            <p className="bz-muted mt-2">{x.text}</p>
          </div>
        </div>
        <Rail label="categories" itemClass="w-[42%] @md:w-[30%] @4xl:w-[calc(20%-13px)]" arrows="top">
          {(k.source === 'categories' || !s.featured.length ? s.cats.map((g) => ({ key: g.cat.id, label: g.cat.name, sub: `${g.items.length} dishes`, img: g.image, hue: g.sample?.hue ?? 30, emoji: g.cat.emoji || g.sample?.emoji || '🍽️', cat: g.cat.id })) : s.featured.map((m) => ({ key: m.id, label: m.name, sub: inr(fromPrice(m)), img: m.image, hue: m.hue, emoji: m.emoji, cat: m.category }))).map((v) => (
            <PageLink key={v.key} to="menu" cat={v.cat} className="group block text-center">
              <span className="mx-auto block aspect-square w-full overflow-hidden rounded-full ring-8 ring-white shadow-[0_20px_40px_-24px_rgb(0_0_0/0.5)] transition group-hover:-translate-y-1" style={{ background: tint(v.hue, 88) }}>
                {v.img ? <img src={v.img} alt="" loading="lazy" className="size-full object-cover" /> : <span className="grid size-full place-items-center text-5xl">{v.emoji}</span>}
              </span>
              <span className="bz-h mt-3 block text-lg leading-tight">{v.label}</span>
              <span className="bz-muted text-[12.5px]">{v.sub}</span>
            </PageLink>
          ))}
        </Rail>
      </div>
    </section>
  )
}

// ------------------------------------------------------------------ special dish (section 4)

function Special() {
  const s = useSite()
  const x = classicText(s).s4
  const sp = x.special
  if (!s.c.classic.s4.on || !sp) return null
  return (
    <section className={`${W} pt-16 @3xl:pt-24`}>
      <div className="grid items-center gap-10 @4xl:grid-cols-[1fr_1fr]">
        <div className="relative mx-auto w-full max-w-[440px] @4xl:order-2">
          <div aria-hidden className="absolute inset-[8%] translate-x-[8%] rounded-full" style={{ background: 'var(--bz-p)' }} />
          <Plate src={s.c.classic.s4.image || sp.image || x.image} item={sp} className="relative aspect-square" />
        </div>
        <div>
          <Script>{x.kicker}</Script>
          <GreenTitle text={x.title} className="text-[clamp(2rem,4.6cqw,3rem)] leading-tight" />
          <p className="bz-muted mt-4 leading-relaxed">{x.text}</p>
          <div className={`${card} mt-6 flex items-center gap-4 p-4`}>
            <div className="min-w-0 flex-1"><div className="bz-h text-xl">{sp.name}</div><div className="mt-0.5 text-lg font-bold" style={{ color: 'var(--bz-p)' }}>{inr(fromPrice(sp))}</div></div>
            {s.canOrder ? <button onClick={() => s.add(sp)} className="bz-btn bz-btn-p h-11 px-6 text-sm">Order now</button> : <PageLink to="menu" q={sp.name} className="bz-btn bz-btn-p h-11 px-6 text-sm">See menu</PageLink>}
          </div>
        </div>
      </div>
    </section>
  )
}

// ------------------------------------------------------------------ reviews

function Reviews() {
  const s = useSite()
  const r = s.reviews
  if (!r || !r.items.length) return null
  return (
    <section className={`${W} pt-16 @3xl:pt-24`}>
      <div className="mb-9 text-center">
        <Script center>Kind words</Script>
        <h2 className="bz-h text-[clamp(1.9rem,4.2cqw,2.7rem)] leading-tight">What our guests say</h2>
        <div className="mt-2 flex items-center justify-center gap-2 text-sm font-semibold"><Stars value={r.rating} size={14} /> {r.rating.toFixed(1)} from {r.total.toLocaleString('en-IN')} Google reviews</div>
      </div>
      <div data-a="stagger" className="grid gap-4 @3xl:grid-cols-3">
        {r.items.slice(0, 3).map((v, i) => (
          <div key={i} className={`${card} flex flex-col items-center p-6 text-center`}>
            {v.photo ? <img src={v.photo} alt="" className="size-16 rounded-full object-cover ring-4" style={{ ['--tw-ring-color' as string]: 'var(--bz-soft)' }} /> : <span className="bz-h grid size-16 place-items-center rounded-full text-2xl" style={{ background: 'var(--bz-soft)', color: 'var(--bz-p)' }}>{v.author.slice(0, 1)}</span>}
            <div className="mt-3"><Stars value={v.rating} size={14} /></div>
            <p className="bz-muted mt-3 line-clamp-5 text-[14px] italic">“{v.text}”</p>
            <div className="mt-3 text-[14px] font-bold">{v.author}</div>
          </div>
        ))}
      </div>
    </section>
  )
}

export function CafeHome() {
  return (
    <>
      <Hero />
      <About />
      <Menus />
      <Explore />
      <Special />
      <Reviews />
    </>
  )
}

// ------------------------------------------------------------------ page banner

export function CafeBanner({ page, title, sub, image }: { page: PageId; title: string; sub?: string; image?: string }) {
  const s = useSite()
  useScriptFont()
  return (
    <section className="relative overflow-hidden">
      <div aria-hidden className="absolute top-0 right-0 h-full w-[34%]" style={{ background: 'var(--bz-p)', clipPath: 'ellipse(100% 92% at 100% 0%)' }} />
      <div className={`${W} relative grid items-center gap-8 py-12 @3xl:py-16 ${image ? '@4xl:grid-cols-[1.3fr_1fr]' : ''}`}>
        <div>
          <nav aria-label="Breadcrumb" className="bz-muted mb-3 flex items-center gap-1.5 text-xs font-medium">
            <PageLink to="home" className="bz-link">Home</PageLink><ChevronRight size={12} /><span>{pageLabel(s.tpl, page)}</span>
          </nav>
          <GreenTitle as="h1" text={title} className="text-[clamp(2.3rem,6cqw,4.2rem)] leading-[1.06]" />
          {sub && <p data-a="up" className="bz-muted mt-4 max-w-xl text-[1.02rem]">{sub}</p>}
        </div>
        {image && <div data-a="scale" className="relative hidden @4xl:block"><Plate src={image} className="mx-auto aspect-square w-full max-w-[320px]" /></div>}
      </div>
    </section>
  )
}

// ------------------------------------------------------------------ footer

export function CafeFooter() {
  const s = useSite()
  const c = s.c
  const x = classicText(s).banner
  const wa = c.contact.whatsapp
  return (
    <footer className="mt-20 @3xl:mt-28">
      <div className="relative pb-28 text-white @3xl:pb-10" style={{ background: greenBg, borderRadius: 'clamp(28px, 5cqw, 64px) clamp(28px, 5cqw, 64px) 0 0' }}>
        {c.classic.banner.on && (
          <div className={`${W} grid items-center gap-6 border-b border-white/15 py-10 @3xl:grid-cols-[1.3fr_1fr] @3xl:py-12`}>
            <div className="flex items-start gap-4">
              <Sprout size={40} strokeWidth={1.4} className="mt-1 shrink-0 opacity-80" />
              <div>
                <Words as="h2" text={x.title} className="bz-h block text-[clamp(1.6rem,3.6cqw,2.4rem)] leading-tight" />
                <p className="mt-2 max-w-lg text-[14px] opacity-80">{x.text}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2.5 @3xl:justify-end">
              <PageLink data-h="magnet" to="menu" className="bz-btn bz-arrow h-12 px-6" style={{ background: '#fff', color: 'var(--bz-p)' }}>{x.button} <ArrowRight size={16} /></PageLink>
              {wa && <a href={waHref(wa, `Hi ${s.name}! Please send me your offers.`)} target="_blank" rel="noreferrer" className="bz-btn h-12 px-6" style={{ boxShadow: 'inset 0 0 0 1.5px rgb(255 255 255 / 0.5)' }}><WhatsApp size={17} /> Get offers</a>}
            </div>
          </div>
        )}
        <div className={`${W} grid gap-10 pt-10 @3xl:grid-cols-[1.4fr_1fr_1fr_1.3fr]`}>
          <div>
            <div className="bz-script text-[2.2rem] leading-none">{s.name}</div>
            {c.tagline && <p className="mt-3 max-w-xs text-sm opacity-75">{c.tagline}</p>}
            <div className="mt-4 flex gap-2">{socialLinks(s).map((v) => <a key={v.label} href={v.href} target="_blank" rel="noreferrer" aria-label={v.label} className="grid size-9 place-items-center rounded-full bg-white/10 transition hover:bg-white/20">{v.icon}</a>)}</div>
          </div>
          <Col title="Quick links">{s.pages.map((p) => <PageLink key={p} to={p} className="bz-link w-fit">{pageLabel(s.tpl, p)}</PageLink>)}</Col>
          <Col title="Our menu">{s.cats.slice(0, 6).map((g) => <PageLink key={g.cat.id} to="menu" cat={g.cat.id} className="bz-link w-fit">{g.cat.name}</PageLink>)}</Col>
          <Col title="Contact info">
            {s.address && <span className="flex items-start gap-2"><MapPin size={14} className="mt-0.5 shrink-0" /> {s.address}</span>}
            {s.phone && <a href={telHref(s.phone)} className="flex items-center gap-2"><Phone size={14} /> {s.phone}</a>}
            {c.contact.email && <a href={`mailto:${c.contact.email}`} className="flex items-center gap-2"><Mail size={14} /> {c.contact.email}</a>}
            <span className="flex items-center gap-2"><Clock size={14} /> {s.hours.label}</span>
          </Col>
        </div>
        <div className={`${W} mt-10 flex flex-wrap items-center justify-between gap-2 border-t border-white/15 pt-5 text-xs opacity-60`}>
          <span>© {new Date().getFullYear()} {s.name}</span>
          <a href="https://bitechez.com" target="_blank" rel="noreferrer" className="hover:underline">Website by BiteChez</a>
        </div>
      </div>
    </footer>
  )
}

function Col({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <div className="text-[15px] font-bold">{title}</div>
      <div className="mt-3 grid gap-2 text-sm opacity-80">{children}</div>
    </div>
  )
}
