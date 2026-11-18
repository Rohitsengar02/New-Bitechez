import { StrictMode, Suspense, lazy, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'motion/react'
import './styles.css'
import { isApp, isLite } from '@/lib/platform'
import { useAccount, useAccountReady } from '@/store/account'
import { goTo } from '@/lib/route'
import { MaintenanceGate } from '@/components/ControlCenter'

if (isLite) document.documentElement.classList.add('lite')

const App = lazy(() => import('./App'))
const QrApp = lazy(() => import('./qr/QrApp'))
const Landing = lazy(() => import('./site/Landing'))
const Login = lazy(() => import('./site/Auth').then((m) => ({ default: m.Login })))
const Register = lazy(() => import('./site/Auth').then((m) => ({ default: m.Register })))
const Admin = lazy(() => import('./admin/Admin'))

// Hash routes so the same build works on Vercel, the LAN QR server and inside Electron.
//   #/            landing page (web only)
//   #/login       sign in          #/register   create a restaurant account
//   #/app         the POS (needs a session or the live demo)
//   #/qr/T4       guest QR ordering for a table (?o=<outlet> for internet ordering)
//   #/admin       BiteChez admin panel (platform owner)
function useHash() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const on = () => (setHash(location.hash), window.scrollTo(0, 0))
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return hash
}

function Splash() {
  return (
    <div className="grid h-dvh place-items-center bg-white">
      <div className="size-10 animate-spin rounded-full border-[3px] border-brand-100 border-t-brand-500" />
    </div>
  )
}

function Root() {
  const hash = useHash()
  const hydrated = useAccountReady()
  const sessionId = useAccount((s) => s.sessionId)
  const demo = useAccount((s) => s.demo)
  const qrTable = hash.match(/^#\/qr\/([A-Z]{1,2}\d{1,3})/)?.[1]
  if (qrTable) return <MaintenanceGate kind="qr" outlet={new URLSearchParams(hash.split('?')[1] ?? '').get('o') ?? undefined}><QrApp table={qrTable} /></MaintenanceGate>
  const route = hash.replace(/^#\/?/, '').split(/[/?]/)[0]
  if (route === 'admin') return <Admin />
  if (!hydrated) return <Splash />

  // The desktop and Android apps are the counter itself: no marketing page. They open the POS once signed in.
  if (isApp) {
    if (sessionId || demo) return <App />
    return <MaintenanceGate kind="pos">{route === 'register' ? <Register /> : <Login />}</MaintenanceGate>
  }

  if (route === 'login') return <MaintenanceGate kind="pos"><Login /></MaintenanceGate>
  if (route === 'register') return <MaintenanceGate kind="pos"><Register /></MaintenanceGate>
  if (route === 'app') {
    if (sessionId || demo) return <App />
    goTo('/login')
    return <Splash />
  }
  return <MaintenanceGate kind="website"><Landing /></MaintenanceGate>
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion={isLite ? 'always' : 'user'}>
      <Suspense fallback={<Splash />}>
        <Root />
      </Suspense>
    </MotionConfig>
  </StrictMode>
)
