import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  Search, Star, Clock4, UserCog, CalendarCheck, Wallet, FileBarChart, Boxes, Truck, ClipboardEdit, ChefHat, BarChart3, Receipt, Percent, Users, Megaphone,
  MessageCircle, Gift, Settings, Plug, Database, Upload, Download, Printer, UtensilsCrossed, ShieldCheck, Sparkles, Store, Building2, Crown, Armchair, Globe, Gamepad2, PackageOpen, Bike, ShoppingBag, ArrowRight, Images, Keyboard, Headset, FolderDown, type LucideIcon
} from 'lucide-react'
import { usePos, type ScreenId } from '@/store/pos'
import { Page, Badge, Button, Modal, inputCls } from '@/components/ui'
import { useOps } from '@/store/ops'
import { cn } from '@/lib/format'
import { screenAllowed, useModulesVersion } from '@/lib/modules'

interface Tool {
  id: string
  name: string
  desc: string
  icon: LucideIcon
  screen?: ScreenId
  tab?: string
  isNew?: boolean
}

const groups: { name: string; color: string; tools: Tool[] }[] = [
  {
    name: 'Account',
    color: 'amber',
    tools: [
      { id: 'sub', name: 'Subscription & plan', desc: 'Upgrade, renew and payments', icon: Crown, screen: 'subscription', isNew: true },
      { id: 'outlets', name: 'Outlets', desc: 'Add outlets and switch in one click', icon: Building2, screen: 'outlets', isNew: true },
      { id: 'supplies', name: 'Order supplies', desc: 'Packaging, paper rolls and more from BiteChez', icon: PackageOpen, screen: 'supplies', isNew: true },
      { id: 'website', name: 'Website', desc: 'Your own restaurant website with online ordering and your domain', icon: Globe, screen: 'website', isNew: true },
      { id: 'weborders', name: 'Website orders', desc: 'Every order from your website, live, with guest and payment', icon: ShoppingBag, screen: 'website', tab: 'orders', isNew: true },
      { id: 'channels', name: 'Swiggy, Zomato & apps', desc: 'Connect delivery apps and see their orders', icon: Bike, screen: 'channels', isNew: true },
      { id: 'games', name: 'Game Zone', desc: 'Guests play while food cooks and earn discounts', icon: Gamepad2, screen: 'games', isNew: true },
      { id: 'onlinepay', name: 'Online payments', desc: 'Connect Cashfree or Razorpay', icon: Globe, screen: 'payments', isNew: true },
      { id: 'team', name: 'Team & PINs', desc: 'Members, roles and permissions', icon: UserCog, screen: 'staff' },
      { id: 'media', name: 'Media library', desc: 'Photos, videos, PDFs and files in one place', icon: Images, screen: 'media', isNew: true },
      { id: 'menuedit', name: 'Menu & categories', desc: 'Items, photos and prices', icon: UtensilsCrossed, screen: 'menu' },
      { id: 'layout', name: 'Floors & tables', desc: 'Add floors, tables and shapes', icon: Armchair, screen: 'tables' }
    ]
  },
  {
    name: 'Operations',
    color: 'brand',
    tools: [
      { id: 'shift', name: 'Shift management', desc: 'Open, close, cash in/out', icon: Clock4, screen: 'shifts' },
      { id: 'staff', name: 'Staff & roles', desc: 'PINs and permissions', icon: UserCog, screen: 'staff' },
      { id: 'att', name: 'Attendance', desc: 'Clock-in and hours', icon: CalendarCheck, screen: 'attendance' },
      { id: 'drawer', name: 'Cash drawer', desc: 'Opens and counts', icon: Wallet, screen: 'drawer' },
      { id: 'z', name: 'Day close Z-report', desc: 'End-of-day summary', icon: FileBarChart, screen: 'shifts' },
      { id: 'printers', name: 'Printers', desc: 'Routing and failover', icon: Printer, screen: 'printers' }
    ]
  },
  {
    name: 'Inventory',
    color: 'amber',
    tools: [
      { id: 'stock', name: 'Stock', desc: 'Live raw material levels', icon: Boxes, screen: 'inventory', tab: 'stock' },
      { id: 'po', name: 'Purchase & suppliers', desc: 'POs and vendor bills', icon: Truck, screen: 'inventory', tab: 'purchases' },
      { id: 'adj', name: 'Stock adjustment', desc: 'Wastage and corrections', icon: ClipboardEdit, screen: 'inventory', tab: 'adjust' },
      { id: 'recipe', name: 'Recipes & costing', desc: 'Food-cost % per dish', icon: ChefHat, isNew: true, screen: 'inventory', tab: 'recipes' }
    ]
  },
  {
    name: 'Reports',
    color: 'blue',
    tools: [
      { id: 'sales', name: 'Sales report', desc: 'By day, hour, channel', icon: BarChart3, screen: 'reports', tab: 'sales' },
      { id: 'items', name: 'Item report', desc: 'Best and worst sellers', icon: UtensilsCrossed, screen: 'reports', tab: 'items' },
      { id: 'gst', name: 'GST summary', desc: 'GSTR-1 / 3B ready', icon: Receipt, screen: 'reports', tab: 'gst' },
      { id: 'disc', name: 'Discounts & voids', desc: 'With who approved', icon: Percent, screen: 'reports', tab: 'discounts' },
      { id: 'staffr', name: 'Staff performance', desc: 'Sales and response time', icon: Users, screen: 'reports', tab: 'staff' },
      { id: 'outlet', name: 'Outlet comparison', desc: 'All branches side by side', icon: Building2, screen: 'reports', tab: 'outlets' }
    ]
  },
  {
    name: 'Marketing',
    color: 'violet',
    tools: [
      { id: 'wa', name: 'WhatsApp automation', desc: 'Order updates, bills, campaigns', icon: MessageCircle, isNew: true, screen: 'marketing', tab: 'automations' },
      { id: 'wa-reports', name: 'WhatsApp reports', desc: 'Daily, weekly, monthly PDFs', icon: BarChart3, isNew: true, screen: 'marketing', tab: 'reports' },
      { id: 'loyal', name: 'Loyalty program', desc: 'Points and tiers', icon: Star, screen: 'customers' },
      { id: 'gift', name: 'Gift cards & wallets', desc: 'Prepaid balances', icon: Gift, isNew: true, screen: 'marketing', tab: 'cards' },
      { id: 'promo', name: 'Offers & coupons', desc: 'Happy hours and combos', icon: Megaphone, screen: 'marketing', tab: 'coupons' }
    ]
  },
  {
    name: 'Settings',
    color: 'gray',
    tools: [
      { id: 'outletset', name: 'Outlet settings', desc: 'GSTIN, address, bill format', icon: Store, screen: 'settings', tab: 'outlet' },
      { id: 'sec', name: 'Security & audit log', desc: 'Who changed what', icon: ShieldCheck, screen: 'audit' },
      { id: 'ai', name: 'AI insights', desc: 'Forecasts and anomalies', icon: Sparkles, isNew: true, screen: 'ai' },
      { id: 'keyboard', name: 'Keyboard', desc: 'On-screen keyboard, layout, theme', icon: Keyboard, isNew: true, screen: 'keyboard' },
      { id: 'downloads', name: 'Download resources', desc: 'Desktop app, Android app and user guide', icon: FolderDown, isNew: true, screen: 'downloads' },
      { id: 'contact', name: 'Contact & help', desc: 'Help chat, queries, app downloads', icon: Headset, isNew: true, screen: 'contact' },
      { id: 'pref', name: 'Preferences', desc: 'Theme, language, sounds', icon: Settings, screen: 'settings', tab: 'prefs' }
    ]
  }
]


