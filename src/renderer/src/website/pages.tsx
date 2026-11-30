import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Search, Leaf, MapPin, Phone, Mail, Clock, Navigation, Bike, Store, Star, Send, ArrowRight, ShieldCheck } from 'lucide-react'
import { inr } from './types'
import { useSite, PageLink, telHref, waHref, PAGE_LABEL, type PageId } from './ctx'
import { Words, scrollToTarget } from './motion'
import { ItemCard, Wrap, Stars } from './blocks'
import { ClassicBanner, ClassicCard } from './classic'
import { ReviewCard, HoursList, MapCard, directionsUrl } from './home'
import { Instagram, Facebook, Youtube, WhatsApp, GoogleG } from './icons'

// The menu, reviews and contact pages. Each opens with a banner in the template's style.

function Banner({ page, title, sub }: { page: PageId; title: string; sub?: string }) {
  const s = useSite()
  if (s.tpl === 'classic') return <ClassicBanner page={page} title={title} sub={sub} />
  const dark = s.tpl === 'cafe'
  const bold = s.tpl === 'bold'
  return (
    <div className="relative overflow-hidden" style={dark ? { background: 'color-mix(in srgb, var(--bz-p) 26%, #0d0907)', color: '#fbf6ef' } : bold ? { background: 'var(--bz-p)', color: 'var(--bz-p-fg)' } : { background: 'var(--bz-soft)' }}>
      <div aria-hidden className="absolute -top-24 -right-16 size-72 rounded-full opacity-40 blur-3xl" style={{ background: 'var(--bz-a)' }} />
      <Wrap className="relative py-12 @3xl:py-16">
        <nav data-a="up" aria-label="Breadcrumb" className={`mb-3 flex items-center gap-2 text-xs font-semibold ${dark || bold ? 'opacity-75' : 'bz-muted'}`}>
          <PageLink to="home" className="bz-link">{PAGE_LABEL.home}</PageLink><span>/</span><span>{PAGE_LABEL[page]}</span>
        </nav>
        <Words as="h1" text={title} className={`bz-h block text-[clamp(2.4rem,7cqw,4.6rem)] leading-none font-bold ${bold ? 'font-black uppercase' : ''}`} />
        {sub && <p data-a="up" className={`mt-4 max-w-2xl text-[1.05rem] ${dark || bold ? 'opacity-85' : 'bz-muted'}`}>{sub}</p>}
      </Wrap>
    </div>
  )
}

// ------------------------------------------------------------------ menu

