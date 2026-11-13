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
import { ApprovalModal, PrintArea } from '@/components/Global'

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
  staff: Staff
}

if (typeof window !== 'undefined') (window as unknown as { __go: (s: ScreenId) => void }).__go = (s) => usePos.getState().go(s)

export default function App() {
  const screen = usePos((s) => s.screen)
  // Keep-alive: once a screen has been opened it stays mounted and is only hidden,
  // so switching back is instant and keeps scroll position and cart.
  const [visited, setVisited] = useState<ScreenId[]>([screen])
  useEffect(() => setVisited((v) => (v.includes(screen) ? v : [...v, screen])), [screen])

  useEffect(() => usePos.getState().refreshSync(), [])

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
