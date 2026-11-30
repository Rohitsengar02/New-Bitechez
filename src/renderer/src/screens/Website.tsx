import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Globe, Palette, Type, LayoutTemplate, Image as ImageIcon, Plus, Trash2, ArrowUp, ArrowDown, Check, Copy, Loader2, RefreshCw, ExternalLink, Smartphone, Monitor, Eye,
  ShieldCheck, AlertCircle, Clock, Bike, Store, Search, Star, Wand2, Link2, Sparkles, CircleDot, ShoppingBag, Megaphone, Save, X, Info,
  Home as HomeIcon, ChevronDown, Zap, BarChart3, Heart, Truck, Leaf, ChefHat, Flame, Gift, Award, Coffee, Smile, Images, FileText
} from 'lucide-react'
import { useAccount, errMsg } from '@/store/account'
import { usePos } from '@/store/pos'
import { api, apiBase } from '@/lib/api'
import { Page, Button, Segmented, Field, Toggle, Badge, Modal, inputCls, spring } from '@/components/ui'
import { MediaPicker } from '@/components/MediaLibrary'
import { WebOrderingSwitch } from '@/components/WebOrderingSwitch'
import { cn } from '@/lib/format'
import SiteView from '@/website/SiteView'
import {
  type SiteConfig, type SiteData, type Harmony, type HomeBlock, type IconKey, PRESETS, HEADING_FONTS, BODY_FONTS, HARMONIES, DAY_NAMES, harmonyAccent, harmonySurface,
  ensureFonts, contrast, onColor, inr, TEMPLATES, HOME_BLOCK_LABEL, ICONS, normalizeConfig
} from '@/website/types'
import { type PageId, PAGE_LABEL, pageLabel } from '@/website/ctx'

// More tools › Website. The owner designs the restaurant's own website (colours, fonts, logo, photos, sections),
// sets up online ordering, connects a domain and Google reviews, and sees it change live in the preview.

type DomainRow = { id: string; domain: string; status: 'pending' | 'live' | 'blocked'; error: string | null; lastCheckAt: string | null; httpsOk: boolean; liveAt: string | null; blockedReason: string | null; records: { type: string; name: string; value: string; note: string }[] }
type SiteResp = {
  site: { slug: string; url: string; published: boolean; blocked: boolean; blockedReason: string | null; outletId: string | null; placeId: string; config: SiteConfig; updatedAt: string }
  domains: DomainRow[]
  outlets: { id: string; name: string }[]
  preview: SiteData
  google: { enabled: boolean }
  customDomains: { allowed: boolean; max: number; cname: string; ip: string; main: string }
  stats: { n: number; amount: number }
}
type Tab = 'design' | 'home' | 'content' | 'ordering' | 'domain' | 'google' | 'orders'

const abs = (u: string) => (u && u.startsWith('/api/') ? apiBase() + u : u)
/** Pictures saved as /api/... links work on the live site (same server); the desktop preview needs the full address. */
const forPreview = (d: SiteData, cfg: SiteConfig): SiteData => ({
  ...d,
  published: true,
  config: { ...cfg, logo: abs(cfg.logo), cover: abs(cfg.cover), gallery: cfg.gallery.map(abs) },
  menu: d.menu.map((m) => ({ ...m, image: abs(m.image) }))
})

export default function Website() {
  const a = useAccount((s) => s.account)
  const toast = usePos((s) => s.toast)
  const [data, setData] = useState<SiteResp | null>(null)
  const [draft, setDraft] = useState<SiteConfig | null>(null)
  const [outletId, setOutletId] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('design')
  // Other screens open a tab directly, like the Online orders screen's "Ordering hours" link.
  const navTab = usePos((s) => (s.screen === 'website' ? s.tab : undefined))
  useEffect(() => {
    if (navTab && ['design', 'home', 'content', 'ordering', 'domain', 'google', 'orders'].includes(navTab)) setTab(navTab as Tab)
  }, [navTab])
  const [err, setErr] = useState('')
  const [saving, setSaving] = useState(false)
  const [device, setDevice] = useState<'phone' | 'desktop'>('desktop')
  const [mobilePreview, setMobilePreview] = useState(false)
  const [previewPage, setPreviewPage] = useState<PageId>('home')

  const load = async () => {
    if (!a) return
    try {
      const r = await api<SiteResp>('GET', '/api/me/site', { token: a.token })
      setData(r)
      setDraft(normalizeConfig(r.site.config))
      setOutletId(r.site.outletId)
      setErr('')
    } catch (e) {
      setErr(errMsg(e))
    }
  }
  useEffect(() => {
    void load()
  }, [a?.token]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (draft) ensureFonts(draft.theme)
  }, [draft?.theme.headingFont, draft?.theme.bodyFont]) // eslint-disable-line react-hooks/exhaustive-deps

  const saved = useMemo(() => (data ? JSON.stringify(normalizeConfig(data.site.config)) : ''), [data])
  const dirty = !!data && !!draft && (JSON.stringify(draft) !== saved || outletId !== data.site.outletId)
  const save = async (published?: boolean) => {
    if (!a || !draft) return
    setSaving(true)
    try {
      await api('PUT', '/api/me/site', { token: a.token, body: { config: draft, published, outletId } })
      await load()
      toast({ title: published === true ? 'Your website is live' : published === false ? 'Website hidden' : 'Website saved', body: published === true ? data?.site.url : 'Changes are on the live site now', tone: 'success' })
    } catch (e) {
      toast({ title: 'Could not save', body: errMsg(e), tone: 'warn' })
    } finally {
      setSaving(false)
    }
  }

  if (!a)
    return (
      <Page title="Website">
        <div className="card p-6 text-sm text-ink-500">Sign in with your restaurant account to build your website. You are viewing the live demo.</div>
      </Page>
    )
  if (!data || !draft)
    return (
      <Page title="Website">
        {err ? <div className="card flex items-center gap-3 p-6 text-sm text-rose-700"><AlertCircle size={18} /> {err} <Button size="sm" onClick={load}>Try again</Button></div> : <div className="grid h-64 place-items-center"><Loader2 className="animate-spin text-brand-500" /></div>}
      </Page>
    )

  const set = (fn: (c: SiteConfig) => SiteConfig) => setDraft((c) => (c ? fn(structuredClone(c)) : c))
  const live = data.domains.find((d) => d.status === 'live')
  const liveUrl = live ? `https://${live.domain}` : data.site.url
  const preview = forPreview(data.preview, draft)
  const canEdit = a.owner.role === 'owner' || a.owner.role === 'manager'

  return (
    <Page
      title="Website"
      className="xl:overflow-hidden"
      toolbar={
        <Segmented<Tab>
          id="website-tab"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'design', label: <><Palette size={14} /> Design</> },
            { value: 'home', label: <><HomeIcon size={14} /> Home page</> },
            { value: 'content', label: <><LayoutTemplate size={14} /> Content</> },
            { value: 'ordering', label: <><ShoppingBag size={14} /> Ordering</> },
            { value: 'domain', label: <><Globe size={14} /> Domain</> },
            { value: 'google', label: <><Star size={14} /> Reviews & SEO</> },
            { value: 'orders', label: <><Bike size={14} /> Orders</>, count: data.stats.n || undefined }
          ]}
        />
      }
      actions={
        <>
          <Button className="xl:hidden" onClick={() => setMobilePreview(true)}><Eye size={15} /> Preview</Button>
          <a href={liveUrl} target="_blank" rel="noreferrer" className="hidden sm:block"><Button><ExternalLink size={15} /> Open site</Button></a>
          {dirty && <Button tone="soft" disabled={saving || !canEdit} onClick={() => save()}>{saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Save</Button>}
          <Button tone={data.site.published ? 'secondary' : 'primary'} disabled={saving || !canEdit || data.site.blocked} onClick={() => save(!data.site.published)}>
            {data.site.published ? <><CircleDot size={15} className="text-brand-500" /> Live · Hide</> : <><Sparkles size={15} /> Publish website</>}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 xl:h-[calc(100%-3.25rem)] xl:grid-cols-[minmax(380px,460px)_minmax(0,1fr)]">
        <div className="scroll-thin min-h-0 space-y-3 xl:overflow-y-auto xl:pr-1">
          <StatusCard data={data} liveUrl={liveUrl} />
          <AnimatePresence mode="wait">
            <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }} className="space-y-3">
              {tab === 'design' && <DesignTab c={draft} set={set} />}
              {tab === 'home' && <HomeTab c={draft} set={set} menu={data.preview.menu} onSee={setPreviewPage} />}
              {tab === 'content' && <ContentTab c={draft} set={set} menu={data.preview.menu} onSee={setPreviewPage} />}
              {tab === 'ordering' && <OrderingTab c={draft} set={set} data={data} outletId={outletId} setOutletId={setOutletId} />}
              {tab === 'domain' && <DomainTab data={data} reload={load} />}
              {tab === 'google' && <GoogleTab c={draft} set={set} data={data} reload={load} />}
              {tab === 'orders' && <OrdersTab />}
            </motion.div>
          </AnimatePresence>
          {dirty && (
            <div className="sticky bottom-0 z-10 -mx-1 flex items-center gap-2 rounded-2xl bg-brand-900 p-3 text-sm text-white shadow-lift xl:hidden">
              <span className="flex-1">You have unsaved changes</span>
              <Button tone="primary" size="sm" disabled={saving} onClick={() => save()}>{saving ? <Loader2 size={14} className="animate-spin" /> : 'Save'}</Button>
            </div>
          )}
        </div>
        <div className="hidden min-h-0 flex-col xl:flex">
          <PreviewFrame data={preview} device={device} setDevice={setDevice} url={liveUrl} page={previewPage} setPage={setPreviewPage} />
        </div>
      </div>

      <AnimatePresence>
        {mobilePreview && (
          <motion.div initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 40 }} transition={spring} className="fixed inset-0 z-[80] flex flex-col bg-white">
            <div className="flex items-center gap-2 border-b border-ink-100 px-3 py-2">
              <Eye size={16} className="text-brand-600" /><span className="flex-1 text-sm font-bold">Preview</span>
              <Button size="sm" onClick={() => setMobilePreview(false)}><X size={14} /> Close</Button>
            </div>
            <PagePills page={previewPage} setPage={setPreviewPage} classic={draft.template === 'classic'} className="border-b border-ink-100 px-3 py-2" />
            <div className="relative min-h-0 flex-1 overflow-y-auto [transform:translateZ(0)]"><SiteView data={preview} preview page={previewPage} onPage={setPreviewPage} /></div>
          </motion.div>
        )}
      </AnimatePresence>
    </Page>
  )
}

// ------------------------------------------------------------------ status and preview

