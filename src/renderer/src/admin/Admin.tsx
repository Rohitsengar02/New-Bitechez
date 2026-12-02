import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import {
  LayoutDashboard, Store, Building2, Layers, CreditCard, MessageCircle, Users, ScrollText, Settings as Cog, LogOut, MoreHorizontal, Loader2, ShieldCheck, X,
  TrendingUp, KeyRound, Package, FolderTree, Truck, HeartHandshake, Rocket, Wrench, ShieldAlert, Repeat, Share2, HardDrive, Headset, Globe, MapPinned
} from 'lucide-react'
import { Logo } from '@/components/Shell'
import { Button, Field, inputCls, softSpring, spring } from '@/components/ui'
import { cn } from '@/lib/format'
import { api, ApiError } from '@/lib/api'
import { useAdmin, aapi, Notice, adminGo, Loading } from './kit'
import Overview from './Overview'
import { RestaurantList, RestaurantDetail } from './Restaurants'
import { Outlets, UsersPage, Audit } from './Lists'
import Plans from './Plans'
import Payments from './Payments'
import WhatsApp from './WhatsApp'
import SettingsPage from './Settings'
import ContactPage from './Contact'
import Websites from './Websites'
import { StoreProducts, StoreCategories, StoreOrders } from './Store'
import { RevenuePage, EngagementPage, PaymentAccountPage } from './Insights'
import { UpdatesPage, MaintenancePage, SecurityPage, SubscriptionsPage, ReferralsPage, StoragePage } from './Control'

// The Field sales page brings the map library, so it loads only when opened.
const FieldPage = lazy(() => import('./Field'))

// BiteChez admin panel at #/admin/<page>/<id>. Sidebar on desktop, bottom bar plus a "More" sheet on phones.

type PageKey =
  | 'overview' | 'revenue' | 'restaurants' | 'outlets' | 'users' | 'plans' | 'payments' | 'gateway'
  | 'store' | 'store-categories' | 'store-orders' | 'engagement' | 'whatsapp' | 'audit' | 'settings'
  | 'subscriptions' | 'updates' | 'maintenance' | 'security' | 'referrals' | 'storage' | 'contact' | 'websites' | 'field'
type NavItem = { key: PageKey; label: string; icon: typeof Store; mobile?: boolean }
const SECTIONS: { title: string; items: NavItem[] }[] = [
  { title: 'Dashboard', items: [
    { key: 'overview', label: 'Overview', icon: LayoutDashboard, mobile: true },
    { key: 'revenue', label: 'Revenue', icon: TrendingUp }
  ] },
  { title: 'Management', items: [
    { key: 'restaurants', label: 'Restaurants', icon: Store, mobile: true },
    { key: 'outlets', label: 'Outlets', icon: Building2 },
    { key: 'users', label: 'Logins', icon: Users },
    { key: 'plans', label: 'Plans & pricing', icon: Layers, mobile: true }
  ] },
  { title: 'Billing', items: [
    { key: 'subscriptions', label: 'Subscriptions', icon: Repeat },
    { key: 'payments', label: 'Payments', icon: CreditCard },
    { key: 'gateway', label: 'Payment account', icon: KeyRound }
  ] },
  { title: 'E-commerce', items: [
    { key: 'store', label: 'Products', icon: Package, mobile: true },
    { key: 'store-categories', label: 'Categories', icon: FolderTree },
    { key: 'store-orders', label: 'Supply orders', icon: Truck }
  ] },
  { title: 'Growth', items: [
    { key: 'field', label: 'Field sales', icon: MapPinned },
    { key: 'websites', label: 'Websites', icon: Globe },
    { key: 'engagement', label: 'Guests & apps', icon: HeartHandshake },
    { key: 'referrals', label: 'Referrals', icon: Share2 },
    { key: 'whatsapp', label: 'WhatsApp', icon: MessageCircle },
    { key: 'contact', label: 'Contact & help', icon: Headset }
  ] },
  { title: 'System', items: [
    { key: 'security', label: 'Security center', icon: ShieldAlert },
    { key: 'maintenance', label: 'Maintenance', icon: Wrench },
    { key: 'updates', label: 'App updates', icon: Rocket },
    { key: 'storage', label: 'Media storage', icon: HardDrive },
    { key: 'audit', label: 'Activity log', icon: ScrollText },
    { key: 'settings', label: 'Settings', icon: Cog }
  ] }
]
const NAV: NavItem[] = SECTIONS.flatMap((s) => s.items)

