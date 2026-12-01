import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ShoppingBag, ArrowRight, Receipt } from 'lucide-react'
import './kit.css'
import { type SiteData, type SiteItem, themeVars, ensureFonts, openState, orderHours, inr, normalizeConfig } from './types'
import { useCart, cartTotals, linePrice, myOrders } from './cart'
import { Ctx, pageLabel, type PageId, type SiteCtx, type CatInfo } from './ctx'
import { useSiteMotion, useSmoothScroll, effectiveLevel, scrollToTarget } from './motion'
import { ItemSheet, Sheet, Dish, Stars } from './blocks'
import { MenuPage, ReviewsPage } from './pages'
import { ClassicHome, ClassicNav, ClassicFooter, StoryPage, ClassicContact } from './classic'
import { BoldHome, BoldNav, BoldFooter } from './bold'
import { MarketHome, MarketNav, MarketFooter } from './market'
import { CafeHome, CafeNav, CafeFooter } from './cafe'
import Checkout from './Checkout'
import Track from './Track'
import MyOrders, { useMyOrders, isRunning, orderState } from './MyOrders'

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
  const [ordersOpen, setOrdersOpen] = useState(false)
  const mine = useMyOrders(raw.slug, !preview)
  const [ownPage, setOwnPage] = useState<PageId>(() => (preview ? 'home' : pageFromPath()))
  const [menuQuery, setMenuQuery] = useState<{ q: string; cat: string }>({ q: '', cat: '' })
  const [scroller, setScroller] = useState<HTMLElement | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  const name = c.name || data.restaurant.name
  const reviews = c.reviews.show && data.reviews && data.reviews.total > 0 ? data.reviews : null
  const pages = PAGES.filter((p) => p === 'home' || p === 'menu' || (p === 'story' ? c.pages.story : p === 'reviews' ? c.pages.reviews && !!reviews : c.pages.contact))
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
      setOrdersOpen(location.hash === '#/orders')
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

  const liveOrder = mine.orders?.find(isRunning) ?? null
  const openTrack = (id: string) => {
    const m = myOrders(data.slug).find((x) => x.id === id)
    if (m) location.hash = `#/order/${m.id}?t=${m.token}`
  }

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
        {c.template === 'bold' ? <BoldNav /> : c.template === 'market' ? <MarketNav /> : c.template === 'cafe' ? <CafeNav /> : <ClassicNav />}

        <motion.main key={page} initial={level === 'off' ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.35 }}>
          {page === 'menu' ? <MenuPage /> : page === 'story' ? <StoryPage /> : page === 'reviews' ? <ReviewsPage /> : page === 'contact' ? <ClassicContact /> : c.template === 'bold' ? <BoldHome /> : c.template === 'market' ? <MarketHome /> : c.template === 'cafe' ? <CafeHome /> : <ClassicHome />}
        </motion.main>

        {c.template === 'bold' ? <BoldFooter /> : c.template === 'market' ? <MarketFooter /> : c.template === 'cafe' ? <CafeFooter /> : <ClassicFooter />}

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
          mine.reload()
        }} />
        {/* My orders: the guest's running order (live) or their past orders, one tap away on every page */}
        <AnimatePresence>
          {!preview && liveOrder && !cartOpen && !track && !ordersOpen && (
            <motion.button
              key="live"
              initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              onClick={() => openTrack(liveOrder.id)}
              className={`bz-card fixed left-3 z-40 flex max-w-[calc(100%-1.5rem)] items-center gap-2.5 rounded-full py-2 pr-4 pl-2 text-left shadow-xl @3xl:bottom-5 @3xl:left-5 ${canOrder && totals.count > 0 ? 'bottom-[5.5rem]' : 'bottom-4'}`}
              aria-label={`Track order ${liveOrder.code}`}
            >
              <span className="relative grid size-9 shrink-0 place-items-center rounded-full" style={{ background: 'var(--bz-p)', color: 'var(--bz-p-fg)' }}>
                <span className="absolute inset-0 animate-ping rounded-full opacity-25" style={{ background: 'var(--bz-p)' }} />
                <Receipt size={16} />
              </span>
              <span className="min-w-0">
                <span className="bz-faint block text-[11px] leading-tight font-semibold">Order #{liveOrder.code}</span>
                <span className="block truncate text-sm leading-tight font-bold">{orderState(liveOrder).label}</span>
              </span>
            </motion.button>
          )}
          {!preview && !liveOrder && !!mine.orders?.length && !cartOpen && !track && !ordersOpen && (
            <motion.button
              key="all"
              initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }} transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              onClick={() => (location.hash = '#/orders')}
              className={`bz-card fixed left-3 z-40 flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold shadow-lg @3xl:bottom-5 @3xl:left-5 ${canOrder && totals.count > 0 ? 'bottom-[5.5rem]' : 'bottom-4'}`}
            >
              <Receipt size={16} style={{ color: 'var(--bz-p)' }} /> My orders
            </motion.button>
          )}
        </AnimatePresence>
        <AnimatePresence>
          {ordersOpen && !track && <MyOrders key="orders" data={data} onTrack={openTrack} onClose={() => (history.replaceState(null, '', location.pathname + location.search), setOrdersOpen(false))} />}
        </AnimatePresence>
        <AnimatePresence>{track && <Track key={track.id} id={track.id} token={track.token} data={data} phone={ctx.phone} onAll={() => (location.hash = '#/orders')} onClose={() => (history.replaceState(null, '', location.pathname + location.search), setTrack(null), mine.reload())} />}</AnimatePresence>
      </div>
    </Ctx.Provider>
  )
}

export { Stars, Dish, Sheet, linePrice }