function StatusCard({ data, liveUrl }: { data: SiteResp; liveUrl: string }) {
  const [copied, setCopied] = useState(false)
  const s = data.site
  return (
    <div className="card overflow-hidden">
      <div className="flex items-center gap-3 bg-gradient-to-br from-brand-50 to-saffron-50 p-4">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-white text-brand-600 shadow-sm"><Globe size={20} /></span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-sm font-bold">
            Your website
            {s.blocked ? <Badge tone="red">Switched off by BiteChez</Badge> : s.published ? <Badge tone="green" dot>Live</Badge> : <Badge tone="amber">Draft</Badge>}
          </div>
          <a href={liveUrl} target="_blank" rel="noreferrer" className="block truncate text-sm font-semibold text-brand-700 hover:underline">{liveUrl.replace(/^https?:\/\//, '')}</a>
        </div>
        <button onClick={() => (navigator.clipboard?.writeText(liveUrl).catch(() => {}), setCopied(true), setTimeout(() => setCopied(false), 1500))} className="grid size-9 place-items-center rounded-xl bg-white text-ink-500 shadow-sm hover:text-brand-700" aria-label="Copy link">{copied ? <Check size={16} /> : <Copy size={16} />}</button>
      </div>
      {s.blocked && <div className="flex items-start gap-2 bg-rose-50 px-4 py-3 text-sm text-rose-700"><AlertCircle size={16} className="mt-0.5 shrink-0" /> {s.blockedReason || 'Contact BiteChez support to switch it back on.'}</div>}
      {!s.published && !s.blocked && <div className="flex items-start gap-2 px-4 py-3 text-xs text-ink-500"><Info size={14} className="mt-0.5 shrink-0" /> Only you can see the preview. Press Publish website when it looks right.</div>}
      {s.published && !data.preview.ordering.available && (
        <div className="flex items-start gap-2 px-4 py-3 text-xs text-saffron-700"><AlertCircle size={14} className="mt-0.5 shrink-0" />
          {data.preview.ordering.reason === 'no_gateway' ? 'Online ordering is off until you connect Cashfree or Razorpay in More tools › Online payments. Guests can still see the menu.' : data.preview.ordering.reason === 'off' ? 'Online ordering is switched off. Guests can see the menu only.' : 'Ordering is paused (plan or outlet not active).'}
        </div>
      )}
    </div>
  )
}

function PagePills({ page, setPage, className, classic }: { page: PageId; setPage: (p: PageId) => void; className?: string; classic?: boolean }) {
  return (
    <div className={cn('flex gap-1', className)}>
      {(['home', 'menu', ...(classic ? ['story'] : []), 'reviews', 'contact'] as PageId[]).map((p) => (
        <button key={p} onClick={() => setPage(p)} className={cn('rounded-lg px-2.5 py-1 text-xs font-bold whitespace-nowrap transition', page === p ? 'bg-brand-50 text-brand-700' : 'text-ink-500 hover:bg-ink-50')}>{classic ? pageLabel('classic', p) : PAGE_LABEL[p]}</button>
      ))}
    </div>
  )
}

function PreviewFrame({ data, device, setDevice, url, page, setPage }: { data: SiteData; device: 'phone' | 'desktop'; setDevice: (d: 'phone' | 'desktop') => void; url: string; page: PageId; setPage: (p: PageId) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 800, h: 600 })
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const W = device === 'phone' ? 390 : 1280
  const H = device === 'phone' ? 820 : 800
  const scale = Math.min(1, (size.w - 24) / W, device === 'phone' ? (size.h - 24) / H : 10)
  const frameH = device === 'phone' ? H : Math.max(400, (size.h - 24) / scale)
  return (
    <div className="card flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex items-center gap-2 border-b border-ink-100 px-3 py-2">
        <div className="flex gap-1.5"><span className="size-2.5 rounded-full bg-rose-300" /><span className="size-2.5 rounded-full bg-amber-300" /><span className="size-2.5 rounded-full bg-emerald-300" /></div>
        <div className="mx-2 flex min-w-0 flex-1 items-center gap-1.5 rounded-lg bg-ink-50 px-3 py-1 text-xs text-ink-500"><ShieldCheck size={12} className="text-brand-600" /><span className="truncate">{url.replace(/^https?:\/\//, '')}{page === 'home' ? '' : `/${page}`}</span></div>
        <PagePills page={page} setPage={setPage} classic={data.config.template === 'classic'} className="hidden 2xl:flex" />
        <Segmented id="website-device" size="sm" value={device} onChange={setDevice} options={[{ value: 'desktop', label: <Monitor size={14} /> }, { value: 'phone', label: <Smartphone size={14} /> }]} />
      </div>
      <div ref={box} className="relative min-h-0 flex-1 overflow-hidden bg-[repeating-linear-gradient(45deg,#f6f8f7,#f6f8f7_10px,#f1f4f3_10px,#f1f4f3_20px)]">
        <div className="absolute top-3 left-1/2 origin-top" style={{ width: W, height: frameH, transform: `translateX(-50%) scale(${scale})` }}>
          <motion.div
            key={device}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className="h-full w-full overflow-hidden bg-white shadow-lift"
            style={{ borderRadius: device === 'phone' ? 36 : 10, outline: device === 'phone' ? '10px solid #141a18' : undefined }}
          >
            <div className="scroll-thin relative h-full overflow-y-auto [transform:translateZ(0)]">
              <SiteView data={data} preview page={page} onPage={setPage} />
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ small building blocks

function Card({ icon, title, sub, children, right }: { icon: ReactNode; title: string; sub?: string; children: ReactNode; right?: ReactNode }) {
  return (
    <div className="card p-4">
      <div className="mb-3 flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600">{icon}</span>
        <div className="min-w-0 flex-1"><div className="text-sm font-bold">{title}</div>{sub && <div className="text-xs text-ink-500">{sub}</div>}</div>
        {right}
      </div>
      {children}
    </div>
  )
}
function Pills<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map(([v, l]) => (
        <button key={v} type="button" onClick={() => onChange(v)} className={cn('h-9 rounded-xl px-3 text-xs font-bold ring-1 transition', value === v ? 'bg-brand-50 text-brand-700 ring-2 ring-brand-400' : 'text-ink-600 ring-ink-200 hover:ring-ink-300')}>{l}</button>
      ))}
    </div>
  )
}
function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [txt, setTxt] = useState(value)
  useEffect(() => setTxt(value), [value])
  return (
    <label className="flex items-center gap-2 rounded-xl p-1.5 ring-1 ring-ink-200">
      <span className="relative size-8 shrink-0 overflow-hidden rounded-lg ring-1 ring-black/10" style={{ background: value }}>
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 size-full cursor-pointer opacity-0" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-semibold text-ink-500">{label}</span>
        <input value={txt} onChange={(e) => (setTxt(e.target.value), /^#[0-9a-fA-F]{6}$/.test(e.target.value) && onChange(e.target.value.toLowerCase()))} className="w-full bg-transparent font-mono text-xs font-bold uppercase outline-none" maxLength={7} data-osk-lower />
      </span>
    </label>
  )
}
function ImagePick({ label, value, onChange, round }: { label: string; value: string; onChange: (v: string) => void; round?: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <div className="mb-1 text-xs font-semibold text-ink-500">{label}</div>
      <div className="flex items-center gap-3">
        <button onClick={() => setOpen(true)} className={cn('grid size-16 shrink-0 place-items-center overflow-hidden bg-ink-50 text-ink-400 ring-1 ring-ink-200 transition hover:ring-brand-400', round ? 'rounded-2xl' : 'rounded-xl')}>
          {value ? <img src={abs(value)} alt="" className="size-full object-cover" /> : <ImageIcon size={20} />}
        </button>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setOpen(true)}>{value ? 'Change' : 'Choose'}</Button>
          {value && <Button size="sm" tone="ghost" onClick={() => onChange('')}><Trash2 size={13} /> Remove</Button>}
        </div>
      </div>
      <MediaPicker open={open} onClose={() => setOpen(false)} accept={['image']} folder="Website" title={label} onPick={(f) => onChange(f.url)} />
    </div>
  )
}

// ------------------------------------------------------------------ Design tab

function DesignTab({ c, set }: { c: SiteConfig; set: (fn: (c: SiteConfig) => SiteConfig) => void }) {
  const t = c.theme
  const ratio = contrast(t.text, t.background)
  const btnRatio = contrast(t.primary, onColor(t.primary))
  const apply = (id: string) => {
    const p = PRESETS.find((x) => x.id === id)!
    set((x) => ((x.theme = { ...x.theme, preset: p.id, primary: p.primary, accent: p.accent, background: p.background, text: p.text, mode: p.mode, headingFont: p.headingFont, bodyFont: p.bodyFont }), x))
  }
  const theme = (patch: Partial<SiteConfig['theme']>) => set((x) => ((x.theme = { ...x.theme, ...patch, preset: patch.preset ?? (Object.keys(patch).some((k) => ['primary', 'accent', 'background', 'text', 'mode'].includes(k)) ? 'custom' : x.theme.preset) }), x))
  const pickTemplate = (id: SiteConfig['template']) => {
    const tp = TEMPLATES.find((x) => x.id === id)!
    set((x) => {
      x.template = id
      const p = PRESETS.find((y) => y.id === tp.preset)
      if (p && x.template !== c.template) x.theme = { ...x.theme, preset: p.id, primary: p.primary, accent: p.accent, background: p.background, text: p.text, mode: p.mode, headingFont: id === 'bold' ? 'Bricolage Grotesque' : p.headingFont, bodyFont: p.bodyFont, radius: id === 'market' ? 'soft' : 'round' }
      return x
    })
  }
  return (
    <>
      <Card icon={<LayoutTemplate size={17} />} title="Template" sub="The look of your whole website. Colours and fonts can be changed after.">
        <div className="grid grid-cols-2 gap-2">
          {TEMPLATES.map((tp) => (
            <motion.button key={tp.id} whileTap={{ scale: 0.97 }} onClick={() => pickTemplate(tp.id)} className={cn('overflow-hidden rounded-xl text-left ring-1 transition', c.template === tp.id ? 'ring-2 ring-brand-500' : 'ring-ink-200 hover:ring-ink-300')}>
              <TemplateThumb id={tp.id} c={c} />
              <div className="px-2.5 py-2"><div className="flex items-center gap-1.5 text-[12px] font-bold">{tp.name}{c.template === tp.id && <Check size={12} className="text-brand-600" />}</div><div className="line-clamp-2 text-[10px] leading-snug text-ink-400">{tp.note}</div></div>
            </motion.button>
          ))}
        </div>
      </Card>

      <Card icon={<Palette size={17} />} title="Colour theme" sub="Pick a ready palette, then fine-tune it below">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {PRESETS.map((p) => (
            <motion.button key={p.id} whileTap={{ scale: 0.97 }} onClick={() => apply(p.id)} className={cn('overflow-hidden rounded-xl text-left ring-1 transition', t.preset === p.id ? 'ring-2 ring-brand-500' : 'ring-ink-200 hover:ring-ink-300')}>
              <div className="flex h-12" style={{ background: p.background }}>
                <span className="m-2 flex-1 rounded-md" style={{ background: p.primary }} />
                <span className="my-2 mr-2 w-5 rounded-md" style={{ background: p.accent }} />
              </div>
              <div className="px-2 py-1.5"><div className="truncate text-[12px] font-bold">{p.name}</div><div className="truncate text-[10px] text-ink-400">{p.note}</div></div>
            </motion.button>
          ))}
        </div>
      </Card>

      <Card icon={<Wand2 size={17} />} title="Your colours" sub="Colour theory helpers pick matching colours for you">
        <div className="grid grid-cols-2 gap-2">
          <ColorField label="Main colour" value={t.primary} onChange={(v) => theme({ primary: v })} />
          <ColorField label="Accent" value={t.accent} onChange={(v) => theme({ accent: v })} />
          <ColorField label="Background" value={t.background} onChange={(v) => theme({ background: v })} />
          <ColorField label="Text" value={t.text} onChange={(v) => theme({ text: v })} />
        </div>
        <div className="mt-3 text-xs font-semibold text-ink-500">Accent from your main colour</div>
        <div className="mt-1.5 grid grid-cols-2 gap-2">
          {HARMONIES.map((h) => {
            const col = harmonyAccent(t.primary, h.id as Harmony)
            return (
              <button key={h.id} onClick={() => theme({ accent: col })} title={h.note} className="flex items-center gap-2 rounded-xl p-2 text-left ring-1 ring-ink-200 transition hover:ring-brand-400">
                <span className="flex shrink-0 overflow-hidden rounded-md"><span className="size-6" style={{ background: t.primary }} /><span className="size-6" style={{ background: col }} /></span>
                <span className="min-w-0"><span className="block truncate text-[12px] font-bold">{h.name}</span><span className="block truncate text-[10px] text-ink-400">{h.note}</span></span>
              </button>
            )
          })}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Pills value={t.mode} options={[['light', 'Light page'], ['dark', 'Dark page']]} onChange={(mode) => theme({ mode, ...harmonySurface(t.primary, mode) })} />
          <Button size="sm" tone="ghost" onClick={() => theme(harmonySurface(t.primary, t.mode))}><Wand2 size={13} /> Match background to main colour</Button>
        </div>
        {(ratio < 4.5 || btnRatio < 3) && (
          <div className="mt-3 flex items-start gap-2 rounded-xl bg-saffron-50 p-2.5 text-xs text-saffron-800">
            <AlertCircle size={14} className="mt-0.5 shrink-0" />
            {ratio < 4.5 ? `Text on the background is hard to read (contrast ${ratio.toFixed(1)}, aim for 4.5 or more). Make the text darker or the background lighter.` : 'Button text may be hard to read on your main colour. Try a darker or lighter shade.'}
          </div>
        )}
      </Card>

      <Card icon={<Type size={17} />} title="Fonts" sub="Headings and body text, from Google Fonts">
        <div className="grid gap-3">
          <Field label="Headings">
            <select value={t.headingFont} onChange={(e) => theme({ headingFont: e.target.value as SiteConfig['theme']['headingFont'] })} className={inputCls}>
              {HEADING_FONTS.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
          </Field>
          <Field label="Body text">
            <select value={t.bodyFont} onChange={(e) => theme({ bodyFont: e.target.value as SiteConfig['theme']['bodyFont'] })} className={inputCls}>
              {BODY_FONTS.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
          </Field>
          <div className="rounded-xl p-4" style={{ background: t.background, color: t.text }}>
            <div style={{ fontFamily: `'${t.headingFont}', serif`, fontSize: 26, lineHeight: 1.1, fontWeight: 600 }}>{c.name || 'Your restaurant'}</div>
            <div className="mt-1.5" style={{ fontFamily: `'${t.bodyFont}', sans-serif`, fontSize: 14, opacity: 0.75 }}>{c.tagline || 'Slow-cooked curries, fresh tandoor breads and a warm welcome.'}</div>
          </div>
        </div>
      </Card>

      <Card icon={<LayoutTemplate size={17} />} title="Layout & style">
        <div className="grid gap-3">
          {c.template === 'classic' && <Field label="Top of the page" group><Pills value={t.hero} options={[['image', 'Big photo'], ['split', 'Text + photo'], ['minimal', 'Simple']]} onChange={(hero) => theme({ hero })} /></Field>}
          {c.template === 'classic' && <Field label="Menu" group><Pills value={t.menuLayout} options={[['grid', 'Photo cards'], ['list', 'Compact list']]} onChange={(menuLayout) => theme({ menuLayout })} /></Field>}
          <Field label="Corners" group><Pills value={t.radius} options={[['sharp', 'Sharp'], ['soft', 'Soft'], ['round', 'Round']]} onChange={(radius) => theme({ radius })} /></Field>
          <Field label="Buttons" group><Pills value={t.buttons} options={[['pill', 'Pill'], ['solid', 'Solid'], ['outline', 'Outline']]} onChange={(buttons) => theme({ buttons })} /></Field>
        </div>
      </Card>

      <Card icon={<Zap size={17} />} title="Animation" sub="Scroll animations, smooth scrolling and hover effects on computers">
        <div className="grid gap-3">
          <Field label="Amount" group><Pills value={c.motion.level} options={[['rich', 'Rich'], ['subtle', 'Subtle'], ['off', 'Off']]} onChange={(level) => set((x) => ((x.motion.level = level), x))} /></Field>
          <label className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 ring-1 ring-ink-200">
            <span><span className="block text-sm font-semibold">Smooth scrolling</span><span className="block text-xs text-ink-500">Silky scrolling with the mouse wheel on computers</span></span>
            <Toggle on={c.motion.smooth} onChange={(v) => set((x) => ((x.motion.smooth = v), x))} />
          </label>
          <p className="text-xs text-ink-500">Phones and slow devices automatically get lighter animation, and guests who turned off motion in their settings see none.</p>
        </div>
      </Card>
    </>
  )
}

/** A tiny drawing of each template, in the owner's own colours. */
function TemplateThumb({ id, c }: { id: SiteConfig['template']; c: SiteConfig }) {
  const t = c.theme
  const bar = (w: string, col: string, h = 4) => <span className="block rounded-full" style={{ width: w, height: h, background: col }} />
  if (id === 'bold')
    return (
      <div className="relative h-24 overflow-hidden" style={{ background: t.primary }}>
        <div className="absolute inset-x-0 top-3 text-center text-[30px] leading-none font-black tracking-tight text-white/90">FOOD</div>
        <span className="absolute top-8 left-1/2 size-11 -translate-x-1/2 rounded-full bg-white/80 shadow-lg" />
        <div className="absolute inset-x-2 bottom-1.5 flex h-5 items-center justify-center gap-1 rounded-md" style={{ background: t.background }}>{bar('14px', t.primary, 6)}{bar('18px', t.text, 6)}{bar('14px', t.primary, 6)}</div>
      </div>
    )
  if (id === 'market')
    return (
      <div className="h-24 p-2" style={{ background: t.background }}>
        <div className="flex h-12 items-center gap-2 rounded-lg px-2" style={{ background: `color-mix(in srgb, ${t.primary} 12%, ${t.background})` }}>
          <div className="flex-1 space-y-1">{bar('70%', t.text, 5)}{bar('50%', t.text, 3)}<span className="mt-1 block h-2 w-16 rounded-full bg-white" /></div>
          <span className="size-9 rounded-[40%]" style={{ background: t.accent }} />
        </div>
        <div className="mt-1.5 grid grid-cols-4 gap-1">{[0, 1, 2, 3].map((i) => <span key={i} className="h-6 rounded-md bg-white ring-1 ring-black/5" />)}</div>
      </div>
    )
  if (id === 'cafe')
    return (
      <div className="h-24" style={{ background: t.background }}>
        <div className="flex h-14 items-center gap-2 px-2.5" style={{ background: `color-mix(in srgb, ${t.primary} 26%, #0d0907)` }}>
          <div className="flex-1 space-y-1">{bar('75%', '#fbf6ef', 5)}{bar('55%', '#fbf6ef', 5)}{bar('30%', t.accent, 4)}</div>
          <span className="relative size-10 rounded-lg bg-white/20"><span className="absolute -top-1 -right-1 size-4 rounded-full" style={{ background: t.accent }} /></span>
        </div>
        <div className="grid grid-cols-3 gap-1 p-1.5">{[0, 1, 2].map((i) => <span key={i} className="h-7 rounded-md" style={{ background: `color-mix(in srgb, ${t.primary} ${30 + i * 15}%, #222)` }} />)}</div>
      </div>
    )
  return (
    <div className="relative h-24 overflow-hidden" style={{ background: `linear-gradient(180deg, color-mix(in srgb, ${t.primary} 50%, #333), #111)` }}>
      <div className="absolute bottom-3 left-3 space-y-1">{bar('70px', '#fff', 7)}{bar('46px', 'rgb(255 255 255 / 0.7)', 4)}<span className="mt-1 block h-3 w-12 rounded-full" style={{ background: t.primary }} /></div>
    </div>
  )
}

/** A colour swatch with a clear button, for optional colours. */
function MiniColor({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-1">
      <label className="relative grid size-10 cursor-pointer place-items-center overflow-hidden rounded-xl ring-1 ring-ink-200" title="Card colour" style={{ background: value || 'repeating-conic-gradient(#eee 0 25%, #fff 0 50%) 0 0 / 10px 10px' }}>
        <input type="color" value={value || '#ffffff'} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Card colour" />
      </label>
      {value && <button onClick={() => onChange('')} className="text-[10px] font-semibold text-ink-400 hover:text-ink-700">Auto</button>}
    </div>
  )
}

// ------------------------------------------------------------------ Content tab

function ContentTab({ c, set, menu, onSee }: { c: SiteConfig; set: Setter; menu: SiteData['menu']; onSee: (p: PageId) => void }) {
  const [gal, setGal] = useState(false)
  return (
    <>
      {c.template === 'classic' && <ClassicSections c={c} set={set} menu={menu} onSee={onSee} />}
      <Card icon={<Store size={17} />} title="Name & brand">
        <div className="grid gap-3">
          <Field label="Restaurant name"><input value={c.name} onChange={(e) => set((x) => ((x.name = e.target.value.slice(0, 80)), x))} className={inputCls} /></Field>
          <Field label="Tagline" hint="One line under your name, like “Hyderabadi biryani since 1998”"><input value={c.tagline} onChange={(e) => set((x) => ((x.tagline = e.target.value.slice(0, 160)), x))} className={inputCls} placeholder="What makes you special, in one line" /></Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <ImagePick label="Logo" value={c.logo} onChange={(v) => set((x) => ((x.logo = v), x))} round />
            <ImagePick label="Cover photo" value={c.cover} onChange={(v) => set((x) => ((x.cover = v), x))} />
          </div>
        </div>
      </Card>

      <Card icon={<Megaphone size={17} />} title="Announcement bar" sub="A thin strip at the very top" right={<Toggle on={c.announcement.active} onChange={(v) => set((x) => ((x.announcement.active = v), x))} />}>
        <input value={c.announcement.text} onChange={(e) => set((x) => ((x.announcement.text = e.target.value.slice(0, 160)), x))} className={inputCls} placeholder="Free delivery on orders above ₹499 this weekend!" />
      </Card>

      <Card icon={<Info size={17} />} title="About us">
        <textarea rows={5} value={c.about} onChange={(e) => set((x) => ((x.about = e.target.value.slice(0, 2000)), x))} className={cn(inputCls, 'h-auto py-2')} placeholder="Tell guests your story: how you started, your signature dishes, your chef…" />
      </Card>

      <Card icon={<ImageIcon size={17} />} title="Photo gallery" sub={`${c.gallery.length} of 24 photos`} right={<Button size="sm" onClick={() => setGal(true)} disabled={c.gallery.length >= 24}><Plus size={13} /> Add</Button>}>
        {c.gallery.length ? (
          <div className="grid grid-cols-4 gap-2">
            {c.gallery.map((g, i) => (
              <div key={g + i} className="group relative aspect-square overflow-hidden rounded-xl ring-1 ring-ink-200">
                <img src={abs(g)} alt="" className="size-full object-cover" />
                <button onClick={() => set((x) => ((x.gallery = x.gallery.filter((_, j) => j !== i)), x))} className="absolute top-1 right-1 grid size-6 place-items-center rounded-full bg-black/60 text-white opacity-0 transition group-hover:opacity-100" aria-label="Remove"><X size={12} /></button>
              </div>
            ))}
          </div>
        ) : <p className="text-xs text-ink-500">Add photos of your food, place and team. The first one is also used when your cover photo is empty.</p>}
        <MediaPicker open={gal} onClose={() => setGal(false)} accept={['image']} folder="Website" title="Add a photo" onPick={(f) => set((x) => ((x.gallery = [...x.gallery, f.url].slice(0, 24)), x))} />
      </Card>

      <Card icon={<Sparkles size={17} />} title="Offers" sub="Up to 6 offer cards on the home page" right={<Button size="sm" onClick={() => set((x) => ((x.offers = [...x.offers, { title: 'Flat 20% off', text: 'On your first online order', code: '', image: '', color: '', cta: '' }].slice(0, 6)), x))} disabled={c.offers.length >= 6}><Plus size={13} /> Add</Button>}>
        <div className="space-y-2">
          {c.offers.map((o, i) => (
            <div key={i} className="grid gap-2 rounded-xl bg-ink-50 p-2.5">
              <div className="flex gap-2">
                <input value={o.title} onChange={(e) => set((x) => ((x.offers[i].title = e.target.value.slice(0, 60)), x))} className={inputCls} placeholder="Title" />
                <button onClick={() => set((x) => ((x.offers = x.offers.filter((_, j) => j !== i)), x))} className="grid size-10 shrink-0 place-items-center rounded-xl text-ink-400 hover:bg-white hover:text-rose-600" aria-label="Remove"><Trash2 size={15} /></button>
              </div>
              <div className="grid grid-cols-[1fr_120px] gap-2">
                <input value={o.text} onChange={(e) => set((x) => ((x.offers[i].text = e.target.value.slice(0, 160)), x))} className={inputCls} placeholder="Details" />
                <input value={o.code} onChange={(e) => set((x) => ((x.offers[i].code = e.target.value.toUpperCase().replace(/\s/g, '').slice(0, 24)), x))} className={inputCls} placeholder="CODE" />
              </div>
              <div className="grid grid-cols-[1fr_auto] items-end gap-2">
                <input value={o.cta} onChange={(e) => set((x) => ((x.offers[i].cta = e.target.value.slice(0, 30)), x))} className={inputCls} placeholder="Button text (Order now)" />
                <MiniColor value={o.color} onChange={(v) => set((x) => ((x.offers[i].color = v), x))} />
              </div>
              <ImagePick label="Photo on the card (optional)" value={o.image} onChange={(v) => set((x) => ((x.offers[i].image = v), x))} />
            </div>
          ))}
          {!c.offers.length && <p className="text-xs text-ink-500">No offers yet. Offer codes are shown to guests; apply the discount on the bill at the counter.</p>}
        </div>
      </Card>

      <Card icon={<Link2 size={17} />} title="Contact & social">
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="Phone"><input value={c.contact.phone} onChange={(e) => set((x) => ((x.contact.phone = e.target.value.slice(0, 20)), x))} className={inputCls} inputMode="tel" /></Field>
          <Field label="WhatsApp number"><input value={c.contact.whatsapp} onChange={(e) => set((x) => ((x.contact.whatsapp = e.target.value.slice(0, 20)), x))} className={inputCls} inputMode="tel" /></Field>
          <Field label="Email"><input value={c.contact.email} onChange={(e) => set((x) => ((x.contact.email = e.target.value.slice(0, 120)), x))} className={inputCls} data-osk-lower /></Field>
          <Field label="Google Maps link"><input value={c.contact.mapsUrl} onChange={(e) => set((x) => ((x.contact.mapsUrl = e.target.value.trim().slice(0, 600)), x))} className={inputCls} placeholder="https://maps.app.goo.gl/…" data-osk-lower /></Field>
          <div className="sm:col-span-2"><Field label="Address"><input value={c.contact.address} onChange={(e) => set((x) => ((x.contact.address = e.target.value.slice(0, 300)), x))} className={inputCls} /></Field></div>
          <Field label="Instagram link"><input value={c.contact.instagram} onChange={(e) => set((x) => ((x.contact.instagram = e.target.value.trim().slice(0, 600)), x))} className={inputCls} placeholder="https://instagram.com/…" data-osk-lower /></Field>
          <Field label="Facebook link"><input value={c.contact.facebook} onChange={(e) => set((x) => ((x.contact.facebook = e.target.value.trim().slice(0, 600)), x))} className={inputCls} placeholder="https://facebook.com/…" data-osk-lower /></Field>
          <Field label="YouTube link"><input value={c.contact.youtube} onChange={(e) => set((x) => ((x.contact.youtube = e.target.value.trim().slice(0, 600)), x))} className={inputCls} placeholder="https://youtube.com/@…" data-osk-lower /></Field>
        </div>
      </Card>

      <Card icon={<Clock size={17} />} title="Opening hours" sub="Online orders are only taken while you are open (India time)">
        <div className="space-y-1.5">
          {(c.hours ?? []).map((d, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="w-24 text-sm font-semibold">{DAY_NAMES[i].slice(0, 3)}</span>
              <Toggle on={!d.closed} onChange={(v) => set((x) => ((x.hours![i].closed = !v), x))} />
              {d.closed ? <span className="text-xs text-ink-400">Closed</span> : (
                <>
                  <input type="time" value={d.open} onChange={(e) => set((x) => ((x.hours![i].open = e.target.value), x))} className={cn(inputCls, 'h-9 w-auto flex-1')} />
                  <span className="text-xs text-ink-400">to</span>
                  <input type="time" value={d.close} onChange={(e) => set((x) => ((x.hours![i].close = e.target.value), x))} className={cn(inputCls, 'h-9 w-auto flex-1')} />
                </>
              )}
            </div>
          ))}
          <Button size="sm" tone="ghost" onClick={() => set((x) => ((x.hours = x.hours!.map(() => ({ ...x.hours![0] }))), x))}><Copy size={13} /> Copy Monday to every day</Button>
        </div>
      </Card>
    </>
  )
}

// ------------------------------------------------------------------ Ordering tab

function OrderingTab({ c, set, data, outletId, setOutletId }: { c: SiteConfig; set: (fn: (c: SiteConfig) => SiteConfig) => void; data: SiteResp; outletId: string | null; setOutletId: (v: string) => void }) {
  const go = usePos((s) => s.go)
  const o = c.ordering
  const num = (k: 'minOrder' | 'deliveryFee' | 'freeDeliveryAbove' | 'prepMins', v: string, max: number) => set((x) => ((x.ordering[k] = Math.max(0, Math.min(max, Math.round(Number(v.replace(/\D/g, '')) || 0)))), x))
  const noGw = data.preview.ordering.reason === 'no_gateway'
  return (
    <>
      <WebOrderingSwitch />
      <Card icon={<ShoppingBag size={17} />} title="Online ordering" sub="Guests pay online when they order. There is no cash on delivery.">
        {noGw ? (
          <div className="flex items-start gap-2 rounded-xl bg-saffron-50 p-3 text-xs text-saffron-800">
            <AlertCircle size={15} className="mt-0.5 shrink-0" />
            <div className="flex-1">Connect your Cashfree or Razorpay account first. Money goes straight to your bank account.<div className="mt-2"><Button size="sm" tone="primary" onClick={() => go('payments')}>Set up online payments</Button></div></div>
          </div>
        ) : (
          <div className="flex items-start gap-2 rounded-xl bg-brand-50 p-3 text-xs text-brand-800"><ShieldCheck size={15} className="mt-0.5 shrink-0" /> Payments go through your own {data.preview.ordering.provider === 'razorpay' ? 'Razorpay' : 'Cashfree'} account. In your Cashfree dashboard, add your website address to the whitelisted domains (Developers › Whitelisting).</div>
        )}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <label className="flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 ring-1 ring-ink-200"><span className="flex items-center gap-2 text-sm font-semibold"><Bike size={15} /> Delivery</span><Toggle on={o.delivery} onChange={(v) => set((x) => ((x.ordering.delivery = v || !x.ordering.pickup), x))} /></label>
          <label className="flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 ring-1 ring-ink-200"><span className="flex items-center gap-2 text-sm font-semibold"><Store size={15} /> Pickup</span><Toggle on={o.pickup} onChange={(v) => set((x) => ((x.ordering.pickup = v || !x.ordering.delivery), x))} /></label>
        </div>
      </Card>

      <Card icon={<Clock size={17} />} title="Ordering hours" sub="When the website takes orders (India time). Saved with the Save button." right={<Toggle on={o.customHours} onChange={(v) => set((x) => ((x.ordering.customHours = v), v && !x.ordering.hours && (x.ordering.hours = (x.hours ?? []).map((d) => ({ ...d }))), x))} label="Own ordering hours" />}>
        {!o.customHours || !o.hours ? (
          <p className="text-xs text-ink-500">Same as your opening hours (Content tab). Switch on to take orders in different hours, for example stop 30 minutes before closing.</p>
        ) : (
          <div className="space-y-1.5">
            {o.hours.map((d, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="w-12 text-sm font-semibold">{DAY_NAMES[i].slice(0, 3)}</span>
                <Toggle on={!d.closed} onChange={(v) => set((x) => ((x.ordering.hours![i].closed = !v), x))} />
                {d.closed ? <span className="text-xs text-ink-400">No orders</span> : (
                  <>
                    <input type="time" value={d.open} onChange={(e) => set((x) => ((x.ordering.hours![i].open = e.target.value), x))} className={cn(inputCls, 'h-9 w-auto min-w-0 flex-1')} />
                    <span className="text-xs text-ink-400">to</span>
                    <input type="time" value={d.close} onChange={(e) => set((x) => ((x.ordering.hours![i].close = e.target.value), x))} className={cn(inputCls, 'h-9 w-auto min-w-0 flex-1')} />
                  </>
                )}
              </div>
            ))}
            <Button size="sm" tone="ghost" onClick={() => set((x) => ((x.ordering.hours = x.ordering.hours!.map(() => ({ ...x.ordering.hours![0] }))), x))}><Copy size={13} /> Copy Monday to every day</Button>
          </div>
        )}
      </Card>

      <Card icon={<Bike size={17} />} title="Charges & timing">
        <div className="grid grid-cols-2 gap-2">
          <Field label="Minimum order (₹)"><input inputMode="numeric" value={o.minOrder || ''} onChange={(e) => num('minOrder', e.target.value, 100000)} className={inputCls} placeholder="0" /></Field>
          <Field label="Preparation time (min)"><input inputMode="numeric" value={o.prepMins} onChange={(e) => num('prepMins', e.target.value, 180)} className={inputCls} /></Field>
          <Field label="Delivery charge (₹)"><input inputMode="numeric" value={o.deliveryFee || ''} onChange={(e) => num('deliveryFee', e.target.value, 5000)} className={inputCls} placeholder="0 = free" /></Field>
          <Field label="Free delivery above (₹)"><input inputMode="numeric" value={o.freeDeliveryAbove || ''} onChange={(e) => num('freeDeliveryAbove', e.target.value, 100000)} className={inputCls} placeholder="Off" /></Field>
          <div className="col-span-2"><Field label="Where you deliver" hint="Shown to guests, like “within 5 km of Koramangala”"><input value={o.area} onChange={(e) => set((x) => ((x.ordering.area = e.target.value.slice(0, 200)), x))} className={inputCls} /></Field></div>
        </div>
        <p className="mt-2 text-[11px] text-ink-400">GST is added at your outlet’s GST rate, the same way as on your POS bills.</p>
      </Card>

      {data.outlets.length > 1 && (
        <Card icon={<Store size={17} />} title="Which outlet" sub="Menu, prices and kitchen of this outlet are used">
          <select value={outletId ?? ''} onChange={(e) => setOutletId(e.target.value)} className={inputCls}>
            {data.outlets.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </Card>
      )}

      <div className="card flex items-start gap-3 p-4 text-xs text-ink-500">
        <Info size={15} className="mt-0.5 shrink-0 text-brand-600" />
        <div>Paid website orders pop up on every counter with Accept and Reject, and ring until someone decides. Accept sends the KOT to the kitchen and prints it. The guest sees each step live: accepted, being prepared (when the kitchen taps Start), ready, then out for delivery and delivered, which you mark in More tools › Swiggy, Zomato & apps. If you reject a paid order, refund it from your payment dashboard.</div>
      </div>
    </>
  )
}

// ------------------------------------------------------------------ Domain tab

function DomainTab({ data, reload }: { data: SiteResp; reload: () => Promise<void> }) {
  const a = useAccount((s) => s.account)!
  const [slug, setSlug] = useState(data.site.slug)
  const [slugMsg, setSlugMsg] = useState<{ ok: boolean; message?: string } | null>(null)
  const [domain, setDomain] = useState('')
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const owner = a.owner.role === 'owner'
  useEffect(() => {
    if (slug === data.site.slug) return setSlugMsg(null)
    const t = setTimeout(() => api<{ ok: boolean; message?: string }>('GET', `/api/me/site/slug-check?slug=${encodeURIComponent(slug)}`, { token: a.token }).then(setSlugMsg).catch(() => {}), 350)
    return () => clearTimeout(t)
  }, [slug]) // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key)
    setErr('')
    try {
      await fn()
      await reload()
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy('')
    }
  }
  const cd = data.customDomains
  return (
    <>
      <Card icon={<Link2 size={17} />} title="Free BiteChez address" sub="Works right away, no setup">
        <div className="flex items-center overflow-hidden rounded-xl ring-1 ring-ink-200 focus-within:ring-2 focus-within:ring-brand-400">
          <input value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40))} disabled={!owner} className="h-10 min-w-0 flex-1 bg-white px-3 text-right text-sm font-bold outline-none" data-osk-lower />
          <span className="flex h-10 items-center bg-ink-50 px-3 text-sm text-ink-500">.{cd.main}</span>
        </div>
        {slugMsg && <div className={cn('mt-1.5 text-xs font-semibold', slugMsg.ok ? 'text-brand-700' : 'text-rose-600')}>{slugMsg.ok ? 'Available' : slugMsg.message}</div>}
        {slug !== data.site.slug && slugMsg?.ok && <Button className="mt-2" size="sm" tone="primary" disabled={!!busy} onClick={() => run('slug', () => api('PUT', '/api/me/site/slug', { token: a.token, body: { slug } }))}>{busy === 'slug' ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />} Use this address</Button>}
      </Card>

      <Card icon={<Globe size={17} />} title="Your own domain" sub="Like spicehub.in. HTTPS is set up automatically and free.">
        {!cd.allowed ? (
          <div className="rounded-xl bg-saffron-50 p-3 text-xs text-saffron-800">Your plan does not include a custom domain. Upgrade in More tools › Subscription & plan.</div>
        ) : (
          <>
            <ol className="mb-3 space-y-1.5 text-xs text-ink-500">
              <li className="flex gap-2"><span className="grid size-5 shrink-0 place-items-center rounded-full bg-brand-50 text-[10px] font-bold text-brand-700">1</span>Type your domain and press Connect.</li>
              <li className="flex gap-2"><span className="grid size-5 shrink-0 place-items-center rounded-full bg-brand-50 text-[10px] font-bold text-brand-700">2</span>Add the DNS record we show at your domain provider (GoDaddy, Hostinger, BigRock…).</li>
              <li className="flex gap-2"><span className="grid size-5 shrink-0 place-items-center rounded-full bg-brand-50 text-[10px] font-bold text-brand-700">3</span>That's it. BiteChez checks every few minutes and switches it on with HTTPS by itself.</li>
            </ol>
            {data.domains.length < cd.max && owner && (
              <div className="flex gap-2">
                <input value={domain} onChange={(e) => setDomain(e.target.value.trim().toLowerCase())} onKeyDown={(e) => e.key === 'Enter' && domain && run('add', () => api('POST', '/api/me/site/domains', { token: a.token, body: { domain } }).then(() => setDomain('')))} className={inputCls} placeholder="spicehub.in" data-osk-lower />
                <Button tone="primary" disabled={!domain || !!busy} onClick={() => run('add', () => api('POST', '/api/me/site/domains', { token: a.token, body: { domain } }).then(() => setDomain('')))}>{busy === 'add' ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />} Connect</Button>
              </div>
            )}
          </>
        )}
        {err && <div className="mt-2 flex items-start gap-2 rounded-xl bg-rose-50 p-2.5 text-xs text-rose-700"><AlertCircle size={14} className="mt-0.5 shrink-0" />{err}</div>}
        <div className="mt-3 space-y-3">
          {data.domains.map((d) => <DomainCard key={d.id} d={d} busy={busy} owner={owner} onCheck={() => run(`chk:${d.id}`, () => api('POST', `/api/me/site/domains/${d.id}/check`, { token: a.token }))} onRemove={() => run(`rm:${d.id}`, () => api('DELETE', `/api/me/site/domains/${d.id}`, { token: a.token }))} />)}
        </div>
      </Card>
    </>
  )
}

function DomainCard({ d, busy, owner, onCheck, onRemove }: { d: DomainRow; busy: string; owner: boolean; onCheck: () => void; onRemove: () => void }) {
  const [copied, setCopied] = useState('')
  const [confirm, setConfirm] = useState(false)
  const copy = (v: string) => (navigator.clipboard?.writeText(v).catch(() => {}), setCopied(v), setTimeout(() => setCopied(''), 1500))
  return (
    <div className="overflow-hidden rounded-2xl ring-1 ring-ink-200">
      <div className="flex items-center gap-2 bg-ink-50/70 px-3 py-2.5">
        <Globe size={15} className="text-ink-400" />
        <a href={`https://${d.domain}`} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-sm font-bold hover:underline">{d.domain}</a>
        {d.status === 'live' ? <Badge tone="green" dot>{d.httpsOk ? 'Live with HTTPS' : 'Live · securing'}</Badge> : d.status === 'blocked' ? <Badge tone="red">Blocked</Badge> : <Badge tone="amber" dot>Waiting for DNS</Badge>}
      </div>
      <div className="space-y-2.5 p-3">
        {d.status === 'blocked' && <p className="text-xs text-rose-700">{d.blockedReason || 'BiteChez blocked this domain. Contact support.'}</p>}
        {d.status === 'pending' && (
          <>
            <p className="text-xs text-ink-500">Add {d.records.length > 1 ? 'these records' : 'this record'} in your domain's DNS settings:</p>
            <div className="overflow-hidden rounded-xl ring-1 ring-ink-100">
              <div className="grid grid-cols-[64px_70px_1fr] bg-ink-50 px-3 py-1.5 text-[10px] font-bold tracking-wider text-ink-400 uppercase"><span>Type</span><span>Name</span><span>Value</span></div>
              {d.records.map((r) => (
                <div key={r.type + r.name} className="grid grid-cols-[64px_70px_1fr] items-center border-t border-ink-100 px-3 py-2 text-xs">
                  <span className="font-bold">{r.type}</span>
                  <span className="font-mono font-bold">{r.name}</span>
                  <button onClick={() => copy(r.value)} className="flex min-w-0 items-center gap-1.5 text-left font-mono font-bold text-brand-700"><span className="truncate">{r.value}</span>{copied === r.value ? <Check size={12} /> : <Copy size={12} className="shrink-0 opacity-60" />}</button>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-ink-400">Delete any other A or AAAA records for the same name. Changes can take from a few minutes up to a few hours.</p>
            {d.error && <div className="flex items-start gap-2 rounded-xl bg-saffron-50 p-2.5 text-xs text-saffron-800"><AlertCircle size={14} className="mt-0.5 shrink-0" />{d.error}</div>}
          </>
        )}
        {d.status === 'live' && <p className="flex items-center gap-1.5 text-xs text-brand-700"><ShieldCheck size={14} /> Connected{d.liveAt ? ` since ${new Date(d.liveAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : ''}. Guests can open {d.domain} and www.{d.domain}.</p>}
        <div className="flex flex-wrap items-center gap-2">
          {d.status !== 'blocked' && <Button size="sm" onClick={onCheck} disabled={!!busy}>{busy === `chk:${d.id}` ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} Check now</Button>}
          {d.lastCheckAt && <span className="text-[11px] text-ink-400">Checked {new Date(d.lastCheckAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</span>}
          {owner && d.status !== 'blocked' && <Button size="sm" tone="ghost" className="ml-auto" onClick={() => setConfirm(true)}><Trash2 size={13} /> Remove</Button>}
        </div>
      </div>
      <Modal open={confirm} onClose={() => setConfirm(false)} title={`Remove ${d.domain}?`} footer={<div className="flex justify-end gap-2"><Button tone="ghost" onClick={() => setConfirm(false)}>Keep</Button><Button tone="danger" onClick={() => (setConfirm(false), onRemove())}><Trash2 size={14} /> Remove</Button></div>}>
        <p className="text-sm text-ink-500">Your website stops opening at this domain. Your free BiteChez address keeps working.</p>
      </Modal>
    </div>
  )
}

// ------------------------------------------------------------------ Reviews & SEO tab

function GoogleTab({ c, set, data, reload }: { c: SiteConfig; set: (fn: (c: SiteConfig) => SiteConfig) => void; data: SiteResp; reload: () => Promise<void> }) {
  const a = useAccount((s) => s.account)!
  const [q, setQ] = useState(c.name ? `${c.name} ${data.preview.restaurant.city ?? ''}`.trim() : '')
  const [places, setPlaces] = useState<{ id: string; name: string; address: string; rating: number; total: number }[] | null>(null)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const r = data.preview.reviews
  const search = async () => {
    setBusy('search')
    setErr('')
    try {
      setPlaces((await api<{ places: NonNullable<typeof places> }>('GET', `/api/me/site/place-search?q=${encodeURIComponent(q)}`, { token: a.token })).places)
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy('')
    }
  }
  const pick = async (placeId: string) => {
    setBusy(placeId || 'clear')
    try {
      await api('PUT', '/api/me/site/place', { token: a.token, body: { placeId } })
      setPlaces(null)
      await reload()
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy('')
    }
  }
  const title = c.seo.title || `${c.name || data.preview.restaurant.name}${c.tagline ? ` | ${c.tagline}` : ''}`
  const desc = c.seo.description || c.tagline || `${c.name || data.preview.restaurant.name}: see the menu, order online and read reviews.`
  return (
    <>
      <Card icon={<Star size={17} />} title="Real Google reviews" sub="Your rating and latest reviews, straight from Google" right={<Toggle on={c.reviews.show} onChange={(v) => set((x) => ((x.reviews.show = v), x))} />}>
        {!data.google.enabled ? (
          <div className="rounded-xl bg-ink-50 p-3 text-xs text-ink-500">Google reviews are being switched on by BiteChez. They will appear here soon.</div>
        ) : (
          <>
            {data.site.placeId && r ? (
              <div className="flex items-center gap-3 rounded-xl bg-brand-50 p-3">
                <div className="text-2xl font-bold text-brand-800">{r.rating.toFixed(1)}</div>
                <div className="min-w-0 flex-1"><div className="truncate text-sm font-bold">{r.name}</div><div className="text-xs text-ink-500">{r.total.toLocaleString('en-IN')} reviews · showing the latest {r.items.length}</div></div>
                <Button size="sm" tone="ghost" disabled={!!busy} onClick={() => pick('')}>Change</Button>
              </div>
            ) : (
              <>
                <p className="mb-2 text-xs text-ink-500">Find your restaurant on Google Maps:</p>
                <div className="flex gap-2">
                  <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && q.length > 2 && search()} className={inputCls} placeholder="Restaurant name and area" />
                  <Button tone="primary" disabled={q.length < 3 || !!busy} onClick={search}>{busy === 'search' ? <Loader2 size={15} className="animate-spin" /> : <Search size={15} />} Find</Button>
                </div>
                {places && (
                  <div className="mt-2 space-y-1.5">
                    {!places.length && <p className="text-xs text-ink-500">Nothing found. Try the name exactly as on Google Maps, with your area.</p>}
                    {places.map((p) => (
                      <button key={p.id} onClick={() => pick(p.id)} disabled={!!busy} className="flex w-full items-center gap-3 rounded-xl p-2.5 text-left ring-1 ring-ink-200 transition hover:ring-brand-400">
                        <div className="min-w-0 flex-1"><div className="truncate text-sm font-bold">{p.name}</div><div className="truncate text-xs text-ink-500">{p.address}</div></div>
                        {p.total > 0 && <span className="flex items-center gap-1 text-xs font-bold"><Star size={12} className="fill-amber-400 text-amber-400" /> {p.rating.toFixed(1)} ({p.total})</span>}
                        {busy === p.id && <Loader2 size={14} className="animate-spin" />}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </>
        )}
        {err && <div className="mt-2 flex items-start gap-2 rounded-xl bg-rose-50 p-2.5 text-xs text-rose-700"><AlertCircle size={14} className="mt-0.5 shrink-0" />{err}</div>}
      </Card>

      <Card icon={<Search size={17} />} title="Google search" sub="How your site shows up when people search">
        <div className="grid gap-2">
          <Field label="Page title" hint={`${(c.seo.title || title).length}/70`}><input value={c.seo.title} onChange={(e) => set((x) => ((x.seo.title = e.target.value.slice(0, 70)), x))} className={inputCls} placeholder={title} /></Field>
          <Field label="Description" hint={`${(c.seo.description || desc).length}/170`}><textarea rows={2} value={c.seo.description} onChange={(e) => set((x) => ((x.seo.description = e.target.value.slice(0, 170)), x))} className={cn(inputCls, 'h-auto py-2')} placeholder={desc} /></Field>
        </div>
        <div className="mt-3 rounded-xl bg-white p-3 ring-1 ring-ink-100">
          <div className="truncate text-[11px] text-ink-500">{data.site.url.replace(/^https?:\/\//, '')}</div>
          <div className="truncate text-[15px] text-[#1a0dab]">{title}</div>
          <div className="line-clamp-2 text-xs text-ink-600">{desc}</div>
        </div>
      </Card>
    </>
  )
}

// ------------------------------------------------------------------ Orders tab

type WebOrder = { id: string; code: string; mode: 'delivery' | 'pickup'; customer: { name: string; phone: string; address: string }; items: { name: string; variant?: string; qty: number; amount: number }[]; total: number; status: string; created_at: string; kitchen: string | null }
function OrdersTab() {
  const a = useAccount((s) => s.account)!
  const go = usePos((s) => s.go)
  const [rows, setRows] = useState<WebOrder[] | null>(null)
  useEffect(() => {
    api<{ orders: WebOrder[] }>('GET', '/api/me/site/orders', { token: a.token }).then((r) => setRows(r.orders)).catch(() => setRows([]))
  }, [a.token])
  const label: Record<string, string> = { new: 'New', accepted: 'Accepted', ready: 'Ready', dispatched: 'On the way', delivered: 'Delivered', rejected: 'Rejected', cancelled: 'Cancelled' }
  const sum = useMemo(() => (rows ?? []).filter((r) => r.status === 'paid').reduce((s, r) => s + r.total, 0), [rows])
  return (
    <Card icon={<Bike size={17} />} title="Website orders" sub={rows ? `${rows.length} recent · ${inr(sum)} paid` : 'Loading…'} right={<Button size="sm" onClick={() => go('channels')}>Manage</Button>}>
      {!rows ? <div className="grid h-24 place-items-center"><Loader2 className="animate-spin text-brand-500" /></div> : !rows.length ? <p className="text-xs text-ink-500">No website orders yet. Share your website link on WhatsApp, Instagram and Google to get your first order.</p> : (
        <div className="divide-y divide-ink-100">
          {rows.map((o) => (
            <div key={o.id} className="flex items-start gap-3 py-2.5">
              <span className={cn('mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg', o.mode === 'pickup' ? 'bg-saffron-50 text-saffron-700' : 'bg-brand-50 text-brand-700')}>{o.mode === 'pickup' ? <Store size={14} /> : <Bike size={14} />}</span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-sm font-bold">{o.customer.name}<span className="font-mono text-[11px] text-ink-400">{o.code}</span></div>
                <div className="truncate text-xs text-ink-500">{o.items.map((i) => `${i.qty}× ${i.name}${i.variant ? ` (${i.variant})` : ''}`).join(', ')}</div>
                <div className="text-[11px] text-ink-400">{new Date(o.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</div>
              </div>
              <div className="text-right">
                <div className="text-sm font-bold">{inr(o.total)}</div>
                {o.status === 'failed' ? <Badge tone="red">Not paid</Badge> : <Badge tone={o.kitchen === 'delivered' ? 'green' : o.kitchen === 'rejected' || o.kitchen === 'cancelled' ? 'red' : 'amber'}>{label[o.kitchen ?? 'new'] ?? o.kitchen}</Badge>}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}

// ------------------------------------------------------------------ Home page tab

const ICON_C: Record<IconKey, typeof Star> = { truck: Truck, leaf: Leaf, shield: ShieldCheck, clock: Clock, star: Star, chef: ChefHat, heart: Heart, flame: Flame, gift: Gift, award: Award, coffee: Coffee, smile: Smile }
type Setter = (fn: (c: SiteConfig) => SiteConfig) => void

function HomeTab({ c, set, menu, onSee }: { c: SiteConfig; set: Setter; menu: SiteData['menu']; onSee: (p: PageId) => void }) {
  const h = c.home.hero
  const [open, setOpen] = useState<HomeBlock | null>(null)
  const [dishQ, setDishQ] = useState('')
  const hero = (patch: Partial<SiteConfig['home']['hero']>) => set((x) => ((x.home.hero = { ...x.home.hero, ...patch }), x))
  const move = (k: HomeBlock, d: -1 | 1) => set((x) => {
    const o = x.home.order
    const i = o.indexOf(k)
    const j = i + d
    if (j < 0 || j >= o.length) return x
    ;[o[i], o[j]] = [o[j], o[i]]
    return x
  })
  const dishes = menu.filter((m) => !dishQ.trim() || m.name.toLowerCase().includes(dishQ.trim().toLowerCase())).slice(0, 40)
  useEffect(() => onSee('home'), []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      {c.template === 'classic' && (
        <div className="card flex items-start gap-3 bg-brand-50/60 p-4 text-sm">
          <FileText size={17} className="mt-0.5 shrink-0 text-brand-600" />
          <span>The Classic template's hero, four home sections, footer banner and the Shop, Our story and Contact pages are edited in the <b>Content</b> tab. Here you choose the popular dishes, the “why choose us” points and the numbers they show.</span>
        </div>
      )}
      {c.template !== 'classic' && <>
      <Card icon={<Sparkles size={17} />} title="Top of the page" sub="Leave a box empty to use your name, tagline and menu automatically">
        <div className="grid gap-3">
          <Field label="Small line above the title"><input value={h.kicker} onChange={(e) => hero({ kicker: e.target.value.slice(0, 60) })} className={inputCls} placeholder="North Indian · Mughlai · Tandoor" /></Field>
          <Field label="Big title"><input value={h.title} onChange={(e) => hero({ title: e.target.value.slice(0, 90) })} className={inputCls} placeholder={c.tagline || 'Fresh food, delivered daily'} /></Field>
          <Field label="Text under the title"><textarea rows={2} value={h.text} onChange={(e) => hero({ text: e.target.value.slice(0, 260) })} className={cn(inputCls, 'h-auto py-2')} placeholder="One or two lines about your food" /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Main button"><input value={h.cta} onChange={(e) => hero({ cta: e.target.value.slice(0, 30) })} className={inputCls} placeholder="Order online" /></Field>
            <Field label="Second button">
              <select value={h.cta2} onChange={(e) => hero({ cta2: e.target.value as typeof h.cta2 })} className={inputCls}>
                <option value="call">Call us</option><option value="menu">Full menu</option><option value="contact">Visit us</option><option value="none">None</option>
              </select>
            </Field>
          </div>
          {(c.template === 'market' || c.template === 'cafe') && <Field label="Badge" hint="Like “From ₹99” or “20% off today”"><input value={h.badge} onChange={(e) => hero({ badge: e.target.value.slice(0, 30) })} className={inputCls} placeholder="From your lowest price" /></Field>}
          {c.template === 'market' && (
            <label className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 ring-1 ring-ink-200"><span className="text-sm font-semibold">Show a dish search box</span><Toggle on={h.search} onChange={(v) => hero({ search: v })} /></label>
          )}
          {c.template !== 'bold' && <ImagePick label="Photo (empty uses your cover photo)" value={h.image} onChange={(v) => hero({ image: v })} />}
        </div>
      </Card>

      {c.template === 'bold' && (
        <Card icon={<Images size={17} />} title="Slides" sub="Each slide shows one dish with a giant word behind it. Empty uses your popular dishes." right={<Button size="sm" disabled={h.slides.length >= 6} onClick={() => hero({ slides: [...h.slides, { word: '', title: '', text: '', image: '', item: menu[h.slides.length]?.id ?? '', color: '' }] })}><Plus size={13} /> Add</Button>}>
          <div className="space-y-2">
            {h.slides.map((sl, i) => {
              const upd = (patch: Partial<typeof sl>) => set((x) => ((x.home.hero.slides[i] = { ...x.home.hero.slides[i], ...patch }), x))
              return (
                <div key={i} className="grid gap-2 rounded-xl bg-ink-50 p-2.5">
                  <div className="flex gap-2">
                    <select value={sl.item} onChange={(e) => upd({ item: e.target.value })} className={inputCls}>
                      <option value="">No dish</option>
                      {menu.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                    <MiniColor value={sl.color} onChange={(v) => upd({ color: v })} />
                    <button onClick={() => hero({ slides: h.slides.filter((_, j) => j !== i) })} className="grid size-10 shrink-0 place-items-center rounded-xl text-ink-400 hover:bg-white hover:text-rose-600" aria-label="Remove slide"><Trash2 size={15} /></button>
                  </div>
                  <div className="grid grid-cols-[110px_1fr] gap-2">
                    <input value={sl.word} onChange={(e) => upd({ word: e.target.value.toUpperCase().slice(0, 14) })} className={inputCls} placeholder="BIG WORD" />
                    <input value={sl.title} onChange={(e) => upd({ title: e.target.value.slice(0, 80) })} className={inputCls} placeholder="Title (dish name)" />
                  </div>
                  <input value={sl.text} onChange={(e) => upd({ text: e.target.value.slice(0, 240) })} className={inputCls} placeholder="Short line (dish description)" />
                  <ImagePick label="Photo (empty uses the dish photo)" value={sl.image} onChange={(v) => upd({ image: v })} />
                </div>
              )
            })}
            {!h.slides.length && <p className="text-xs text-ink-500">Showing your popular dishes as slides. Add slides to choose the dishes, words and colours yourself.</p>}
          </div>
        </Card>
      )}

      <Card icon={<LayoutTemplate size={17} />} title="Home page sections" sub="Switch on or off, change the order, and rename any section">
        <div className="space-y-1.5">
          {c.home.order.map((k, i) => {
            const b = c.home.blocks[k]
            return (
              <div key={k} className="rounded-xl bg-ink-50">
                <div className="flex items-center gap-2 px-3 py-2">
                  <button onClick={() => setOpen(open === k ? null : k)} className="flex flex-1 items-center gap-1.5 text-left text-sm font-semibold">
                    <ChevronDown size={14} className={cn('text-ink-400 transition', open === k && 'rotate-180')} />
                    {b.title || HOME_BLOCK_LABEL[k]}
                  </button>
                  <button onClick={() => move(k, -1)} disabled={i === 0} className="grid size-7 place-items-center rounded-lg text-ink-500 hover:bg-white disabled:opacity-30" aria-label="Move up"><ArrowUp size={14} /></button>
                  <button onClick={() => move(k, 1)} disabled={i === c.home.order.length - 1} className="grid size-7 place-items-center rounded-lg text-ink-500 hover:bg-white disabled:opacity-30" aria-label="Move down"><ArrowDown size={14} /></button>
                  <Toggle on={b.on} onChange={(v) => set((x) => ((x.home.blocks[k].on = v), x))} />
                </div>
                <AnimatePresence initial={false}>
                  {open === k && (
                    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                      <div className="grid gap-2 px-3 pb-3">
                        {k !== 'highlights' && k !== 'stats' && <input value={b.title} onChange={(e) => set((x) => ((x.home.blocks[k].title = e.target.value.slice(0, 80)), x))} className={inputCls} placeholder={`Title (${HOME_BLOCK_LABEL[k]})`} />}
                        {k !== 'highlights' && k !== 'stats' && k !== 'cta' && <input value={b.sub} onChange={(e) => set((x) => ((x.home.blocks[k].sub = e.target.value.slice(0, 200)), x))} className={inputCls} placeholder="Line under the title (optional)" />}
                        {(k === 'about' || k === 'gallery' || k === 'promos' || k === 'visit') && <p className="text-xs text-ink-500">Edit the {k === 'about' ? 'story text' : k === 'gallery' ? 'photos' : k === 'promos' ? 'offers' : 'address and hours'} in the Content tab.</p>}
                        {k === 'reviews' && <p className="text-xs text-ink-500">Reviews come from Google. Link your place in Reviews & SEO.</p>}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )
          })}
        </div>
      </Card>

      </>}

      <Card icon={<Heart size={17} />} title="Popular dishes" sub={c.home.featured.length ? `${c.home.featured.length} of 12 chosen` : 'Automatic: dishes with a tag (like Bestseller) and photos first'} right={c.home.featured.length > 0 && <Button size="sm" tone="ghost" onClick={() => set((x) => ((x.home.featured = []), x))}>Automatic</Button>}>
        <div className="relative mb-2"><Search size={14} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-400" /><input value={dishQ} onChange={(e) => setDishQ(e.target.value)} className={cn(inputCls, 'pl-9')} placeholder="Find a dish" /></div>
        <div className="flex max-h-48 flex-wrap gap-1.5 overflow-y-auto">
          {dishes.map((m) => {
            const on = c.home.featured.includes(m.id)
            return (
              <button key={m.id} onClick={() => set((x) => ((x.home.featured = on ? x.home.featured.filter((y) => y !== m.id) : [...x.home.featured, m.id].slice(0, 12)), x))} className={cn('flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 transition', on ? 'bg-brand-50 text-brand-700 ring-brand-400' : 'text-ink-600 ring-ink-200 hover:ring-ink-300')}>
                {on && <Check size={11} />}{m.emoji} {m.name}
              </button>
            )
          })}
          {!menu.length && <p className="text-xs text-ink-500">Add dishes in Item menu first.</p>}
        </div>
      </Card>

      <Card icon={<ShieldCheck size={17} />} title="Why choose us" sub={c.home.highlights.length ? 'Up to 4 points' : 'Automatic from your delivery, payment and Google rating'} right={<Button size="sm" disabled={c.home.highlights.length >= 4} onClick={() => set((x) => ((x.home.highlights = [...x.home.highlights, { icon: 'star', title: '', text: '' }]), x))}><Plus size={13} /> Add</Button>}>
        <div className="space-y-2">
          {c.home.highlights.map((x, i) => (
            <div key={i} className="grid gap-2 rounded-xl bg-ink-50 p-2.5">
              <div className="flex flex-wrap gap-1">
                {ICONS.map((k) => {
                  const I = ICON_C[k]
                  return <button key={k} onClick={() => set((y) => ((y.home.highlights[i].icon = k), y))} className={cn('grid size-8 place-items-center rounded-lg transition', x.icon === k ? 'bg-brand-500 text-white' : 'text-ink-500 hover:bg-white')} aria-label={k}><I size={15} /></button>
                })}
                <button onClick={() => set((y) => ((y.home.highlights = y.home.highlights.filter((_, j) => j !== i)), y))} className="ml-auto grid size-8 place-items-center rounded-lg text-ink-400 hover:bg-white hover:text-rose-600" aria-label="Remove"><Trash2 size={14} /></button>
              </div>
              <input value={x.title} onChange={(e) => set((y) => ((y.home.highlights[i].title = e.target.value.slice(0, 40)), y))} className={inputCls} placeholder="Free delivery" />
              <input value={x.text} onChange={(e) => set((y) => ((y.home.highlights[i].text = e.target.value.slice(0, 90)), y))} className={inputCls} placeholder="On orders above ₹499" />
            </div>
          ))}
        </div>
      </Card>

      <Card icon={<BarChart3 size={17} />} title="Numbers" sub={c.home.stats.length ? 'Up to 4 numbers that count up' : 'Automatic: Google rating, reviews, dishes and prep time'} right={<Button size="sm" disabled={c.home.stats.length >= 4} onClick={() => set((x) => ((x.home.stats = [...x.home.stats, { value: '', label: '' }]), x))}><Plus size={13} /> Add</Button>}>
        <div className="space-y-2">
          {c.home.stats.map((x, i) => (
            <div key={i} className="flex gap-2">
              <input value={x.value} onChange={(e) => set((y) => ((y.home.stats[i].value = e.target.value.slice(0, 12)), y))} className={cn(inputCls, 'w-28')} placeholder="15+" />
              <input value={x.label} onChange={(e) => set((y) => ((y.home.stats[i].label = e.target.value.slice(0, 40)), y))} className={inputCls} placeholder="Years of cooking" />
              <button onClick={() => set((y) => ((y.home.stats = y.home.stats.filter((_, j) => j !== i)), y))} className="grid size-10 shrink-0 place-items-center rounded-xl text-ink-400 hover:bg-ink-50 hover:text-rose-600" aria-label="Remove"><Trash2 size={15} /></button>
            </div>
          ))}
        </div>
      </Card>

{c.template !== 'classic' && (
      <Card icon={<Megaphone size={17} />} title="Order banner" sub="The big coloured banner near the bottom">
        <div className="grid gap-2">
          <input value={c.home.cta.title} onChange={(e) => set((x) => ((x.home.cta.title = e.target.value.slice(0, 90)), x))} className={inputCls} placeholder="Hungry already?" />
          <input value={c.home.cta.text} onChange={(e) => set((x) => ((x.home.cta.text = e.target.value.slice(0, 200)), x))} className={inputCls} placeholder="Order online. Pay securely and we start cooking right away." />
          <input value={c.home.cta.button} onChange={(e) => set((x) => ((x.home.cta.button = e.target.value.slice(0, 30)), x))} className={inputCls} placeholder="Order now" />
        </div>
      </Card>
      )}

      <Card icon={<FileText size={17} />} title="Pages" sub={c.template === 'classic' ? 'Home and Shop are always on' : 'Home and Menu are always on'}>
        <div className="grid gap-2">
          {(c.template === 'classic' ? (['story', 'reviews', 'contact'] as const) : (['reviews', 'contact'] as const)).map((p) => (
            <div key={p} className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 ring-1 ring-ink-200">
              <span><span className="block text-sm font-semibold">{p === 'story' ? 'Our story page' : p === 'reviews' ? 'Reviews page' : 'Contact page'}</span><span className="block text-xs text-ink-500">{p === 'story' ? 'Your story, values, photos and numbers (edit it in Content)' : p === 'reviews' ? 'All your Google reviews (needs Google linked)' : 'Address, hours, map, call, WhatsApp and a message form'}</span></span>
              <div className="flex items-center gap-2"><Button size="sm" tone="ghost" onClick={() => onSee(p)}><Eye size={13} /></Button><Toggle on={c.pages[p]} onChange={(v) => set((x) => ((x.pages[p] = v), x))} /></div>
            </div>
          ))}
        </div>
      </Card>
    </>
  )
}

// ------------------------------------------------------------------ Classic template sections (Content tab)

type ClassicKey = keyof SiteConfig['classic']

/** One folding card per Classic section. Every empty box falls back to the restaurant's real menu, photos and details. */
function ClassicSections({ c, set, menu, onSee }: { c: SiteConfig; set: Setter; menu: SiteData['menu']; onSee: (p: PageId) => void }) {
  const [open, setOpen] = useState<string>('hero')
  const k = c.classic
  const h = c.home.hero
  const hero = (patch: Partial<SiteConfig['home']['hero']>) => set((x) => ((x.home.hero = { ...x.home.hero, ...patch }), x))
  const upd = <K extends ClassicKey>(key: K, patch: Partial<SiteConfig['classic'][K]>) => set((x) => ((x.classic[key] = { ...x.classic[key], ...patch }), x))
  const txt = (val: string, max: number, on: (v: string) => void, ph: string, rows = 0) =>
    rows ? <textarea rows={rows} value={val} onChange={(e) => on(e.target.value.slice(0, max))} className={cn(inputCls, 'h-auto py-2')} placeholder={ph} />
    : <input value={val} onChange={(e) => on(e.target.value.slice(0, max))} className={inputCls} placeholder={ph} />
  const titleHint = 'Write two short sentences, like “Good food. Good mood.” The second one is drawn in your main colour.'
  const sec = (id: string, title: string, sub: string, see: PageId, body: ReactNode, toggle?: { on: boolean; set: (v: boolean) => void }) => (
    <div className="rounded-xl ring-1 ring-ink-200">
      <div className="flex items-center gap-2 px-3 py-2.5">
        <button onClick={() => (setOpen(open === id ? '' : id), onSee(see))} className="flex min-w-0 flex-1 items-center gap-2 text-left">
          <ChevronDown size={15} className={cn('shrink-0 text-ink-400 transition', open === id && 'rotate-180')} />
          <span className="min-w-0"><span className="block truncate text-sm font-bold">{title}</span><span className="block truncate text-[11px] text-ink-500">{sub}</span></span>
        </button>
        {toggle && <Toggle on={toggle.on} onChange={toggle.set} />}
      </div>
      <AnimatePresence initial={false}>
        {open === id && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="grid gap-3 border-t border-ink-100 px-3 pt-3 pb-3.5">{body}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
  const list = (vals: string[], max: number, len: number, on: (v: string[]) => void, ph: string) => (
    <div className="space-y-1.5">
      {vals.map((v, i) => (
        <div key={i} className="flex gap-2">
          <input value={v} onChange={(e) => on(vals.map((y, j) => (j === i ? e.target.value.slice(0, len) : y)))} className={inputCls} placeholder={ph} />
          <button onClick={() => on(vals.filter((_, j) => j !== i))} className="grid size-10 shrink-0 place-items-center rounded-xl text-ink-400 hover:bg-ink-50 hover:text-rose-600" aria-label="Remove"><Trash2 size={15} /></button>
        </div>
      ))}
      {vals.length < max && <Button size="sm" tone="ghost" onClick={() => on([...vals, ''])}><Plus size={13} /> Add</Button>}
    </div>
  )
  return (
    <Card icon={<LayoutTemplate size={17} />} title="Website sections" sub="Classic template. Leave a box empty and it fills itself from your menu, photos and details.">
      <div className="space-y-2">
        {sec('hero', 'Hero', 'The big card at the top of the home page', 'home', <>
          <Field label="Small line above the title">{txt(h.kicker, 60, (v) => hero({ kicker: v }), 'North Indian · Mughlai · Tandoor')}</Field>
          <Field label="Big title" hint={titleHint}>{txt(h.title, 90, (v) => hero({ title: v }), `${c.name || 'Your restaurant'}. ${c.tagline || 'Made fresh, every day.'}`)}</Field>
          <Field label="Text under the title">{txt(h.text, 260, (v) => hero({ text: v }), 'One or two lines about your food', 2)}</Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Button">{txt(h.cta, 30, (v) => hero({ cta: v }), 'Order now')}</Field>
            <Field label="Round badge" hint="Turns around the photo">{txt(h.badge, 30, (v) => hero({ badge: v }), 'From your lowest price')}</Field>
          </div>
          <ImagePick label="Hero photo (empty uses your cover photo)" value={h.image} onChange={(v) => hero({ image: v })} />
          <div className="rounded-xl bg-ink-50 p-2.5">
            <div className="mb-2 text-xs font-bold text-ink-600">Floating offer pill</div>
            <div className="grid gap-2">
              <div className="grid grid-cols-[120px_1fr] gap-2">
                {txt(k.offer.title, 30, (v) => upd('offer', { title: v }), '20% OFF')}
                {txt(k.offer.text, 80, (v) => upd('offer', { text: v }), 'On your first order')}
              </div>
              <ImagePick label="Small photo (optional)" value={k.offer.image} onChange={(v) => upd('offer', { image: v })} />
              <p className="text-[11px] text-ink-500">Empty uses your first offer from the Offers card below.</p>
            </div>
          </div>
        </>)}

        {sec('s1', 'Section 1 · Bestsellers', 'Your popular dishes with a benefits strip', 'home', <>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Small line">{txt(k.s1.kicker, 40, (v) => upd('s1', { kicker: v }), 'Bestsellers')}</Field>
            <Field label="Button">{txt(k.s1.button, 30, (v) => upd('s1', { button: v }), 'Order online')}</Field>
          </div>
          <Field label="Title" hint={titleHint}>{txt(k.s1.title, 90, (v) => upd('s1', { title: v }), 'Our most loved dishes')}</Field>
          <Field label="Text">{txt(k.s1.text, 240, (v) => upd('s1', { text: v }), 'Handpicked favourites, loved by our guests.', 2)}</Field>
          <p className="text-[11px] text-ink-500">Choose the dishes in Home › Popular dishes, and the strip's points in Home › Why choose us.</p>
        </>, { on: k.s1.on, set: (v) => upd('s1', { on: v }) })}

        {sec('s2', 'Section 2 · Carousel', 'Giant headline, tag pills and a sliding row of photos', 'home', <>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Small line">{txt(k.s2.kicker, 40, (v) => upd('s2', { kicker: v }), 'Explore the menu')}</Field>
            <Field label="Slides show" group><Pills value={k.s2.source} options={[['dishes', 'Dishes'], ['categories', 'Categories']]} onChange={(source) => upd('s2', { source })} /></Field>
          </div>
          <Field label="Giant headline">{txt(k.s2.title, 90, (v) => upd('s2', { title: v }), 'Something for every craving.')}</Field>
          <Field label="Text">{txt(k.s2.text, 240, (v) => upd('s2', { text: v }), 'How many dishes and categories you have', 2)}</Field>
          <Field label="Tag pills around the headline (up to 4)" hint="Empty uses your category names">{list(k.s2.tags, 4, 24, (tags) => upd('s2', { tags }), 'Fresh daily')}</Field>
        </>, { on: k.s2.on, set: (v) => upd('s2', { on: v }) })}

        {sec('s3', 'Section 3 · About us', 'A big photo, your story in short and check points', 'home', <>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Small line">{txt(k.s3.kicker, 40, (v) => upd('s3', { kicker: v }), 'About us')}</Field>
            <Field label="Button">{txt(k.s3.button, 30, (v) => upd('s3', { button: v }), 'Read our story')}</Field>
          </div>
          <Field label="Title" hint={titleHint}>{txt(k.s3.title, 90, (v) => upd('s3', { title: v }), 'Cooked with love. Served with a smile.')}</Field>
          <Field label="Text" hint="Empty uses your About us text">{txt(k.s3.text, 800, (v) => upd('s3', { text: v }), 'A few lines about your kitchen', 4)}</Field>
          <Field label="Badge on the photo">{txt(k.s3.badge, 60, (v) => upd('s3', { badge: v }), 'Your Google rating')}</Field>
          <Field label="Check points (up to 5)">{list(k.s3.points, 5, 60, (points) => upd('s3', { points }), 'Fresh ingredients every morning')}</Field>
          <ImagePick label="Photo (empty uses your first gallery photo)" value={k.s3.image} onChange={(v) => upd('s3', { image: v })} />
        </>, { on: k.s3.on, set: (v) => upd('s3', { on: v }) })}

        {sec('s4', 'Section 4 · Special & best selling', 'Photo mosaic, a special dish and your best sellers', 'home', <>
          <Field label="Small line">{txt(k.s4.kicker, 40, (v) => upd('s4', { kicker: v }), 'Our special')}</Field>
          <Field label="Title" hint={titleHint}>{txt(k.s4.title, 90, (v) => upd('s4', { title: v }), 'Pure flavour. Every bite.')}</Field>
          <Field label="Text">{txt(k.s4.text, 400, (v) => upd('s4', { text: v }), 'Empty uses the special dish description', 3)}</Field>
          <Field label="Special dish">
            <select value={k.s4.special} onChange={(e) => upd('s4', { special: e.target.value })} className={inputCls}>
              <option value="">Automatic (a popular dish with a photo)</option>
              {menu.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </Field>
          <ImagePick label="Mosaic photo (empty uses the special dish photo)" value={k.s4.image} onChange={(v) => upd('s4', { image: v })} />
        </>, { on: k.s4.on, set: (v) => upd('s4', { on: v }) })}

        {sec('banner', 'Footer banner', 'The deep coloured banner above the footer', 'home', <>
          <Field label="Title" hint={titleHint}>{txt(k.banner.title, 90, (v) => upd('banner', { title: v }), 'Hungry? Order in a few taps.')}</Field>
          <Field label="Text">{txt(k.banner.text, 200, (v) => upd('banner', { text: v }), 'Pay securely online and we start cooking right away.', 2)}</Field>
          <Field label="Button">{txt(k.banner.button, 30, (v) => upd('banner', { button: v }), 'Order now')}</Field>
          <ImagePick label="Side photo (optional)" value={k.banner.image} onChange={(v) => upd('banner', { image: v })} />
        </>, { on: k.banner.on, set: (v) => upd('banner', { on: v }) })}

        {sec('shop', 'Shop page', 'The top of your menu page', 'menu', <>
          <Field label="Title" hint={titleHint}>{txt(k.shop.title, 90, (v) => upd('shop', { title: v }), 'Shop our menu. Fresh, every day.')}</Field>
          <Field label="Text">{txt(k.shop.text, 240, (v) => upd('shop', { text: v }), 'How many dishes you have and how to order', 2)}</Field>
          <ImagePick label="Photo (empty uses a popular dish)" value={k.shop.image} onChange={(v) => upd('shop', { image: v })} />
        </>)}

        {sec('story', 'Our story page', 'Your full story, a quote, values and photos', 'story', <>
          <Field label="Title" hint={titleHint}>{txt(k.story.title, 90, (v) => upd('story', { title: v }), 'Our story. Made with love.')}</Field>
          <Field label="Line under the title">{txt(k.story.kicker, 40, (v) => upd('story', { kicker: v }), 'Since 2012, in your city')}</Field>
          <Field label="Your story" hint="Empty uses your About us text. Leave a blank line between paragraphs.">{txt(k.story.text, 3000, (v) => upd('story', { text: v }), 'How you started, your chef, your signature dishes…', 7)}</Field>
          <div className="grid grid-cols-[1fr_140px] gap-2">
            <Field label="Quote">{txt(k.story.quote, 240, (v) => upd('story', { quote: v }), 'Food is love made visible.')}</Field>
            <Field label="By">{txt(k.story.quoteBy, 60, (v) => upd('story', { quoteBy: v }), 'Founder')}</Field>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <ImagePick label="Main photo" value={k.story.image} onChange={(v) => upd('story', { image: v })} />
            <ImagePick label="Second photo" value={k.story.image2} onChange={(v) => upd('story', { image2: v })} />
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-ink-500">
              <span>Values (up to 4, empty uses “why choose us”)</span>
              <Button size="sm" tone="ghost" disabled={k.story.values.length >= 4} onClick={() => upd('story', { values: [...k.story.values, { icon: 'heart', title: '', text: '' }] })}><Plus size={13} /> Add</Button>
            </div>
            <div className="space-y-2">
              {k.story.values.map((x, i) => {
                const setV = (patch: Partial<typeof x>) => upd('story', { values: k.story.values.map((y, j) => (j === i ? { ...y, ...patch } : y)) })
                return (
                  <div key={i} className="grid gap-2 rounded-xl bg-ink-50 p-2.5">
                    <div className="flex flex-wrap gap-1">
                      {ICONS.map((ic) => {
                        const I = ICON_C[ic]
                        return <button key={ic} onClick={() => setV({ icon: ic })} className={cn('grid size-8 place-items-center rounded-lg transition', x.icon === ic ? 'bg-brand-500 text-white' : 'text-ink-500 hover:bg-white')} aria-label={ic}><I size={15} /></button>
                      })}
                      <button onClick={() => upd('story', { values: k.story.values.filter((_, j) => j !== i) })} className="ml-auto grid size-8 place-items-center rounded-lg text-ink-400 hover:bg-white hover:text-rose-600" aria-label="Remove"><Trash2 size={14} /></button>
                    </div>
                    <input value={x.title} onChange={(e) => setV({ title: e.target.value.slice(0, 40) })} className={inputCls} placeholder="Home-style cooking" />
                    <input value={x.text} onChange={(e) => setV({ text: e.target.value.slice(0, 140) })} className={inputCls} placeholder="Recipes from our family kitchen" />
                  </div>
                )
              })}
            </div>
          </div>
          {!c.pages.story && <p className="text-[11px] text-saffron-700">This page is switched off. Turn it on in Home › Pages.</p>}
        </>)}

        {sec('contact', 'Contact page', 'The top of your contact page', 'contact', <>
          <Field label="Title" hint={titleHint}>{txt(k.contact.title, 90, (v) => upd('contact', { title: v }), 'Say hello. We would love to hear from you.')}</Field>
          <Field label="Text">{txt(k.contact.text, 240, (v) => upd('contact', { text: v }), 'Call, WhatsApp or drop by. We reply quickly.', 2)}</Field>
          <ImagePick label="Photo (optional)" value={k.contact.image} onChange={(v) => upd('contact', { image: v })} />
          <p className="text-[11px] text-ink-500">Phone, WhatsApp, email, address and hours come from the cards below.</p>
        </>)}
      </div>
    </Card>
  )
}
