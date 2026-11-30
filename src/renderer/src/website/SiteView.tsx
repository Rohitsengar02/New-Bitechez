import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ShoppingBag, X, ArrowRight, Bike, Store, Phone, Clock, MapPin, Menu as MenuIcon } from 'lucide-react'
import './kit.css'
import { type SiteData, type SiteItem, themeVars, ensureFonts, openState, orderHours, inr, normalizeConfig } from './types'
import { useCart, cartTotals, linePrice } from './cart'
import { Instagram, Facebook, Youtube, WhatsApp } from './icons'
import { Ctx, useSite as useSiteCtx, PageLink, PAGE_LABEL, pageLabel, telHref, waHref, type PageId, type SiteCtx, type CatInfo } from './ctx'
import { useSiteMotion, useSmoothScroll, effectiveLevel, scrollToTarget } from './motion'
import { ItemSheet, Sheet, Dish, Stars } from './blocks'
import HomePage from './home'
import { MenuPage, ReviewsPage, ContactPage } from './pages'
import { ClassicHome, ClassicNav, ClassicFooter, StoryPage, ClassicContact } from './classic'
import Checkout from './Checkout'
import Track from './Track'

// One restaurant's website: home, menu, reviews and contact pages in one of four templates.
// The same component is the live site and the preview in More tools › Website. Layout follows the width of the
// page (container queries), so the phone preview in the editor looks exactly like a real phone.

const PAGES: PageId[] = ['home', 'menu', 'story', 'reviews', 'contact']
const basePath = () => (typeof location === 'undefined' ? '' : (location.pathname.match(/^\/s\/[a-z0-9-]+/)?.[0] ?? ''))
const pageFromPath = (): PageId => {
  if (typeof location === 'undefined') return 'home'
  const rest = location.pathname.slice(basePath().length).replace(/^\/+|\/+$/g, '')
  return (PAGES as string[]).includes(rest) ? (rest as PageId) : 'home'
}