function useAdminRoute() {
  const read = () => {
    const [, , page, id] = location.hash.replace(/^#\/?/, '#/').split(/[/?]/)
    return { page: (NAV.some((n) => n.key === page) ? page : 'overview') as PageKey, id: id || undefined }
  }
  const [r, setR] = useState(read)
  useEffect(() => {
    const on = () => setR(read())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return r
}

export default function Admin() {
  const session = useAdmin((s) => s.session)
  useEffect(() => {
    document.title = 'BiteChez Admin'
  }, [])
  // Re-check the session on open (a revoked token signs out).
  useEffect(() => {
    if (session) aapi('GET', '/me').catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  if (!session) return <AdminLogin />
  return <Shell />
}

function Shell() {
  const { page, id } = useAdminRoute()
  const session = useAdmin((s) => s.session)!
  const [more, setMore] = useState(false)
  const signOut = async () => {
    await aapi('POST', '/auth/logout').catch(() => {})
    useAdmin.getState().setSession(null)
  }
  let body: ReactNode
  if (page === 'overview') body = <Overview />
  else if (page === 'restaurants') body = id ? <RestaurantDetail id={id} /> : <RestaurantList />
  else if (page === 'outlets') body = <Outlets />
  else if (page === 'plans') body = <Plans />
  else if (page === 'payments') body = <Payments />
  else if (page === 'revenue') body = <RevenuePage />
  else if (page === 'gateway') body = <PaymentAccountPage />
  else if (page === 'store') body = <StoreProducts />
  else if (page === 'store-categories') body = <StoreCategories />
  else if (page === 'store-orders') body = <StoreOrders />
  else if (page === 'engagement') body = <EngagementPage />
  else if (page === 'whatsapp') body = <WhatsApp />
  else if (page === 'users') body = <UsersPage />
  else if (page === 'audit') body = <Audit />
  else if (page === 'subscriptions') body = <SubscriptionsPage />
  else if (page === 'updates') body = <UpdatesPage />
  else if (page === 'maintenance') body = <MaintenancePage />
  else if (page === 'security') body = <SecurityPage />
  else if (page === 'referrals') body = <ReferralsPage />
  else if (page === 'storage') body = <StoragePage />
  else if (page === 'contact') body = <ContactPage />
  else if (page === 'websites') body = <Websites />
  else if (page === 'field') body = <Suspense fallback={<Loading />}><FieldPage /></Suspense>
  else body = <SettingsPage />

  return (
    <div className="flex h-dvh bg-ink-50/60 text-ink-900">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-ink-100 bg-white lg:flex">
        <div className="flex items-center gap-2 px-5 pt-5 pb-4">
          <Logo />
          <span className="ml-auto rounded-md bg-ink-900 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-white">ADMIN</span>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 pb-3">
          {SECTIONS.map((sec) => (
            <div key={sec.title} className="mt-3 first:mt-0">
              <div className="px-3 pb-1 text-[10px] font-bold tracking-[0.12em] text-ink-400 uppercase">{sec.title}</div>
              <div className="space-y-0.5">
                {sec.items.map((n) => {
                  const on = n.key === page
                  return (
                    <button key={n.key} onClick={() => adminGo(n.key)} className={cn('relative flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold transition-colors', on ? 'text-brand-700' : 'text-ink-500 hover:bg-ink-50 hover:text-ink-900')}>
                      {on && <motion.span layoutId="admin-nav" transition={spring} className="absolute inset-0 rounded-xl bg-brand-50 ring-1 ring-brand-100" />}
                      <n.icon size={17} className="relative" />
                      <span className="relative">{n.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </nav>
        <div className="m-3 rounded-2xl bg-ink-50 p-3">
          <div className="flex items-center gap-2">
            <ShieldCheck size={16} className="text-brand-600" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-bold">{session.admin.name}</div>
              <div className="truncate text-[11px] text-ink-400"><span className="capitalize">{session.admin.role}</span> · {session.admin.email}</div>
            </div>
          </div>
          <button onClick={signOut} className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg py-1.5 text-xs font-bold text-ink-500 ring-1 ring-ink-200 hover:bg-white">
            <LogOut size={14} /> Sign out
          </button>
        </div>
      </aside>

      <main className="min-w-0 flex-1 overflow-y-auto">
        <div className="sticky top-0 z-30 flex items-center gap-2 border-b border-ink-100 bg-white/90 px-4 py-3 backdrop-blur lg:hidden">
          <Logo compact />
          <span className="font-extrabold tracking-tight">Admin</span>
          <span className="ml-auto truncate text-xs text-ink-400">{session.admin.name}</span>
        </div>
        <AnimatePresence mode="wait">
          <motion.div key={page + (id ?? '')} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }} className="mx-auto max-w-7xl px-4 pt-5 pb-28 sm:px-6 lg:px-8 lg:pt-7 lg:pb-10">
            {body}
          </motion.div>
        </AnimatePresence>
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-ink-100 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        <div className="grid grid-cols-5">
          {NAV.filter((n) => n.mobile).map((n) => {
            const on = n.key === page
            return (
              <button key={n.key} onClick={() => adminGo(n.key)} className={cn('relative flex flex-col items-center gap-0.5 py-2.5 text-[10px] font-bold', on ? 'text-brand-600' : 'text-ink-400')}>
                {on && <motion.span layoutId="admin-tab" transition={spring} className="absolute top-0 h-0.5 w-8 rounded-full bg-brand-500" />}
                <n.icon size={20} />
                {n.label.split(' ')[0]}
              </button>
            )
          })}
          <button onClick={() => setMore(true)} className={cn('flex flex-col items-center gap-0.5 py-2.5 text-[10px] font-bold', !NAV.find((n) => n.key === page)?.mobile ? 'text-brand-600' : 'text-ink-400')}>
            <MoreHorizontal size={20} /> More
          </button>
        </div>
      </nav>

      <AnimatePresence>
        {more && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-ink-900/40" onClick={() => setMore(false)} />
            <motion.div initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={softSpring} className="absolute inset-x-0 bottom-0 rounded-t-3xl bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
              <div className="mb-3 flex items-center justify-between">
                <div className="font-bold">More</div>
                <button onClick={() => setMore(false)} aria-label="Close" className="grid size-8 place-items-center rounded-lg text-ink-500"><X size={18} /></button>
              </div>
              <div className="max-h-[70dvh] space-y-4 overflow-y-auto">
                {SECTIONS.map((sec) => {
                  const items = sec.items.filter((n) => !n.mobile)
                  if (!items.length) return null
                  return (
                    <div key={sec.title}>
                      <div className="mb-1.5 text-[10px] font-bold tracking-[0.12em] text-ink-400 uppercase">{sec.title}</div>
                      <div className="grid grid-cols-3 gap-2">
                        {items.map((n) => (
                          <button key={n.key} onClick={() => (adminGo(n.key), setMore(false))} className={cn('flex flex-col items-center gap-1.5 rounded-2xl p-3 text-center text-xs font-bold ring-1', n.key === page ? 'bg-brand-50 text-brand-700 ring-brand-100' : 'text-ink-600 ring-ink-100')}>
                            <n.icon size={20} /> {n.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )
                })}
                <button onClick={signOut} className="flex w-full items-center justify-center gap-2 rounded-2xl p-3 text-xs font-bold text-rose-600 ring-1 ring-rose-100">
                  <LogOut size={18} /> Sign out
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      <Notice />
    </div>
  )
}

function AdminLogin() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setErr('')
    try {
      const r = await api<{ token: string; expiresAt: string | number; admin: any }>('POST', '/api/admin/auth/login', { body: { email: email.trim(), password } })
      useAdmin.getState().setSession({ token: r.token, admin: r.admin, expiresAt: new Date(r.expiresAt).getTime() })
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Could not sign in')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="grid min-h-dvh place-items-center bg-gradient-to-br from-brand-50 via-white to-saffron-50 px-4">
      <motion.form initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={softSpring} onSubmit={submit} className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-xl ring-1 ring-ink-100">
        <div className="flex items-center justify-between">
          <Logo />
          <span className="rounded-md bg-ink-900 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-white">ADMIN</span>
        </div>
        <p className="mt-5 text-sm text-ink-500">Sign in to manage restaurants, plans, payments and WhatsApp.</p>
        <div className="mt-5 space-y-3">
          <Field label="Email">
            <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
          </Field>
          <Field label="Password">
            <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} />
          </Field>
        </div>
        {err && <div className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{err}</div>}
        <Button tone="primary" size="lg" type="submit" disabled={busy} className="mt-5 w-full">
          {busy ? <Loader2 size={18} className="animate-spin" /> : 'Sign in'}
        </Button>
      </motion.form>
    </div>
  )
}
