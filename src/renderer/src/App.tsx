import { Activity, Suspense, lazy, useEffect, useState, type ComponentType } from 'react'
import { useDirectory } from '@/store/directory'
import { usePos, setConfirmPolicy, type ScreenId } from '@/store/pos'
import { nav } from '@/components/nav'
import { Header, NavTabs, BottomBar, CommandPalette, Toasts } from '@/components/Shell'
import { PinLock, useLockGuards } from '@/components/PinLock'
import { screenAllowed, useModulesVersion } from '@/lib/modules'
import { PlanLocked } from '@/components/PlanLocked'
import Dashboard from '@/screens/Dashboard'
import Pos from '@/screens/Pos'

const Tables = lazy(() => import('@/screens/Tables'))
const Subscription = lazy(() => import('@/screens/Subscription'))
const Payments = lazy(() => import('@/screens/Payments'))
const Outlets = lazy(() => import('@/screens/Outlets'))
const Games = lazy(() => import('@/screens/Games'))
const Supplies = lazy(() => import('@/screens/Supplies'))
const Channels = lazy(() => import('@/screens/Channels'))
const Media = lazy(() => import('@/screens/Media'))
const Kitchen = lazy(() => import('@/screens/Kitchen'))
const Orders = lazy(() => import('@/screens/Orders'))
const Requests = lazy(() => import('@/screens/Requests'))
const Customers = lazy(() => import('@/screens/Customers'))
const MenuScreen = lazy(() => import('@/screens/Menu'))
const Printers = lazy(() => import('@/screens/Printers'))
const Shifts = lazy(() => import('@/screens/Shifts'))
const Tools = lazy(() => import('@/screens/Tools'))
const Audit = lazy(() => import('@/screens/Audit'))
const Staff = lazy(() => import('@/screens/Staff'))
const Inventory = lazy(() => import('@/screens/Inventory'))
const Reports = lazy(() => import('@/screens/Reports'))
const Marketing = lazy(() => import('@/screens/Marketing'))
const Attendance = lazy(() => import('@/screens/Attendance'))
const Drawer = lazy(() => import('@/screens/Drawer'))
const Settings = lazy(() => import('@/screens/Settings'))
const Ai = lazy(() => import('@/screens/Ai'))
const KeyboardSettings = lazy(() => import('@/screens/KeyboardSettings'))
const ContactScreen = lazy(() => import('@/screens/Contact'))
const DownloadsScreen = lazy(() => import('@/screens/Downloads'))
const Website = lazy(() => import('@/screens/Website'))
import { ApprovalModal, PrintArea, AutoPrint } from '@/components/Global'
import { LiveAlerts } from '@/components/LiveAlerts'
import { IncomingOrders } from '@/components/IncomingOrders'
import { KitchenRing } from '@/components/KitchenRing'
import { startOnlineStatusSync } from '@/lib/onlineStatus'
import { useOps } from '@/store/ops'
import { ControlBanner, UpdatePopup } from '@/components/ControlCenter'
import { listenQr, publishStatus, publishMenu, type QrStage } from '@/lib/qr'
import { startAutomations } from '@/store/automations'
import { canSee } from '@/lib/roles'
import { isLite } from '@/lib/platform'
import { staff as staffList } from '@/data/seed'
import '@/store/directory'
import { useAccount } from '@/store/account'
import { AccountBanner, AccountGate } from '@/components/Cloud'
import { OnScreenKeyboard } from '@/components/OnScreenKeyboard'

// QR orders, and app orders when auto-accept is off, wait for Accept / Reject (components/IncomingOrders.tsx).
setConfirmPolicy(() => {
  const o = useOps.getState().outlet
  return { qr: o.confirmQr !== false, web: true, apps: !o.autoAcceptOnline }
})

const screens: Record<ScreenId, ComponentType> = {
  dashboard: Dashboard,
  pos: Pos,
  tables: Tables,
  kitchen: Kitchen,
  orders: Orders,
  requests: Requests,
  customers: Customers,
  menu: MenuScreen,
  printers: Printers,
  shifts: Shifts,
  tools: Tools,
  audit: Audit,
  staff: Staff,
  inventory: Inventory,
  reports: Reports,
  marketing: Marketing,
  keyboard: KeyboardSettings,
  contact: ContactScreen,
  downloads: DownloadsScreen,
  attendance: Attendance,
  drawer: Drawer,
  settings: Settings,
  ai: Ai,
  subscription: Subscription,
  payments: Payments,
  outlets: Outlets,
  games: Games,
  supplies: Supplies,
  media: Media,
  channels: Channels,
  website: Website
}

if (typeof window !== 'undefined') (window as unknown as { __go: (s: ScreenId) => void }).__go = (s) => usePos.getState().go(s)