export default function SiteView({ data: raw, preview = false, page: pageProp, onPage }: { data: SiteData; preview?: boolean; page?: PageId; onPage?: (p: PageId) => void }) {
  const data = useMemo(() => ({ ...raw, config: normalizeConfig(raw.config) }), [raw])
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
  const [ownPage, setOwnPage] = useState<PageId>(() => (preview ? 'home' : pageFromPath()))
  const [menuQuery, setMenuQuery] = useState<{ q: string; cat: string }>({ q: '', cat: '' })
  const [scroller, setScroller] = useState<HTMLElement | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  const name = c.name || data.restaurant.name
  const reviews = c.reviews.show && data.reviews && data.reviews.total > 0 ? data.reviews : null
  const classic = c.template === 'classic'
  const pages = PAGES.filter((p) => p === 'home' || p === 'menu' || (p === 'story' ? classic && c.pages.story : p === 'reviews' ? c.pages.reviews && !!reviews : c.pages.contact))
  const wanted = pageProp ?? ownPage
  const page = pages.includes(wanted) ? wanted : 'home'
  const level = effectiveLevel(c.motion.level)

  // In the editor the page scrolls inside the preview box, not the window.
  useLayoutEffect(() => setScroller(preview ? (rootRef.current?.parentElement ?? null) : null), [preview])
  useSmoothScroll(!preview && c.motion.smooth && level !== 'off')
  useSiteMotion(rootRef, { level: c.motion.level, scroller, runKey: `${c.template}|${page}|${t.hero}|${preview ? 'p' : 'l'}` })

  // Back and forward buttons, and order tracking at #/order/<id>?t=<token>.
  useEffect(() => {
    if (preview) return
    const onPop = () => setOwnPage(pageFromPath())
    const read = () => {
      const m = location.hash.match(/^#\/order\/([0-9a-f-]{36})\?t=([\w-]+)/)
      setTrack(m ? { id: m[1], token: m[2] } : null)
    }
    read()
    window.addEventListener('popstate', onPop)
    window.addEventListener('hashchange', read)
    return () => (window.removeEventListener('popstate', onPop), window.removeEventListener('hashchange', read))
  }, [preview])
  useEffect(() => {
    if (preview) return
    const title = c.seo.title || name
    document.title = page === 'home' ? title : `${pageLabel(c.template, page)} | ${name}`
  }, [page, preview, name, c.seo.title, c.template])

  const href = useCallback((p: PageId) => `${basePath()}/${p === 'home' ? '' : p}`, [])
  const go = useCallback(
    (p: PageId, o: { q?: string; cat?: string; anchor?: string } = {}) => {
      setNavOpen(false)
      setMenuQuery({ q: o.q ?? '', cat: o.cat ?? '' })
      if (onPage) onPage(p)
      else setOwnPage(p)
      if (!preview && p !== pageFromPath()) history.pushState(null, '', href(p))
      requestAnimationFrame(() => {
        const el = o.anchor ? rootRef.current?.querySelector<HTMLElement>(`#bz-${o.anchor}`) : null
        if (el) scrollToTarget(el, { scroller })
        else if (!(p === 'menu' && o.cat)) scrollToTarget(0, { immediate: true, scroller })
      })
    },
    [onPage, preview, href, scroller]
  )

  const canOrder = data.ordering.available
  const orderOpen = openState(orderHours(c))
  const gallery = c.gallery.filter(Boolean)
  const firstImg = data.menu.find((m) => m.image)?.image || ''
  const heroImg = c.home.hero.image || c.cover || gallery[0] || firstImg
  const totals = cartTotals(data.menu, cart.lines, { gstRate: data.outlet?.gstRate ?? 5, mode: 'delivery', deliveryFee: 0, freeAbove: 0 })

  const featured = useMemo(() => {
    const own = c.home.featured.map((id) => data.menu.find((m) => m.id === id)).filter(Boolean) as SiteItem[]
    if (own.length) return own
    const score = (m: SiteItem) => (m.tag ? 2 : 0) + (m.image ? 1 : 0)
    return [...data.menu].sort((a, b) => score(b) - score(a)).slice(0, 8)
  }, [c.home.featured, data.menu])
  const cats = useMemo<CatInfo[]>(
    () =>
      data.categories
        .map((cat) => {
          const items = data.menu.filter((m) => m.category === cat.id)
          return { cat, items, image: items.find((m) => m.image)?.image ?? '', sample: items[0] }
        })
        .filter((g) => g.items.length),
    [data.categories, data.menu]
  )
  const prices = data.menu.map((m) => (m.variants.length ? Math.min(...m.variants.map((v) => v.price)) : m.price)).filter((p) => p > 0)

  const ctx: SiteCtx = {
    data, c, t, tpl: c.template, preview, name,
    phone: data.outlet?.phone || c.contact.phone,
    address: data.outlet?.address || c.contact.address,
    hours: openState(c.hours), reviews, canOrder, gallery, heroImg, featured, cats,
    minPrice: prices.length ? Math.min(...prices) : 0,
    qtyOf: (id) => cart.lines.filter((l) => l.id === id).reduce((s, l) => s + l.qty, 0),
    add: (m) => (m.variants.length || m.addOns.length ? setItem(m) : cart.add({ id: m.id, addOns: [], qty: 1 })),
    dec: (m) => {
      const l = [...cart.lines].reverse().find((x) => x.id === m.id)
      if (l) cart.setQty(l.key, l.qty - 1)
    },
    page, pages, go, href, menuQuery,
    openCart: () => setCartOpen(true),
    cartCount: totals.count,
    scroller
  }

  return (
    <Ctx.Provider value={ctx}>
      <div ref={rootRef} className={`bz-root relative min-h-full ${t.buttons === 'outline' ? 'bz-outline' : ''} ${level === 'off' ? 'bz-calm' : ''}`} style={vars} data-template={c.template}>
        {c.announcement.active && c.announcement.text && (
          <div className="px-4 py-2 text-center text-[13px] font-semibold" style={{ background: 'var(--bz-a)', color: 'var(--bz-a-fg)' }}>{c.announcement.text}</div>
        )}
        {c.template === 'market' && <InfoStrip />}
        {classic ? <ClassicNav /> : <Nav navOpen={navOpen} setNavOpen={setNavOpen} />}

        <motion.main key={page} initial={level === 'off' ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.35 }}>
          {page === 'menu' ? <MenuPage /> : page === 'story' ? <StoryPage /> : page === 'reviews' ? <ReviewsPage /> : page === 'contact' ? (classic ? <ClassicContact /> : <ContactPage />) : classic ? <ClassicHome /> : <HomePage />}
        </motion.main>

        {classic ? <ClassicFooter /> : <Footer />}

        {/* floating cart bar (phones) */}
        <AnimatePresence>
          {canOrder && totals.count > 0 && !cartOpen && (
            <motion.div initial={{ y: 90, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 90, opacity: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 34 }} className={`${preview ? 'sticky' : 'fixed'} inset-x-0 bottom-0 z-40 p-3 @3xl:hidden`} style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
              <button onClick={() => setCartOpen(true)} className="bz-btn bz-btn-p h-14 w-full justify-between px-5 text-base shadow-2xl">
                <span className="flex items-center gap-2"><ShoppingBag size={18} /> {totals.count} item{totals.count > 1 ? 's' : ''} · {inr(totals.subtotal)}</span>
                <span className="flex items-center gap-1">View cart <ArrowRight size={18} /></span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        <ItemSheet item={item} onClose={() => setItem(null)} preview={preview} />
        <Checkout open={cartOpen} onClose={() => setCartOpen(false)} data={data} preview={preview} hoursOpen={orderOpen.open} hoursLabel={orderOpen.label} onPlaced={(o) => {
          setCartOpen(false)
          if (!preview) location.hash = `#/order/${o.id}?t=${o.token}`
        }} />
        <AnimatePresence>{track && <Track key={track.id} id={track.id} token={track.token} data={data} phone={ctx.phone} onClose={() => (history.replaceState(null, '', location.pathname + location.search), setTrack(null))} />}</AnimatePresence>
      </div>
    </Ctx.Provider>
  )
}

// ------------------------------------------------------------------ top strip, navigation and footer

function InfoStrip() {
  const s = useSiteCtx()
  return (
    <div className="hidden border-b text-xs font-semibold @3xl:block" style={{ borderColor: 'var(--bz-line)' }}>
      <div className="bz-muted mx-auto flex max-w-6xl items-center gap-6 px-6 py-2">
        <span className="flex items-center gap-1.5"><Clock size={13} /> {s.hours.label}</span>
        {s.address && <span className="flex min-w-0 items-center gap-1.5"><MapPin size={13} /> <span className="truncate">{s.address}</span></span>}
        {s.phone && <a href={telHref(s.phone)} className="ml-auto flex items-center gap-1.5"><Phone size={13} /> {s.phone}</a>}
      </div>
    </div>
  )
}


function Logo() {
  const s = useSiteCtx()
  return (
    <PageLink to="home" className="flex min-w-0 items-center gap-2.5" aria-label={`${s.name} home`}>
      {s.c.logo ? <img src={s.c.logo} alt="" className="size-9 shrink-0 object-cover" style={{ borderRadius: s.tpl === 'bold' ? '999px' : 'var(--bz-r-sm)' }} /> : <span className="bz-h grid size-9 shrink-0 place-items-center text-lg font-bold" style={{ background: 'var(--bz-p)', color: 'var(--bz-p-fg)', borderRadius: s.tpl === 'bold' ? '999px' : 'var(--bz-r-sm)' }}>{s.name.slice(0, 1)}</span>}
      <span className={`bz-h truncate text-[1.15rem] font-semibold ${s.tpl === 'bold' ? 'font-extrabold uppercase' : ''}`}>{s.name}</span>
    </PageLink>
  )
}

function Nav({ navOpen, setNavOpen }: { navOpen: boolean; setNavOpen: (f: (v: boolean) => boolean) => void }) {
  const s = useSiteCtx()
  const dark = s.tpl === 'cafe'
  const links = s.pages
  const style: CSSProperties = dark
    ? { background: 'color-mix(in srgb, color-mix(in srgb, var(--bz-p) 26%, #0d0907) 92%, transparent)', color: '#fbf6ef', borderColor: 'rgb(255 255 255 / 0.08)' }
    : { background: 'color-mix(in srgb, var(--bz-bg) 86%, transparent)', borderColor: 'var(--bz-line)' }
  const cartBtn = s.canOrder && s.data.menu.length > 0 && (
    <button data-h="magnet" onClick={() => (s.cartCount ? s.openCart() : s.go('menu'))} className="bz-btn bz-btn-p h-10 px-4 text-sm">
      <ShoppingBag size={16} />
      <span className="hidden @md:inline">{s.cartCount ? 'Cart' : s.tpl === 'bold' ? 'Order now' : 'Order online'}</span>
      {s.cartCount > 0 && <span key={s.cartCount} className="bz-pop grid h-5 min-w-5 place-items-center rounded-full px-1 text-[11px] font-bold" style={{ background: 'var(--bz-p-fg)', color: 'var(--bz-p)' }}>{s.cartCount}</span>}
    </button>
  )
  return (
    <header className="sticky top-0 z-30 border-b" style={{ ...style, backdropFilter: 'blur(14px) saturate(1.4)', WebkitBackdropFilter: 'blur(14px) saturate(1.4)' }}>
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 @3xl:px-6">
        <Logo />
        <nav className="ml-auto hidden items-center gap-1 @4xl:flex" aria-label="Main">
          {links.map((p) => (
            <PageLink key={p} to={p} aria-current={s.page === p ? 'page' : undefined} className={`relative rounded-full px-3.5 py-2 text-sm font-semibold transition ${s.tpl === 'bold' ? 'tracking-wide uppercase' : ''}`} style={{ opacity: s.page === p ? 1 : 0.72 }}>
              {PAGE_LABEL[p]}
              {s.page === p && <motion.span layoutId="bz-nav-dot" className="absolute inset-x-3.5 -bottom-0.5 h-0.5 rounded-full" style={{ background: 'var(--bz-p)' }} />}
            </PageLink>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2 @4xl:ml-2">
          {cartBtn}
          <button onClick={() => setNavOpen((v) => !v)} className="grid size-10 place-items-center rounded-full @4xl:hidden" style={{ boxShadow: `inset 0 0 0 1px ${dark ? 'rgb(255 255 255 / 0.2)' : 'var(--bz-line)'}` }} aria-label="Menu" aria-expanded={navOpen}>
            {navOpen ? <X size={18} /> : <MenuIcon size={18} />}
          </button>
        </div>
      </div>
      <AnimatePresence>
        {navOpen && (
          <motion.nav initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }} className="overflow-hidden border-t @4xl:hidden" style={{ borderColor: 'inherit' }}>
            <div className="grid gap-1 px-4 py-3">
              {links.map((p, i) => (
                <motion.div key={p} initial={{ x: -14, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: 0.04 * i }}>
                  <PageLink to={p} className={`bz-h flex items-center justify-between py-2.5 text-2xl font-semibold ${s.tpl === 'bold' ? 'font-extrabold uppercase' : ''}`} style={{ color: s.page === p ? 'var(--bz-p)' : undefined }}>{PAGE_LABEL[p]}<ArrowRight size={18} className="opacity-40" /></PageLink>
                </motion.div>
              ))}
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  )
}

function Footer() {
  const s = useSiteCtx()
  const c = s.c
  const socials = [
    c.contact.instagram && { href: c.contact.instagram, icon: <Instagram />, label: 'Instagram' },
    c.contact.facebook && { href: c.contact.facebook, icon: <Facebook />, label: 'Facebook' },
    c.contact.youtube && { href: c.contact.youtube, icon: <Youtube />, label: 'YouTube' },
    c.contact.whatsapp && { href: waHref(c.contact.whatsapp), icon: <WhatsApp />, label: 'WhatsApp' }
  ].filter(Boolean) as { href: string; icon: ReactNode; label: string }[]
  const tone: CSSProperties =
    s.tpl === 'cafe' ? { background: 'color-mix(in srgb, var(--bz-p) 22%, #0a0705)', color: '#fbf6ef' }
    : s.tpl === 'market' ? { background: 'color-mix(in srgb, var(--bz-p) 88%, #000)', color: '#fff' }
    : s.tpl === 'bold' ? { background: 'var(--bz-fg)', color: 'var(--bz-bg)' }
    : { background: 'var(--bz-card)', borderTop: '1px solid var(--bz-line)' }
  const inverted = s.tpl !== 'classic'
  const muted = inverted ? 'opacity-70' : 'bz-muted'
  return (
    <footer className="mt-24 pb-28 @3xl:pb-10" style={tone}>
      {s.tpl === 'bold' && (
        <div className="overflow-hidden pt-10"><div data-a="up" className="bz-h px-4 text-center leading-[0.85] font-black whitespace-nowrap uppercase opacity-95" style={{ fontSize: `min(11rem, ${Math.min(14, 150 / Math.max(6, s.name.length))}cqw)` }}>{s.name}</div></div>
      )}
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 @3xl:grid-cols-[1.4fr_1fr_1fr_1fr] @3xl:px-6">
        <div>
          <div className="flex items-center gap-3">
            {c.logo ? <img src={c.logo} alt="" className="size-11 object-cover" style={{ borderRadius: 'var(--bz-r-sm)' }} /> : <span className="bz-h grid size-11 place-items-center text-xl font-bold" style={{ background: 'var(--bz-p)', color: 'var(--bz-p-fg)', borderRadius: 'var(--bz-r-sm)' }}>{s.name.slice(0, 1)}</span>}
            <div className="bz-h text-2xl font-semibold">{s.name}</div>
          </div>
          {c.tagline && <p className={`mt-3 max-w-sm text-sm ${muted}`}>{c.tagline}</p>}
          {s.reviews && <div className={`mt-3 flex items-center gap-2 text-sm ${muted}`}><Stars value={s.reviews.rating} size={13} /> {s.reviews.rating.toFixed(1)} on Google</div>}
          {socials.length > 0 && (
            <div className="mt-5 flex gap-2">
              {socials.map((x) => <a key={x.label} href={x.href} target="_blank" rel="noreferrer" aria-label={x.label} className="grid size-10 place-items-center rounded-full transition hover:-translate-y-0.5" style={{ boxShadow: `inset 0 0 0 1px ${inverted ? 'rgb(255 255 255 / 0.25)' : 'var(--bz-line)'}` }}>{x.icon}</a>)}
            </div>
          )}
        </div>
        <div>
          <div className="text-xs font-bold tracking-widest uppercase" style={{ color: inverted ? 'var(--bz-a)' : 'var(--bz-p)' }}>Pages</div>
          <div className={`mt-3 grid gap-2 text-sm ${muted}`}>{s.pages.map((p) => <PageLink key={p} to={p} className="bz-link w-fit">{PAGE_LABEL[p]}</PageLink>)}</div>
        </div>
        <div>
          <div className="text-xs font-bold tracking-widest uppercase" style={{ color: inverted ? 'var(--bz-a)' : 'var(--bz-p)' }}>Menu</div>
          <div className={`mt-3 grid gap-2 text-sm ${muted}`}>{s.cats.slice(0, 6).map((g) => <PageLink key={g.cat.id} to="menu" cat={g.cat.id} className="bz-link w-fit">{g.cat.name}</PageLink>)}</div>
        </div>
        <div>
          <div className="text-xs font-bold tracking-widest uppercase" style={{ color: inverted ? 'var(--bz-a)' : 'var(--bz-p)' }}>Order</div>
          <div className={`mt-3 grid gap-2 text-sm ${muted}`}>
            {s.canOrder ? (
              <>
                {c.ordering.delivery && <span className="flex items-center gap-2"><Bike size={15} /> Delivery{c.ordering.area ? `: ${c.ordering.area}` : ''}</span>}
                {c.ordering.pickup && <span className="flex items-center gap-2"><Store size={15} /> Pickup from the restaurant</span>}
                <span>Secure online payment</span>
              </>
            ) : (
              <span>{s.phone ? <>Call <a href={telHref(s.phone)} className="font-bold underline">{s.phone}</a> to order</> : 'Visit us to order'}</span>
            )}
            {s.phone && s.canOrder && <a href={telHref(s.phone)} className="flex items-center gap-2"><Phone size={15} /> {s.phone}</a>}
          </div>
        </div>
      </div>
      <div className={`mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 text-xs @3xl:px-6 ${inverted ? 'opacity-60' : 'bz-faint'}`}>
        <span>© {new Date().getFullYear()} {s.name}</span>
        <a href="https://bitechez.com" target="_blank" rel="noreferrer" className="hover:underline">Website by BiteChez</a>
      </div>
    </footer>
  )
}

export { Stars, Dish, Sheet, linePrice }
