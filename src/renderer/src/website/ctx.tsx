import { createContext, useContext, type MouseEvent, type ReactNode } from 'react'
import type { SiteConfig, SiteData, SiteItem, SiteCategory, Theme, TemplateId, Reviews } from './types'

// Everything a section of the website needs, worked out once from the restaurant's real data.

export type PageId = 'home' | 'menu' | 'story' | 'reviews' | 'contact'
export const PAGE_LABEL: Record<PageId, string> = { home: 'Home', menu: 'Menu', story: 'Our story', reviews: 'Reviews', contact: 'Contact' }
/** The Classic template calls its menu page the shop. */
export const pageLabel = (tpl: TemplateId, p: PageId) => ((tpl === 'classic' || tpl === 'bold') && p === 'menu' ? 'Shop' : PAGE_LABEL[p])

export type CatInfo = { cat: SiteCategory; items: SiteItem[]; image: string; sample: SiteItem }

export type SiteCtx = {
  data: SiteData
  c: SiteConfig
  t: Theme
  tpl: TemplateId
  preview: boolean
  name: string
  phone: string
  address: string
  hours: { open: boolean; label: string }
  reviews: Reviews | null
  canOrder: boolean
  gallery: string[]
  heroImg: string
  featured: SiteItem[]
  cats: CatInfo[]
  minPrice: number
  qtyOf: (id: string) => number
  add: (m: SiteItem) => void
  dec: (m: SiteItem) => void
  page: PageId
  pages: PageId[]
  go: (p: PageId, o?: { q?: string; cat?: string; anchor?: string }) => void
  href: (p: PageId) => string
  menuQuery: { q: string; cat: string }
  openCart: () => void
  cartCount: number
  scroller: HTMLElement | null
}

export const Ctx = createContext<SiteCtx | null>(null)
export const useSite = () => {
  const v = useContext(Ctx)
  if (!v) throw new Error('useSite outside a site')
  return v
}

/** A real link to a page of the site (crawlable), that switches pages without a reload. */
export function PageLink({ to, children, className, style, q, cat, anchor, ...rest }: { to: PageId; children: ReactNode; className?: string; style?: React.CSSProperties; q?: string; cat?: string; anchor?: string } & Record<string, unknown>) {
  const s = useSite()
  const click = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return
    e.preventDefault()
    s.go(to, { q, cat, anchor })
  }
  return (
    <a href={s.href(to)} onClick={click} className={className} style={style} {...rest}>
      {children}
    </a>
  )
}

export const telHref = (p: string) => `tel:${p.replace(/[^\d+]/g, '')}`
export const waHref = (p: string, text = '') => `https://wa.me/${(p.replace(/\D/g, '').length === 10 ? '91' : '') + p.replace(/\D/g, '')}${text ? `?text=${encodeURIComponent(text)}` : ''}`