export function MenuPage() {
  const s = useSite()
  const [q, setQ] = useState(s.menuQuery.q)
  const [veg, setVeg] = useState(false)
  const [active, setActive] = useState(s.menuQuery.cat || s.data.categories[0]?.id || '')
  const refs = useRef<Record<string, HTMLDivElement | null>>({})
  const bar = useRef<HTMLDivElement>(null)
  const hasNonVeg = s.data.menu.some((m) => !m.veg)
  const o = s.c.ordering

  const groups = useMemo(() => {
    const term = q.trim().toLowerCase()
    return s.data.categories
      .map((cat) => ({ cat, items: s.data.menu.filter((m) => m.category === cat.id && (!veg || m.veg) && (!term || m.name.toLowerCase().includes(term) || m.description.toLowerCase().includes(term))) }))
      .filter((g) => g.items.length)
  }, [s.data.menu, s.data.categories, q, veg])

  const jump = (id: string, immediate = false) => {
    const el = refs.current[id]
    if (el) scrollToTarget(el, { offset: -150, immediate, scroller: s.scroller })
  }
  // Opened from a category card: go straight to that category.
  useEffect(() => {
    if (!s.menuQuery.cat) return
    const t = setTimeout(() => jump(s.menuQuery.cat, true), 60)
    return () => clearTimeout(t)
  }, [s.menuQuery.cat]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setQ(s.menuQuery.q), [s.menuQuery.q])

  useEffect(() => {
    const io = new IntersectionObserver((es) => {
      const hit = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
      if (hit) setActive((hit.target as HTMLElement).dataset.cat ?? '')
    }, { root: s.scroller, rootMargin: '-160px 0px -60% 0px' })
    Object.values(refs.current).forEach((el) => el && io.observe(el))
    return () => io.disconnect()
  }, [groups, s.scroller])
  useEffect(() => {
    const el = bar.current
    const chip = el?.querySelector<HTMLElement>(`[data-chip="${active}"]`)
    if (el && chip) el.scrollTo({ left: chip.offsetLeft - (el.clientWidth - chip.offsetWidth) / 2, behavior: 'smooth' })
  }, [active])

  const how = s.canOrder ? `Pay online${o.delivery ? ', get it delivered' : ''}${o.pickup ? `${o.delivery ? ' or' : ','} pick it up` : ''}.` : s.phone ? `Call ${s.phone} to order.` : ''
  return (
    <>
      {s.tpl === 'classic' ? (
        <ClassicBanner page="menu" title={s.c.classic.shop.title || (s.canOrder ? 'Shop our menu. Fresh, every day.' : 'Our menu. Fresh, every day.')} sub={s.c.classic.shop.text || `${s.data.menu.length} dishes from ${s.name}. ${how}`.trim()} image={s.c.classic.shop.image || s.featured.find((m) => m.image)?.image} />
      ) : (
        <Banner page="menu" title={s.canOrder ? 'Order online' : 'Our menu'} sub={`${s.data.menu.length} dishes from ${s.name}. ${how}`.trim()} />
      )}
      <Wrap className="pt-6 pb-8">
        {s.canOrder && (o.minOrder > 0 || o.freeDeliveryAbove > 0 || o.deliveryFee > 0) && (
          <div data-a="up" className="mb-4 flex flex-wrap gap-2 text-[13px] font-semibold">
            {o.freeDeliveryAbove > 0 && o.delivery && <span className="bz-chip" style={{ background: 'var(--bz-soft)', boxShadow: 'none' }}><Bike size={14} /> Free delivery above {inr(o.freeDeliveryAbove)}</span>}
            {o.deliveryFee > 0 && o.delivery && <span className="bz-chip">Delivery {inr(o.deliveryFee)}</span>}
            {o.minOrder > 0 && <span className="bz-chip">Minimum order {inr(o.minOrder)}</span>}
            <span className="bz-chip"><ShieldCheck size={14} /> Secure online payment</span>
          </div>
        )}
        <div className="grid gap-8 @5xl:grid-cols-[220px_minmax(0,1fr)]">
          <aside className="hidden @5xl:block">
            <div className="sticky top-24 space-y-1">
              <div className="bz-faint mb-2 text-xs font-bold tracking-widest uppercase">Categories</div>
              {groups.map((g) => (
                <button key={g.cat.id} onClick={() => jump(g.cat.id)} className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm font-semibold transition" style={active === g.cat.id ? { background: 'var(--bz-p)', color: 'var(--bz-p-fg)' } : undefined}>
                  <span className="truncate">{g.cat.emoji && <span className="mr-1.5">{g.cat.emoji}</span>}{g.cat.name}</span><span className="text-xs opacity-60">{g.items.length}</span>
                </button>
              ))}
            </div>
          </aside>
          <div className="min-w-0">
            <div className={`sticky ${s.tpl === 'classic' ? 'top-[4.5rem]' : 'top-16'} z-20 -mx-4 mb-6 px-4 py-3 @3xl:mx-0 @3xl:px-0`} style={{ background: 'color-mix(in srgb, var(--bz-bg) 92%, transparent)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)' }}>
              <div className="flex items-center gap-2">
                <div className="relative min-w-0 flex-1 @3xl:max-w-sm">
                  <Search size={16} className="bz-faint absolute top-1/2 left-3.5 -translate-y-1/2" />
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search dishes" className="bz-input h-10 rounded-full pl-10" aria-label="Search dishes" />
                </div>
                {hasNonVeg && <button onClick={() => setVeg((v) => !v)} className="bz-chip h-10" data-on={veg}><Leaf size={14} /> Veg only</button>}
              </div>
              <div ref={bar} className="bz-noscroll relative mt-3 flex gap-2 overflow-x-auto @5xl:hidden">
                {groups.map((g) => (
                  <button key={g.cat.id} data-chip={g.cat.id} data-on={active === g.cat.id} onClick={() => jump(g.cat.id)} className="bz-chip">
                    {g.cat.emoji && <span>{g.cat.emoji}</span>} {g.cat.name} <span className="opacity-50">{g.items.length}</span>
                  </button>
                ))}
              </div>
            </div>
            {!groups.length && <div className="bz-muted py-16 text-center">Nothing matches “{q}”.</div>}
            <div className="space-y-14">
              {groups.map((g) => (
                <div key={g.cat.id} ref={(el) => { refs.current[g.cat.id] = el }} data-cat={g.cat.id}>
                  <h2 className={`bz-h mb-5 flex items-baseline gap-3 text-[1.8rem] font-semibold ${s.tpl === 'bold' ? 'font-extrabold uppercase' : ''}`}>{g.cat.name}<span className="bz-faint font-sans text-sm font-semibold normal-case">{g.items.length} item{g.items.length > 1 ? 's' : ''}</span></h2>
                  <div data-a="stagger" className={s.tpl === 'classic' && s.t.menuLayout !== 'list' ? 'grid grid-cols-2 gap-3 @3xl:grid-cols-3 @3xl:gap-5 @6xl:grid-cols-4' : s.tpl === 'classic' ? 'grid gap-x-8 @4xl:grid-cols-2' : s.tpl === 'market' || s.tpl === 'cafe' ? 'grid grid-cols-2 gap-4 @3xl:grid-cols-3 @6xl:grid-cols-4' : 'grid gap-4 @xl:grid-cols-2 @6xl:grid-cols-3'}>
                    {g.items.map((m) => (s.tpl === 'classic' && s.t.menuLayout !== 'list' ? <ClassicCard key={m.id} m={m} /> : <ItemCard key={m.id} m={m} />))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Wrap>
    </>
  )
}

// ------------------------------------------------------------------ reviews

export function ReviewsPage() {
  const s = useSite()
  const r = s.reviews
  const write = s.data.outlet?.googleReviewUrl
  return (
    <>
      <Banner page="reviews" title="What guests say" sub={r ? `Rated ${r.rating.toFixed(1)} out of 5 from ${r.total.toLocaleString('en-IN')} Google reviews.` : 'Reviews from Google will show here.'} />
      <Wrap className="pt-10 pb-6">
        {r ? (
          <>
            <div className="grid items-start gap-6 @4xl:grid-cols-[320px_minmax(0,1fr)]">
              <div className="space-y-4 @4xl:sticky @4xl:top-24">
                <div data-a="scale" className="bz-card p-6 text-center">
                  <GoogleG size={34} />
                  <div className="bz-h mt-3 text-6xl font-bold"><span data-a="count" data-to={r.rating} data-dec={1}>{r.rating.toFixed(1)}</span></div>
                  <div className="mt-2 flex justify-center"><Stars value={r.rating} size={20} /></div>
                  <div className="bz-muted mt-2 text-sm">{r.total.toLocaleString('en-IN')} reviews on Google</div>
                  <div className="mt-5 grid gap-2">
                    {write && <a href={write} target="_blank" rel="noreferrer" className="bz-btn bz-btn-p h-11 text-sm"><Star size={16} /> Write a review</a>}
                    {r.url && <a href={r.url} target="_blank" rel="noreferrer" className="bz-btn bz-btn-o h-11 text-sm"><GoogleG size={16} /> See all on Google</a>}
                  </div>
                </div>
                {s.canOrder && (
                  <PageLink to="menu" className="bz-card bz-arrow flex items-center justify-between gap-3 p-4 font-bold" style={{ color: 'var(--bz-p)' }}>Try what they loved <ArrowRight size={16} /></PageLink>
                )}
              </div>
              <div data-a="stagger" className="columns-1 gap-4 @3xl:columns-2">
                {r.items.map((x, i) => <div key={i} className="mb-4 break-inside-avoid"><ReviewCard x={x} clamp={false} /></div>)}
              </div>
            </div>
            <p className="bz-faint mt-6 text-xs">Reviews and ratings from Google. Google shows up to 5 recent reviews; read all {r.total.toLocaleString('en-IN')} on Google.</p>
          </>
        ) : (
          <div className="bz-muted py-16 text-center">No reviews to show yet.</div>
        )}
      </Wrap>
    </>
  )
}

// ------------------------------------------------------------------ contact

export function ContactPage() {
  const s = useSite()
  const c = s.c.contact
  const wa = c.whatsapp || ''
  const [msg, setMsg] = useState({ name: '', text: '' })
  const send = (e: FormEvent) => {
    e.preventDefault()
    const body = `Hi ${s.name}! ${msg.text.trim()}${msg.name.trim() ? `\n\n— ${msg.name.trim()}` : ''}`
    if (wa) window.open(waHref(wa, body), '_blank', 'noopener')
    else if (c.email) location.href = `mailto:${c.email}?subject=${encodeURIComponent(`Message for ${s.name}`)}&body=${encodeURIComponent(body)}`
  }
  const socials = [
    c.instagram && { href: c.instagram, icon: <Instagram />, label: 'Instagram' },
    c.facebook && { href: c.facebook, icon: <Facebook />, label: 'Facebook' },
    c.youtube && { href: c.youtube, icon: <Youtube />, label: 'YouTube' }
  ].filter(Boolean) as { href: string; icon: React.ReactNode; label: string }[]
  const ways = [
    s.phone && { icon: <Phone size={20} />, label: 'Call us', value: s.phone, href: telHref(s.phone) },
    wa && { icon: <WhatsApp size={20} />, label: 'WhatsApp', value: wa, href: waHref(wa, `Hi ${s.name}!`) },
    c.email && { icon: <Mail size={20} />, label: 'Email', value: c.email, href: `mailto:${c.email}` },
    s.address && { icon: <Navigation size={20} />, label: 'Directions', value: 'Open in Google Maps', href: directionsUrl(s) }
  ].filter(Boolean) as { icon: React.ReactNode; label: string; value: string; href: string }[]
  return (
    <>
      <Banner page="contact" title="Visit or get in touch" sub={[s.hours.label, s.address].filter(Boolean).join(' · ')} />
      <Wrap className="pt-10 pb-6">
        {ways.length > 0 && (
          <div data-a="stagger" className="grid gap-3 @md:grid-cols-2 @4xl:grid-cols-4">
            {ways.map((w) => (
              <a key={w.label} href={w.href} target={w.href.startsWith('http') ? '_blank' : undefined} rel="noreferrer" className="bz-card bz-lift flex items-center gap-3.5 p-4">
                <span className="grid size-12 shrink-0 place-items-center rounded-full" style={{ background: 'var(--bz-soft)', color: 'var(--bz-p)' }}>{w.icon}</span>
                <span className="min-w-0"><span className="bz-faint block text-xs font-bold tracking-wider uppercase">{w.label}</span><span className="block truncate font-semibold">{w.value}</span></span>
              </a>
            ))}
          </div>
        )}
        <div className="mt-6 grid gap-4 @4xl:grid-cols-[1fr_1.3fr]">
          <div className="space-y-4">
            {s.address && (
              <div data-a="up" className="bz-card p-6">
                <div className="flex items-center gap-2 font-bold"><MapPin size={18} style={{ color: 'var(--bz-p)' }} /> Address</div>
                <p className="bz-muted mt-2">{s.address}</p>
              </div>
            )}
            {s.c.hours && (
              <div data-a="up" className="bz-card p-6">
                <div className="mb-3 flex items-center justify-between gap-2"><span className="flex items-center gap-2 font-bold"><Clock size={18} style={{ color: 'var(--bz-p)' }} /> Opening hours</span><span className="rounded-full px-2.5 py-1 text-xs font-bold" style={{ background: s.hours.open ? '#dcfce7' : '#ffedd5', color: s.hours.open ? '#166534' : '#9a3412' }}>{s.hours.label}</span></div>
                <HoursList />
              </div>
            )}
            {s.canOrder && (
              <div data-a="up" className="bz-card space-y-2 p-6 text-sm">
                <div className="font-bold">Ordering</div>
                {s.c.ordering.delivery && <div className="bz-muted flex items-center gap-2"><Bike size={15} /> Delivery{s.c.ordering.area ? `: ${s.c.ordering.area}` : ''}</div>}
                {s.c.ordering.pickup && <div className="bz-muted flex items-center gap-2"><Store size={15} /> Pickup from the restaurant</div>}
                <div className="bz-muted flex items-center gap-2"><ShieldCheck size={15} /> Secure online payment, no cash on delivery</div>
              </div>
            )}
          </div>
          <div className="space-y-4">
            <MapCard className="min-h-[360px]" />
            {(wa || c.email) && (
              <form data-a="up" onSubmit={send} className="bz-card space-y-3 p-6">
                <div className="bz-h text-2xl font-semibold">Send us a message</div>
                <p className="bz-muted text-sm">{wa ? 'Your message opens in WhatsApp, ready to send.' : 'Your message opens in your email app.'}</p>
                <input value={msg.name} onChange={(e) => setMsg({ ...msg, name: e.target.value.slice(0, 60) })} placeholder="Your name" className="bz-input" />
                <textarea value={msg.text} onChange={(e) => setMsg({ ...msg, text: e.target.value.slice(0, 600) })} placeholder="Table booking, party order, a question…" rows={4} className="bz-input" required />
                <button className="bz-btn bz-btn-p h-12 w-full"><Send size={16} /> Send message</button>
              </form>
            )}
            {socials.length > 0 && (
              <div data-a="up" className="bz-card flex flex-wrap items-center gap-3 p-5">
                <span className="mr-auto font-bold">Follow us</span>
                {socials.map((x) => <a key={x.label} href={x.href} target="_blank" rel="noreferrer" aria-label={x.label} className="grid size-11 place-items-center rounded-full transition hover:-translate-y-0.5" style={{ boxShadow: 'inset 0 0 0 1px var(--bz-line)' }}>{x.icon}</a>)}
              </div>
            )}
          </div>
        </div>
      </Wrap>
    </>
  )
}