export default function App() {
  const screen = usePos((s) => s.screen)
  const role = usePos((s) => staffList.find((x) => x.id === s.staffId) ?? ('Owner' as const))
  useDirectory((d) => d.staff) // re-check screens when someone's permissions change
  useModulesVersion() // and when the restaurant's plan changes
  // Low-power devices keep the POS and the last few opened screens instead of pre-building every one.
  const [recent, setRecent] = useState<ScreenId[]>([screen])
  useEffect(() => {
    if (isLite) setRecent((r) => (r[0] === screen ? r : [screen, ...r.filter((x) => x !== screen)].slice(0, 4)))
  }, [screen])

  useEffect(() => usePos.getState().refreshSync(), [])
  useLockGuards()

  // Signed-in restaurant: sync with the cloud. Live demo: the sample restaurant.
  useEffect(() => {
    const a = useAccount.getState().account
    if (a) void import('@/lib/cloud').then((m) => m.startCloud())
    const go = (e: Event) => {
      const [s, tab] = (e as CustomEvent<[ScreenId, string?]>).detail
      usePos.getState().go(s, tab)
    }
    const toast = (e: Event) => usePos.getState().toast({ title: (e as CustomEvent).detail.title, tone: (e as CustomEvent).detail.tone ?? 'info' })
    window.addEventListener('bitechez:go', go)
    window.addEventListener('bitechez:toast', toast)
    return () => (window.removeEventListener('bitechez:go', go), window.removeEventListener('bitechez:toast', toast))
  }, [])

  // QR ordering: receive guest orders/requests and publish live order stages back to their phones.
  useEffect(() => {
    const off = listenQr((e) => usePos.getState().receiveQr(e))
    const push = (s: ReturnType<typeof usePos.getState>) => {
      const map: Record<string, QrStage> = {}
      // Orders waiting for Accept / Reject, and the ones the team turned down.
      for (const x of s.incoming) if (x.kind === 'qr' && x.status !== 'accepted') map[x.id] = x.status === 'rejected' ? 'rejected' : 'waiting'
      const refs = new Set(s.kots.filter((k) => k.qrRef).map((k) => k.qrRef!))
      for (const ref of refs) {
        const ks = s.kots.filter((k) => k.qrRef === ref)
        const order = s.orders.find((o) => o.id === ks[0].orderId)
        map[ref] = order?.status === 'paid' ? 'paid' : ks.every((k) => k.status === 'served') ? 'served' : ks.every((k) => k.status === 'ready' || k.status === 'served') ? 'ready' : ks.some((k) => k.status !== 'new') ? 'preparing' : 'received'
      }
      publishStatus(map)
    }
    push(usePos.getState())
    // Guests on the LAN QR page get each item's category with it, so their menu shows the same sections.
    const menuForGuests = (s: ReturnType<typeof usePos.getState>) => s.menu.map((m) => ({ ...m, _cat: s.categories.find((c) => c.id === m.category) }))
    publishMenu(menuForGuests(usePos.getState()))
    const unsub = usePos.subscribe((s, prev) => {
      if (s.kots !== prev.kots || s.orders !== prev.orders || s.incoming !== prev.incoming) push(s)
      if (s.menu !== prev.menu || s.categories !== prev.categories) publishMenu(menuForGuests(s))
    })
    const stopAuto = startAutomations()
    const stopOnline = startOnlineStatusSync()
    return () => (off(), unsub(), stopAuto(), stopOnline())
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const st = usePos.getState()
      if (st.locked) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        st.setPalette(!st.paletteOpen)
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') {
        e.preventDefault()
        st.lock()
        return
      }
      // F9 and F10 belong to the POS (KOT and Pay), so these two use Alt.
      const alt = e.altKey && !e.ctrlKey && !e.metaKey ? ({ p: 'printers', k: 'keyboard' } as const)[e.key.toLowerCase() as 'p' | 'k'] : undefined
      if (alt) {
        e.preventDefault()
        st.go(alt)
        return
      }
      const n = nav.find((x) => x.key === e.key)
      if (n) {
        e.preventDefault()
        st.go(n.id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="flex h-dvh flex-col overflow-hidden select-none">
      <AccountBanner />
      <ControlBanner />
      <Header />
      <NavTabs />
      <main className="relative min-h-0 flex-1" style={{ marginBottom: 'var(--osk-h, 0px)' }}>
        {/* Every screen the role can open is pre-rendered in the background (React Activity), so a tap
            on any tab shows an already-built page. Hidden screens don't run timers or effects and only
            re-render at idle priority, so the visible one stays fast. */}
        {(Object.keys(screens) as ScreenId[]).filter((id) => id === screen || (isLite ? id === 'pos' || recent.includes(id) : canSee(role, id))).map((id) => {
          const S = screens[id]
          const active = id === screen
          return (
            <Activity key={id} mode={active ? 'visible' : 'hidden'}>
              <section className="screen-in absolute inset-0">
                <Suspense fallback={<div className="grid h-full place-items-center"><span className="size-8 animate-spin rounded-full border-3 border-brand-200 border-t-brand-500" /></div>}>
                  {screenAllowed(id) ? <S /> : <PlanLocked screen={id} />}
                </Suspense>
              </section>
            </Activity>
          )
        })}
      </main>
      <BottomBar />
      <CommandPalette />
      <Toasts />
      <LiveAlerts />
      <IncomingOrders />
      <KitchenRing />
      <UpdatePopup />
      <OnScreenKeyboard />
      <PinLock />
      <AccountGate />
      <ApprovalModal />
      <PrintArea />
      <AutoPrint />
    </div>
  )
}