const tint: Record<string, string> = {
  brand: 'bg-brand-50 text-brand-600',
  amber: 'bg-saffron-50 text-saffron-600',
  blue: 'bg-brand-50 text-brand-600',
  violet: 'bg-ink-50 text-ink-600',
  gray: 'bg-ink-100 text-ink-600'
}

export default function Tools() {
  const { go } = usePos()
  const [q, setQ] = useState('')
  const [pins, setPins] = useState<string[]>(['shift', 'z', 'gst'])
  const [open, setOpen] = useState<Tool | null>(null)
  const ints = useOps((s) => s.integrations)
  const all = groups.flatMap((g) => g.tools.map((t) => ({ ...t, color: g.color })))
  useModulesVersion()
  // Tools for features outside the restaurant's plan are not listed.
  const match = (t: Tool) => (!t.screen || screenAllowed(t.screen)) && (!q || (t.name + t.desc).toLowerCase().includes(q.toLowerCase()))
  const pinned = all.filter((t) => pins.includes(t.id) && match(t))

  const tile = (t: Tool & { color: string }, i: number) => (
    <motion.div
      layout
      key={t.id}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ delay: Math.min(i * 0.02, 0.25) }}
      whileHover={{ y: -3 }}
      whileTap={{ scale: 0.97 }}
      onClick={() => (t.screen ? go(t.screen, t.tab) : setOpen(t))}
      className="card group relative flex cursor-pointer items-center gap-3 p-3.5 transition-shadow hover:shadow-(--shadow-lift)"
    >
      <span className={cn('grid size-11 shrink-0 place-items-center rounded-xl transition-transform group-hover:scale-110', tint[t.color])}><t.icon size={20} /></span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-[13.5px] font-bold">{t.name}{t.isNew && <Badge tone="amber" className="!text-[9px]">NEW</Badge>}</span>
        <span className="block truncate text-xs text-ink-400">{t.desc}</span>
      </span>
      <button onClick={(e) => (e.stopPropagation(), setPins(pins.includes(t.id) ? pins.filter((p) => p !== t.id) : [...pins, t.id]))} className="grid size-8 place-items-center rounded-lg opacity-60 transition hover:bg-ink-100 hover:opacity-100" aria-label="Pin">
        <Star size={15} className={pins.includes(t.id) ? 'fill-saffron-400 text-saffron-400' : 'text-ink-300'} />
      </button>
    </motion.div>
  )

  return (
    <Page title="More tools" subtitle="Everything else that runs the restaurant. Star a tool to pin it to the top.">
      <div className="relative mb-5 max-w-xl">
        <Search size={17} className="absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-400" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tools…" className={cn(inputCls, 'h-11 pl-10 shadow-(--shadow-card)')} />
      </div>

      {!q && screenAllowed('supplies') && (
        <motion.button initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} whileHover={{ y: -2 }} whileTap={{ scale: 0.99 }} onClick={() => go('supplies')} className="relative mb-5 flex w-full items-center gap-4 overflow-hidden rounded-3xl bg-gradient-to-br from-brand-600 to-brand-900 p-5 text-left text-white shadow-(--shadow-lift)">
          <span className="pointer-events-none absolute -top-10 -right-6 size-44 rounded-full bg-white/10" />
          <span className="pointer-events-none absolute -bottom-16 right-24 size-36 rounded-full bg-saffron-400/20 blur-xl" />
          <span className="relative grid size-14 shrink-0 place-items-center rounded-2xl bg-white/15 ring-1 ring-white/20"><PackageOpen size={28} /></span>
          <span className="relative min-w-0 flex-1">
            <span className="flex items-center gap-2 text-lg font-extrabold">Order supplies <Badge tone="amber" className="!text-[9px]">NEW</Badge></span>
            <span className="block text-sm text-white/75">Takeaway boxes, thermal paper, printers and kitchen essentials, delivered to your outlet.</span>
          </span>
          <span className="relative hidden items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-brand-800 sm:flex">Shop now <ArrowRight size={16} /></span>
        </motion.button>
      )}

      <AnimatePresence>
        {pinned.length > 0 && (
          <motion.section initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mb-5">
            <h2 className="mb-2 flex items-center gap-1.5 text-sm font-bold text-ink-500"><Star size={14} className="fill-saffron-400 text-saffron-400" /> Pinned</h2>
            <motion.div layout className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              <AnimatePresence mode="popLayout">{pinned.map((t, i) => tile(t, i))}</AnimatePresence>
            </motion.div>
          </motion.section>
        )}
      </AnimatePresence>

      {groups.map((g) => {
        const ts = g.tools.filter(match).map((t) => ({ ...t, color: g.color }))
        if (!ts.length) return null
        return (
          <section key={g.name} className="mb-5">
            <h2 className="mb-2 text-sm font-bold text-ink-500">{g.name}</h2>
            <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">{ts.map((t, i) => tile(t, i))}</div>
          </section>
        )
      })}

      {(!q || 'integrations'.includes(q.toLowerCase())) && (
        <section className="mb-5">
          <h2 className="mb-2 flex items-center gap-1.5 text-sm font-bold text-ink-500"><Plug size={14} /> Integrations</h2>
          <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
            {ints.map((x, i) => (
              <motion.button key={x.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }} whileHover={{ y: -2 }} onClick={() => (['swiggy', 'zomato', 'ondc'].includes(x.id) ? go('channels') : go('settings', 'integrations'))} className="card flex items-center gap-3 p-3.5 text-left">
                <span className="grid size-10 place-items-center rounded-xl bg-brand-900 text-sm font-extrabold text-brand-200">{x.name[0]}</span>
                <span className="flex-1">
                  <span className="block text-[13.5px] font-bold">{x.name}</span>
                  <span className={cn('text-xs font-semibold', x.enabled ? 'text-brand-600' : 'text-ink-400')}>{x.enabled ? 'Keys saved' : 'Not connected'}</span>
                </span>
                <span className="text-xs font-semibold text-brand-600">{x.enabled ? 'Edit' : 'Set up'}</span>
              </motion.button>
            ))}
          </div>
        </section>
      )}

      <section className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <span className="grid size-11 place-items-center rounded-xl bg-ink-900 text-white"><Database size={20} /></span>
        <div className="flex-1">
          <div className="font-bold">Backup & data</div>
          <div className="text-xs text-ink-500">Everything is saved in the local database on this terminal. Download a backup or restore one from Settings.</div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => go('settings', 'data')}><Download size={15} /> Backup</Button>
          <Button onClick={() => go('settings', 'data')}><Upload size={15} /> Restore</Button>
        </div>
      </section>

      <Modal open={!!open} onClose={() => setOpen(null)} title={open?.name ?? ''}>
        {open && (
          <div className="text-center">
            <span className="mx-auto grid size-16 place-items-center rounded-2xl bg-brand-50 text-brand-600"><open.icon size={28} /></span>
            <p className="mt-3 text-sm text-ink-600">{open.desc}.</p>
            <p className="mt-2 rounded-xl bg-ink-50 p-3 text-xs text-ink-500">This tool's full screen is scheduled in the build plan. The menu entry, search and pinning work today.</p>
            <Button tone="primary" className="mt-4 w-full" onClick={() => setOpen(null)}>Got it</Button>
          </div>
        )}
      </Modal>
    </Page>
  )
}
