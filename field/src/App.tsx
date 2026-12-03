import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { Home as HomeIcon, ListChecks, Map as MapIcon, Users, Menu } from 'lucide-react'
import { Capacitor } from '@capacitor/core'
import { App as CapApp } from '@capacitor/app'
import { api, type Agent } from './lib/api'
import { useApp, type Route } from './lib/store'
import { startTracking } from './lib/geo'
import { listenWidgetTaps, syncWidgets } from './lib/widgets'
import { Toast, cn, spring } from './components/ui'
import { AuthScreen, PendingScreen } from './screens/Auth'
import Home from './screens/Home'
import { VisitsScreen, VisitDetail } from './screens/Visits'
import VisitForm from './screens/VisitForm'
import MapScreen, { MemberMap } from './screens/MapScreen'
import Team from './screens/Team'
import More, { WhatsAppScreen, SettingsScreen, BroadcastScreen, WidgetsScreen } from './screens/More'
import { NearbyScreen, LeaderboardScreen } from './screens/Insights'

export default function App() {
  const session = useApp((s) => s.session)
  const [status, setStatus] = useState<Agent['status'] | null>(session?.agent.status ?? null)

  const check = async () => {
    const r = await api<{ agent: Agent }>('GET', '/me').catch(() => null)
    const s = useApp.getState().session
    if (r && s) {
      useApp.getState().setSession({ ...s, agent: r.agent })
      setStatus(r.agent.status)
    }
  }
  useEffect(() => {
    setStatus(session?.agent.status ?? null)
    if (session) void check()
  }, [session?.token])

  const active = !!session && status === 'active'
  useEffect(() => {
    if (!active) return
    void startTracking()
    void useApp.getState().flush()
    const online = () => void useApp.getState().flush()
    window.addEventListener('online', online)
    const sub = CapApp.addListener('resume', () => (void startTracking(), void useApp.getState().flush(), useApp.getState().refresh()))
    // Home-screen widgets: open the screen a widget asked for, and keep their numbers fresh.
    const stopTaps = listenWidgetTaps()
    void syncWidgets(true)
    const unsub = useApp.subscribe((s, p) => void (s.bump !== p.bump && syncWidgets(true)))
    const tick = setInterval(() => void syncWidgets(), 5 * 60_000)
    return () => {
      window.removeEventListener('online', online)
      void sub.then((s) => s.remove())
      stopTaps()
      unsub()
      clearInterval(tick)
    }
  }, [active])

  // Android back button: go back inside the app, leave it from the home tab.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    const sub = CapApp.addListener('backButton', () => {
      if (!useApp.getState().back()) void CapApp.minimizeApp()
    })
    return () => void sub.then((s) => s.remove())
  }, [])

  if (!session) return <><AuthScreen /><Toast /></>
  if (status !== 'active') return <PendingScreen agent={{ ...session.agent, status: status ?? 'pending' }} onCheck={check} />
  return <Shell />
}

const TAB_ITEMS = [
  { name: 'home', label: 'Home', icon: HomeIcon },
  { name: 'visits', label: 'Visits', icon: ListChecks },
  { name: 'map', label: 'Map', icon: MapIcon },
  { name: 'team', label: 'Team', icon: Users, admin: true },
  { name: 'more', label: 'More', icon: Menu }
] as const

function screen(r: Route) {
  switch (r.name) {
    case 'home': return <Home />
    case 'visits': return <VisitsScreen filter={r.filter} />
    case 'map': return <MapScreen />
    case 'team': return <Team />
    case 'more': return <More />
    case 'new': return <VisitForm />
    case 'edit': return <VisitForm visit={r.visit} />
    case 'visit': return <VisitDetail id={r.id} />
    case 'member': return <MemberMap id={r.id} title={r.title} />
    case 'whatsapp': return <WhatsAppScreen />
    case 'settings': return <SettingsScreen />
    case 'broadcast': return <BroadcastScreen />
    case 'nearby': return <NearbyScreen />
    case 'leaderboard': return <LeaderboardScreen />
    case 'widgets': return <WidgetsScreen />
  }
}

function Shell() {
  const { stack, tab, session } = useApp()
  const admin = session!.agent.role === 'admin'
  const top = stack[stack.length - 1]
  const root = stack[0]
  const pushed = stack.length > 1
  const tabs = TAB_ITEMS.filter((t) => !('admin' in t) || admin)
  const key = `${stack.length}:${top.name}:${'id' in top ? top.id : ''}`
  return (
    <div className="relative min-h-full">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.main
          key={key}
          initial={pushed ? { x: '30%', opacity: 0 } : { opacity: 0, y: 6 }}
          animate={{ x: 0, y: 0, opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ type: 'spring', stiffness: 420, damping: 40, opacity: { duration: 0.15 } }}
          className="min-h-dvh bg-ink-50"
        >
          {screen(top)}
        </motion.main>
      </AnimatePresence>
      {!pushed && (
        <nav className="pb-safe fixed inset-x-0 bottom-0 z-[600] border-t border-ink-100 bg-white/95 backdrop-blur">
          <div className={cn('grid h-16', tabs.length === 5 ? 'grid-cols-5' : 'grid-cols-4')}>
            {tabs.map((t) => {
              const on = root.name === t.name
              return (
                <button key={t.name} onClick={() => tab({ name: t.name } as Route)} className={cn('relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold', on ? 'text-brand-600' : 'text-ink-400')}>
                  {on && <motion.span layoutId="tab-pill" transition={spring} className="absolute top-1.5 h-8 w-14 rounded-full bg-brand-50" />}
                  <t.icon size={21} className="relative" strokeWidth={on ? 2.5 : 2} />
                  <span className="relative">{t.label}</span>
                </button>
              )
            })}
          </div>
        </nav>
      )}
      <Toast />
    </div>
  )
}
