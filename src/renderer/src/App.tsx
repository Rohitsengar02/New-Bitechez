import { useEffect, useState, type ComponentType } from 'react'
import { motion } from 'motion/react'
import { usePos, type ScreenId } from '@/store/pos'
import { nav } from '@/components/nav'
import { Header, NavTabs, BottomBar, CommandPalette, Toasts, PinLock } from '@/components/Shell'
import Dashboard from '@/screens/Dashboard'
import Pos from '@/screens/Pos'
import Tables from '@/screens/Tables'
import Kitchen from '@/screens/Kitchen'
import Orders from '@/screens/Orders'
import Requests from '@/screens/Requests'
import Customers from '@/screens/Customers'
import MenuScreen from '@/screens/Menu'
import Printers from '@/screens/Printers'
import Shifts from '@/screens/Shifts'
import Tools from '@/screens/Tools'
import Audit from '@/screens/Audit'
import Staff from '@/screens/Staff'
import Inventory from '@/screens/Inventory'
import Reports from '@/screens/Reports'
import Marketing from '@/screens/Marketing'
import Attendance from '@/screens/Attendance'
import Drawer from '@/screens/Drawer'
import Settings from '@/screens/Settings'
import Ai from '@/screens/Ai'
import { ApprovalModal, PrintArea } from '@/components/Global'
import { listenQr, publishStatus, publishMenu, type QrStage } from '@/lib/qr'
import { startAutomations } from '@/store/automations'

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
  attendance: Attendance,
  drawer: Drawer,
  settings: Settings,
  ai: Ai
}

if (typeof window !== 'undefined') (window as unknown as { __go: (s: ScreenId) => void }).__go = (s) => usePos.getState().go(s)

export default function App() {
  const screen = usePos((s) => s.screen)
  // Keep-alive: once a screen has been opened it stays mounted and is only hidden,
  // so switching back is instant and keeps scroll position and cart.
  const [visited, setVisited] = useState<ScreenId[]>([screen])
  useEffect(() => setVisited((v) => (v.includes(screen) ? v : [...v, screen])), [screen])

  useEffect(() => usePos.getState().refreshSync(), [])

  // QR ordering: receive guest orders/requests and publish live order stages back to their phones.
  useEffect(() => {
    const off = listenQr((e) => usePos.getState().receiveQr(e))
    const push = (s: ReturnType<typeof usePos.getState>) => {
      const map: Record<string, QrStage> = {}
      const refs = new Set(s.kots.filter((k) => k.qrRef).map((k) => k.qrRef!))
      for (const ref of refs) {
        const ks = s.kots.filter((k) => k.qrRef === ref)
        const order = s.orders.find((o) => o.id === ks[0].orderId)
        map[ref] = order?.status === 'paid' ? 'paid' : ks.every((k) => k.status === 'served') ? 'served' : ks.every((k) => k.status === 'ready' || k.status === 'served') ? 'ready' : ks.some((k) => k.status !== 'new') ? 'preparing' : 'received'
      }
      publishStatus(map)
    }
    push(usePos.getState())
    publishMenu(usePos.getState().menu)
    const unsub = usePos.subscribe((s, prev) => {
      if (s.kots !== prev.kots || s.orders !== prev.orders) push(s)
      if (s.menu !== prev.menu) publishMenu(s.menu)
    })
    const stopAuto = startAutomations()
    return () => (off(), unsub(), stopAuto())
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
    <div className="flex h-dvh flex-col overflow-x-hidden">
      <Header />
      <NavTabs />
      <main className="relative min-h-0 flex-1">
        {visited.map((id) => {
          const S = screens[id]
          const active = id === screen
          return (
            <motion.section
              key={id}
              initial={false}
              animate={active ? { opacity: 1, y: 0 } : { opacity: 0, y: 6 }}
              transition={{ duration: active ? 0.22 : 0, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0"
              style={{ visibility: active ? 'visible' : 'hidden', pointerEvents: active ? 'auto' : 'none' }}
              aria-hidden={!active}
            >
              <S />
            </motion.section>
          )
        })}
      </main>
      <BottomBar />
      <CommandPalette />
      <Toasts />
      <PinLock />
      <ApprovalModal />
      <PrintArea />
    </div>
  )
}
