import { useEffect, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Star, X, Plus, Minus, Check, ShoppingBag, ArrowRight, ChevronLeft, ChevronRight, Truck, Leaf, ShieldCheck, Clock, ChefHat, Heart, Flame, Gift, Award, Coffee, Smile } from 'lucide-react'
import { type SiteItem, type IconKey, inr } from './types'
import { useCart } from './cart'
import { useSite, PageLink, type PageId } from './ctx'
import { Words, lockScroll } from './motion'

// Pieces every template shares: stars, dish pictures, section titles, dish cards, the options sheet and dialogs.

export function Stars({ value, size = 14 }: { value: number; size?: number }) {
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

/** A dish photo, or its emoji on a soft tile of its own colour when there is no photo. */
export function Dish({ m, className, big, contain }: { m: SiteItem; className?: string; big?: boolean | number; contain?: boolean }) {
  const [broken, setBroken] = useState(false)
  if (m.image && !broken) return <img data-inner src={m.image} alt={m.name} loading="lazy" onError={() => setBroken(true)} className={`h-full w-full ${contain ? 'object-contain' : 'object-cover'} ${className ?? ''}`} />
  const size = typeof big === 'number' ? big : big ? 72 : 44
  return (
    <div data-inner className={`grid h-full w-full place-items-center ${className ?? ''}`} style={{ background: contain ? undefined : `radial-gradient(circle at 30% 25%, hsl(${m.hue} 85% 92% / 0.9), hsl(${m.hue} 60% 78% / 0.9))` }}>
      <span style={{ fontSize: size, lineHeight: 1, filter: 'drop-shadow(0 8px 14px rgb(0 0 0 / 0.2))' }}>{m.emoji}</span>
    </div>
  )
}

const ICON: Record<IconKey, typeof Truck> = { truck: Truck, leaf: Leaf, shield: ShieldCheck, clock: Clock, star: Star, chef: ChefHat, heart: Heart, flame: Flame, gift: Gift, award: Award, coffee: Coffee, smile: Smile }
export function Icon({ k, size = 20, className, style }: { k: IconKey; size?: number; className?: string; style?: React.CSSProperties }) {
  const I = ICON[k] ?? Star
  return <I size={size} className={className} style={style} />
}

/** A section title in the style of the chosen template, with a "see all" link when there is a page for more. */
export function SectionHead({ kicker, title, sub, more, align = 'left', light }: { kicker?: string; title: string; sub?: string; more?: { to: PageId; label: string }; align?: 'left' | 'center'; light?: boolean }) {
  const { tpl } = useSite()
  const moreLink = more && (
    <PageLink to={more.to} data-a="up" className={tpl === 'cafe' ? 'bz-btn bz-arrow h-10 px-4 text-sm' : 'bz-arrow inline-flex items-center gap-1.5 text-sm font-bold'} style={tpl === 'cafe' ? { background: light ? 'var(--bz-bg)' : 'var(--bz-fg)', color: light ? 'var(--bz-fg)' : 'var(--bz-bg)' } : { color: light ? 'inherit' : 'var(--bz-p)' }}>
      {more.label} <ArrowRight size={15} />
    </PageLink>
  )
  if (tpl === 'bold')
    return (
      <div className={`mb-10 flex flex-wrap items-end gap-4 ${align === 'center' ? 'justify-center text-center' : 'justify-between'}`}>
        <div className={align === 'center' ? 'mx-auto max-w-3xl' : 'max-w-3xl'}>
          {kicker && <div data-a="up" className="mb-4 inline-flex rounded-full px-3 py-1 text-xs font-extrabold tracking-[0.16em] uppercase" style={{ background: 'var(--bz-p)', color: 'var(--bz-p-fg)' }}>{kicker}</div>}
          <Words as="h2" text={title} className="bz-h block text-[clamp(2.3rem,7.5cqw,5rem)] leading-[0.95] font-extrabold uppercase" />
          {sub && <p data-a="up" className="bz-muted mt-4 max-w-xl text-[1.02rem]">{sub}</p>}
        </div>
        {moreLink}
      </div>
    )
  if (tpl === 'market')
    return (
      <div className="mb-7 flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-2xl">
          <div className="flex items-center gap-3">
            <span data-a="scale" className="h-7 w-1.5 rounded-full" style={{ background: 'var(--bz-p)' }} />
            <Words as="h2" text={title} className="bz-h block text-[clamp(1.6rem,4.2cqw,2.4rem)] font-bold" />
          </div>
          {sub && <p data-a="up" className="bz-muted mt-2 text-[0.98rem]">{sub}</p>}
        </div>
        {moreLink}
      </div>
    )
  if (tpl === 'cafe')
    return (
      <div className={`mb-8 flex flex-wrap items-end gap-4 ${align === 'center' ? 'justify-center text-center' : 'justify-between'}`}>
        <div className={`flex flex-wrap items-baseline gap-x-5 gap-y-1 ${align === 'center' ? 'justify-center' : ''}`}>
          <Words as="h2" text={title} className="bz-h block text-[clamp(1.8rem,4.6cqw,2.7rem)] font-semibold" />
          {sub && <p data-a="up" className={`text-sm ${light ? 'opacity-70' : 'bz-muted'}`}>{sub}</p>}
        </div>
        {moreLink}
      </div>
    )
  return (
    <div className={`mb-8 flex flex-wrap items-end gap-4 ${align === 'center' ? 'justify-center text-center' : 'justify-between'}`}>
      <div className={align === 'center' ? 'mx-auto max-w-2xl' : 'max-w-2xl'}>
        {kicker && <div data-a="up" className="mb-2 text-xs font-bold tracking-[0.18em] uppercase" style={{ color: light ? 'inherit' : 'var(--bz-p)' }}>{kicker}</div>}
        <Words as="h2" text={title} className="bz-h block text-[clamp(1.9rem,5.2cqw,3.1rem)] font-semibold" />
        {sub && <p data-a="up" className={`mt-3 text-[1.02rem] ${light ? 'opacity-80' : 'bz-muted'}`}>{sub}</p>}
      </div>
      {moreLink}
    </div>
  )
}

export function Wrap({ children, className, id }: { children: ReactNode; className?: string; id?: string }) {
  return <div id={id} className={`mx-auto max-w-6xl px-4 @3xl:px-6 ${className ?? ''}`}>{children}</div>
}

export function AddControl({ m, qty, onAdd, onDec, className, round }: { m: SiteItem; qty: number; onAdd: () => void; onDec: () => void; className?: string; round?: boolean }) {
  const custom = m.variants.length > 0 || m.addOns.length > 0
  if (qty > 0 && !custom)
    return (
      <div className={`inline-flex h-10 items-center overflow-hidden shadow-lg ${className ?? ''}`} style={{ background: 'var(--bz-p)', color: 'var(--bz-p-fg)', borderRadius: 'var(--bz-btn-r)' }}>
        <button onClick={onDec} className="grid size-10 place-items-center" aria-label={`Remove one ${m.name}`}><Minus size={16} /></button>
        <motion.span key={qty} initial={{ y: -8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="w-6 text-center text-sm font-bold">{qty}</motion.span>
        <button onClick={onAdd} className="grid size-10 place-items-center" aria-label={`Add one more ${m.name}`}><Plus size={16} /></button>
      </div>
    )
  if (round)
    return (
      <button onClick={onAdd} aria-label={`Add ${m.name}`} className={`relative grid size-11 place-items-center rounded-full shadow-lg transition active:scale-90 ${className ?? ''}`} style={{ background: 'var(--bz-p)', color: 'var(--bz-p-fg)' }}>
        <ShoppingBag size={18} />
        {qty > 0 && <span className="absolute -top-1 -right-1 grid size-5 place-items-center rounded-full text-[10px] font-bold" style={{ background: 'var(--bz-a)', color: 'var(--bz-a-fg)' }}>{qty}</span>}
      </button>
    )
  return (
    <button onClick={onAdd} className={`bz-btn h-10 px-4 text-sm shadow-lg ${className ?? ''}`} style={{ background: 'var(--bz-bg)', color: 'var(--bz-p)', boxShadow: '0 6px 18px -8px rgb(0 0 0 / 0.35), inset 0 0 0 1.5px var(--bz-p)' }}>
      {qty > 0 ? <>{qty} added · <Plus size={15} /></> : <>Add <Plus size={15} /></>}
    </button>
  )
}

const fromPrice = (m: SiteItem) => (m.variants.length ? Math.min(...m.variants.map((v) => v.price)) : m.price)

/** A dish card. Each template draws it its own way; `list` is the compact menu row. */
export function ItemCard({ m, list }: { m: SiteItem; list?: boolean }) {
  const s = useSite()
  const qty = s.qtyOf(m.id)
  const add = () => s.add(m)
  const dec = () => s.dec(m)
  const cat = s.data.categories.find((c) => c.id === m.category)?.name ?? ''
  const price = <span className="font-bold">{m.variants.length ? <span className="bz-muted mr-1 text-xs font-semibold">from</span> : null}{inr(fromPrice(m))}</span>
  const veg = <span className="bz-veg" data-veg={m.veg} title={m.veg ? 'Vegetarian' : 'Non-vegetarian'} />

  if (list || (s.tpl === 'classic' && s.t.menuLayout === 'list'))
    return (
      <div className="flex gap-4 border-b py-5" style={{ borderColor: 'var(--bz-line)' }}>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">{veg}{m.tag && <span className="text-[11px] font-bold tracking-wide uppercase" style={{ color: 'var(--bz-a)' }}>{m.tag}</span>}</div>
          <div className="mt-1.5 text-[1.05rem] font-semibold">{m.name}</div>
          <div className="mt-1">{price}</div>
          {m.description && <p className="bz-muted mt-2 line-clamp-2 text-sm">{m.description}</p>}
        </div>
        <div className="relative w-28 shrink-0 @md:w-36">
          <div className="aspect-square overflow-hidden" style={{ borderRadius: 'var(--bz-r)' }}><Dish m={m} /></div>
          {s.canOrder && <div className="absolute inset-x-0 -bottom-3 flex justify-center"><AddControl m={m} qty={qty} onAdd={add} onDec={dec} /></div>}
        </div>
      </div>
    )

  if (s.tpl === 'bold')
    return (
      <div data-h="tilt" className="bz-lift group relative flex flex-col overflow-hidden" style={{ borderRadius: 'calc(var(--bz-r) * 1.4)', background: `color-mix(in srgb, hsl(${m.hue} 70% 55%) 16%, var(--bz-bg))` }}>
        {m.tag && <span className="absolute top-4 left-4 z-10 rounded-full px-3 py-1 text-[11px] font-extrabold tracking-wider uppercase" style={{ background: 'var(--bz-fg)', color: 'var(--bz-bg)' }}>{m.tag}</span>}
        <div className="bz-zoom relative mx-auto mt-6 aspect-square w-[72%] overflow-hidden rounded-full shadow-2xl"><Dish m={m} big /></div>
        <div className="flex flex-1 flex-col p-5 pt-4 text-center">
          <div className="bz-h text-xl leading-tight font-extrabold uppercase">{m.name}</div>
          {m.description && <p className="bz-muted mt-1.5 line-clamp-2 text-sm">{m.description}</p>}
          <div className="mt-auto flex items-center justify-between gap-3 pt-4">
            <span className="bz-h text-2xl font-extrabold">{inr(fromPrice(m))}</span>
            {s.canOrder && <AddControl m={m} qty={qty} onAdd={add} onDec={dec} round />}
          </div>
        </div>
      </div>
    )

  if (s.tpl === 'market')
    return (
      <div className="bz-lift group flex flex-col overflow-hidden p-3" style={{ background: 'var(--bz-card)', border: '1px solid var(--bz-line)', borderRadius: 'var(--bz-r)' }}>
        <div className="bz-zoom relative aspect-square overflow-hidden" style={{ background: 'var(--bz-soft)', borderRadius: 'calc(var(--bz-r) - 6px)' }}>
          <Dish m={m} big={64} contain={!m.image} />
          {m.tag && <span className="absolute top-2 left-2 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase" style={{ background: 'var(--bz-a)', color: 'var(--bz-a-fg)' }}>{m.tag}</span>}
          <span className="absolute top-2 right-2">{veg}</span>
        </div>
        <div className="flex flex-1 flex-col px-1 pt-3">
          <div className="text-[0.98rem] leading-snug font-semibold">{m.name}</div>
          <div className="bz-faint mt-0.5 text-xs">{m.variants[0]?.name || cat}</div>
          <div className="mt-auto flex items-center justify-between gap-2 pt-3">
            <span className="text-lg">{price}</span>
            {s.canOrder && <AddControl m={m} qty={qty} onAdd={add} onDec={dec} round={qty === 0 || m.variants.length > 0 || m.addOns.length > 0} />}
          </div>
        </div>
      </div>
    )

  if (s.tpl === 'cafe')
    return (
      <div className="bz-lift group relative flex flex-col overflow-hidden p-4" style={{ background: 'var(--bz-card)', borderRadius: 'var(--bz-r)', boxShadow: '0 1px 0 var(--bz-line)' }}>
        <div className="flex items-start justify-between gap-2">
          {veg}
          <span className="bz-h text-lg font-bold" style={{ color: 'var(--bz-a)' }}>{m.variants.length ? <span className="mr-1 text-[11px] font-semibold opacity-70">from</span> : null}{inr(fromPrice(m))}</span>
        </div>
        <div className="bz-zoom relative mx-auto my-3 aspect-[4/3.4] w-full overflow-hidden" style={{ borderRadius: 'var(--bz-r-sm)' }}><Dish m={m} big={60} /></div>
        <div className="bz-faint text-[11px] font-bold tracking-[0.14em] uppercase">{m.tag || cat}</div>
        <div className="mt-1 leading-snug font-semibold">{m.name}</div>
        {s.canOrder && (
          <div className="mt-auto flex justify-end pt-3">
            <AddControl m={m} qty={qty} onAdd={add} onDec={dec} />
          </div>
        )}
      </div>
    )

  return (
    <div className="bz-card bz-lift group flex flex-col overflow-hidden">
      <div className="bz-zoom relative aspect-[16/11] overflow-hidden">
        <Dish m={m} />
        {m.tag && <span className="absolute top-3 left-3 rounded-full px-2.5 py-1 text-[11px] font-bold tracking-wide uppercase shadow" style={{ background: 'var(--bz-a)', color: 'var(--bz-a-fg)' }}>{m.tag}</span>}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start gap-2"><span className="mt-1">{veg}</span><div className="min-w-0 flex-1 text-[1.04rem] leading-snug font-semibold">{m.name}</div></div>
        {m.description && <p className="bz-muted mt-1.5 line-clamp-2 text-sm">{m.description}</p>}
        <div className="mt-auto flex items-center justify-between gap-3 pt-4">
          <span className="text-[1.05rem]">{price}</span>
          {s.canOrder && <AddControl m={m} qty={qty} onAdd={add} onDec={dec} />}
        </div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ item options (size, add-ons, note)

export function ItemSheet({ item, onClose, preview }: { item: SiteItem | null; onClose: () => void; preview: boolean }) {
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
    lockScroll(true)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => ((document.body.style.overflow = prev), lockScroll(false), window.removeEventListener('keydown', esc))
  }, [open, preview, onClose])
  return (
    <AnimatePresence>
      {open && (
        <div className={`${preview ? 'absolute' : 'fixed'} inset-0 z-50 flex items-end justify-center @3xl:items-center @3xl:p-6`}>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className="absolute inset-0 bg-black/45 backdrop-blur-[2px]" />
          <motion.div
            role="dialog"
            data-lenis-prevent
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

/** Full-screen photo viewer for the gallery. */
export function Lightbox({ images, open, setOpen, preview }: { images: string[]; open: number | null; setOpen: (n: number | null) => void; preview: boolean }) {
  return (
    <AnimatePresence>
      {open !== null && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className={`${preview ? 'absolute' : 'fixed'} inset-0 z-[60] grid place-items-center bg-black/90 p-4`} onClick={() => setOpen(null)}>
          <motion.img key={open} initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} src={images[open]} alt="" className="max-h-[86%] max-w-full rounded-xl object-contain" onClick={(e) => e.stopPropagation()} />
          <button onClick={(e) => (e.stopPropagation(), setOpen((open + images.length - 1) % images.length))} className="absolute left-3 grid size-11 place-items-center rounded-full bg-white/15 text-white" aria-label="Previous"><ChevronLeft /></button>
          <button onClick={(e) => (e.stopPropagation(), setOpen((open + 1) % images.length))} className="absolute right-3 grid size-11 place-items-center rounded-full bg-white/15 text-white" aria-label="Next"><ChevronRight /></button>
          <button onClick={() => setOpen(null)} className="absolute top-4 right-4 grid size-11 place-items-center rounded-full bg-white/15 text-white" aria-label="Close"><X /></button>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
