import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Rocket, Sparkles, Wrench, Clock, Download, Loader2, ShieldAlert, Megaphone, RotateCcw, CheckCircle2, AlertTriangle, X } from 'lucide-react'
import { api, apiBase } from '@/lib/api'
import { desktop, isDesktop, type UpdateState } from '@/lib/platform'
import { useAccount } from '@/store/account'
import { cn } from '@/lib/format'
import { Button, spring } from './ui'

// What the BiteChez admin controls from the control center, as the restaurant sees it:
// the desktop update popup, maintenance and security banners, and the maintenance screen.

export type PublicStatus = {
  maintenance: { active: boolean; scope: { website: boolean; pos: boolean; mobile: boolean; qr: boolean }; upcoming: string | null; title: string; message: string; reason: string; endsAt: string | null; startsAt: string | null; emergency: boolean }
  announcement: { on: boolean; level: 'info' | 'warning' | 'critical'; text: string } | null
  kill: { reason: string } | null
}

const when = (d: string | null) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '')

/** Polls the public status every two minutes. */
export function usePublicStatus(q: { restaurant?: string; outlet?: string } = {}) {
  const [s, setS] = useState<PublicStatus | null>(null)
  useEffect(() => {
    let stop = false
    const p = new URLSearchParams()
    if (q.restaurant) p.set('restaurant', q.restaurant)
    if (q.outlet) p.set('outlet', q.outlet)
    const run = () => api<PublicStatus>('GET', `/api/public/status?${p}`, { timeoutMs: 8000 }).then((r) => !stop && setS(r)).catch(() => {})
    void run()
    const t = setInterval(run, 120_000)
    return () => ((stop = true), clearInterval(t))
  }, [q.restaurant, q.outlet])
  return s
}

/** The full "We'll Be Back Soon!" page, for the website, sign-in and guest QR pages. */
export function MaintenanceScreen({ status, onAdmin }: { status: PublicStatus['maintenance']; onAdmin?: () => void }) {
  return (
    <div className="fixed inset-0 z-[200] grid place-items-center overflow-y-auto bg-gradient-to-b from-brand-50 via-white to-saffron-50/40 p-6">
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={spring} className="w-full max-w-md text-center">
        <motion.div animate={{ rotate: [0, -14, 12, 0] }} transition={{ repeat: Infinity, duration: 2.8, ease: 'easeInOut' }} className="mx-auto grid size-20 place-items-center rounded-[1.75rem] bg-white text-brand-500 shadow-xl ring-1 ring-brand-100">
          <Wrench size={34} />
        </motion.div>
        <h1 className="mt-6 text-3xl font-extrabold tracking-tight text-ink-900">{status.title || "We'll Be Back Soon!"}</h1>
        <p className="mx-auto mt-3 max-w-sm text-ink-600">{status.message}</p>
        {status.endsAt && (
          <div className="mx-auto mt-5 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-bold text-brand-700 shadow-sm ring-1 ring-brand-100">
            <Clock size={15} /> Expected back {when(status.endsAt)}
          </div>
        )}
        <div className="mx-auto mt-6 h-1.5 w-40 overflow-hidden rounded-full bg-brand-100">
          <motion.div className="h-full w-1/3 rounded-full bg-brand-500" animate={{ x: ['-100%', '300%'] }} transition={{ repeat: Infinity, duration: 1.6, ease: 'easeInOut' }} />
        </div>
        <p className="mt-6 text-xs text-ink-400">Counters already signed in keep billing. Everything syncs when we are back.</p>
        {onAdmin && <button onClick={onAdmin} className="mt-3 text-xs font-bold text-ink-400 underline">BiteChez admin</button>}
      </motion.div>
    </div>
  )
}

/** Shows the maintenance page instead of the website, sign-in or guest QR page while BiteChez is paused. */
export function MaintenanceGate({ kind, outlet, children }: { kind: 'website' | 'pos' | 'qr'; outlet?: string; children: React.ReactNode }) {
  const s = usePublicStatus({ outlet })
  if (s?.kill) {
    return <MaintenanceScreen status={{ ...s.maintenance, title: "We'll Be Back Soon!", message: s.kill.reason || 'BiteChez is offline for urgent maintenance. Counters keep billing offline.', endsAt: null }} onAdmin={kind === 'qr' ? undefined : () => (location.hash = '/admin')} />
  }
  if (s?.maintenance.active && s.maintenance.scope[kind]) return <MaintenanceScreen status={s.maintenance} onAdmin={kind === 'qr' ? undefined : () => (location.hash = '/admin')} />
  return <>{children}</>
}

/** Thin banners in the POS: maintenance (for counters that stay signed in), security notices and the kill switch. */
export function ControlBanner() {
  const a = useAccount((s) => s.account)
  const s = usePublicStatus({ restaurant: a?.id })
  const [hidden, setHidden] = useState('')
  if (!a || !s) return null
  const m = s.maintenance
  let key = ''
  let node: React.ReactNode = null
  let tone = ''
  if (s.kill) (key = `k${s.kill.reason}`), (tone = 'bg-rose-600 text-white'), (node = <><ShieldAlert size={14} /> BiteChez cloud is paused: {s.kill.reason || 'emergency maintenance'}. Billing keeps working offline.</>)
  else if (m.active && (m.scope.pos || m.scope.mobile)) (key = `m${m.title}`), (tone = 'bg-saffron-400 text-ink-900'), (node = <><Wrench size={14} /> {m.title} {m.message} {m.endsAt ? `Back by ${when(m.endsAt)}.` : ''} Keep billing, it syncs later.</>)
  else if (m.upcoming) (key = `u${m.upcoming}`), (tone = 'bg-brand-900 text-white'), (node = <><Clock size={14} /> Scheduled maintenance on {when(m.upcoming)}{m.endsAt ? ` until ${when(m.endsAt)}` : ''}. Billing keeps working.</>)
  else if (s.announcement?.text) (key = `a${s.announcement.text}`), (tone = s.announcement.level === 'critical' ? 'bg-rose-600 text-white' : s.announcement.level === 'warning' ? 'bg-saffron-400 text-ink-900' : 'bg-brand-900 text-white'), (node = <><Megaphone size={14} /> {s.announcement.text}</>)
  if (!node || hidden === key) return null
  return (
    <div className={cn('relative flex shrink-0 items-center justify-center gap-1.5 px-8 py-1.5 text-center text-xs font-semibold', tone)}>
      {node}
      {!s.kill && <button onClick={() => setHidden(key)} className="absolute right-2 grid size-6 place-items-center rounded-full opacity-70 hover:opacity-100" aria-label="Hide"><X size={13} /></button>}
    </div>
  )
}

// ---------------------------------------------------------------- desktop update popup

type Offer = { available: boolean; rollback?: boolean; version?: string; title?: string; notes?: string; features?: string[]; fixes?: string[]; bytes?: number; mandatory?: boolean; enforceAt?: string | null; forced?: boolean }
const SNOOZE = 'bitechez-update-snooze'
const mb = (b = 0) => (b ? `${(b / 1024 / 1024).toFixed(b > 100 * 1024 * 1024 ? 0 : 1)} MB` : '')
/** Rough time on a typical shop connection (about 1.5 MB/s) plus a minute to install. */
const eta = (b = 0) => {
  const m = Math.max(1, Math.round(b / (1.5 * 1024 * 1024) / 60) + 1)
  return `about ${m} minute${m === 1 ? '' : 's'}`
}

export function UpdatePopup() {
  const a = useAccount((s) => s.account)
  const [offer, setOffer] = useState<Offer | null>(null)
  const [u, setU] = useState<UpdateState | null>(null)
  const [open, setOpen] = useState(false)
  const [installing, setInstalling] = useState(false)
  const reported = useRef('')
  const info = useRef<{ version: string; platform: string } | null>(null)
  const outlet = a?.outlets[0]?.id

  // Status goes back to BiteChez so the admin sees who is up to date and who failed.
  const report = (st: string, target?: string, error?: string) => {
    const key = `${st}|${target}|${error}`
    if (!a || !info.current || reported.current === key) return
    reported.current = key
    void import('@/lib/cloud').then(({ deviceId, cloudOutletId }) =>
      api('POST', '/api/desktop/report', { token: a.token, body: { deviceId: deviceId(), name: a.restaurant.name.slice(0, 60), platform: info.current!.platform, version: info.current!.version, outletId: cloudOutletId() || outlet, status: st, target, error } }).catch(() => {})
    )
  }

  useEffect(() => {
    if (!isDesktop || !desktop || !a) return
    let stop = false
    const off = desktop.onUpdate((x) => {
      setU(x)
      if (x.status === 'downloading' || x.status === 'ready') report(x.status, x.version)
      else if (x.status === 'error') report('failed', offer?.version, x.error)
    })
    const check = async () => {
      try {
        const d = await desktop!.info()
        info.current = { version: d.version, platform: d.platform }
        setU(d.update)
        const { cloudOutletId } = await import('@/lib/cloud')
        const o = cloudOutletId() || outlet
        const r = await api<Offer>('GET', `/api/desktop/update?version=${encodeURIComponent(d.version)}${o ? `&outlet=${o}` : ''}`, { timeoutMs: 10_000 })
        if (stop) return
        if (!r.available) return void report('none')
        setOffer(r)
        // Download in the background from the BiteChez feed while the counter keeps billing.
        if (o && desktop!.setUpdateFeed) await desktop!.setUpdateFeed(`${apiBase() || location.origin}/api/desktop/feed/${o}/`).catch(() => {})
        if (d.packaged && d.update.status !== 'downloading' && d.update.status !== 'ready') void desktop!.checkUpdate().then((x) => !stop && setU(x))
        let snooze: { v: string; until: number } | null = null
        try {
          snooze = JSON.parse(localStorage.getItem(SNOOZE) ?? 'null')
        } catch {
          /* ignore */
        }
        if (r.forced || !snooze || snooze.v !== r.version || snooze.until < Date.now()) setOpen(true)
      } catch {
        /* offline: try again later */
      }
    }
    const t0 = setTimeout(check, 8000)
    const t = setInterval(check, 30 * 60_000)
    return () => ((stop = true), off(), clearTimeout(t0), clearInterval(t))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a?.token])

  if (!offer || !isDesktop) return null
  const forced = !!offer.forced
  const ready = u?.status === 'ready' && (!u.version || u.version === offer.version)
  const downloading = u?.status === 'downloading'
  const failed = u?.status === 'error'
  const later = () => {
    try {
      localStorage.setItem(SNOOZE, JSON.stringify({ v: offer.version, until: Date.now() + 4 * 3600_000 }))
    } catch {
      /* ignore */
    }
    setOpen(false)
  }
  const now = async () => {
    if (!ready) {
      void desktop?.checkUpdate().then(setU)
      return
    }
    setInstalling(true)
    report('installing', offer.version)
    const ok = await desktop?.installUpdate().catch(() => false)
    if (ok === false) setInstalling(false)
  }
  return (
    <AnimatePresence>
      {open && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[150] grid place-items-center bg-ink-900/40 p-4 backdrop-blur-sm" onClick={() => !forced && later()}>
          <motion.div initial={{ opacity: 0, y: 24, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12 }} transition={spring} onClick={(e) => e.stopPropagation()} className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl">
            <div className="relative bg-gradient-to-br from-brand-500 to-brand-700 px-6 pt-6 pb-5 text-white">
              <motion.div initial={{ y: 8, rotate: -8 }} animate={{ y: [0, -4, 0], rotate: 0 }} transition={{ y: { repeat: Infinity, duration: 2.4 } }} className="grid size-12 place-items-center rounded-2xl bg-white/15 ring-1 ring-white/30">
                {offer.rollback ? <RotateCcw size={24} /> : <Rocket size={24} />}
              </motion.div>
              <div className="mt-3 text-xs font-bold tracking-wider text-white/70 uppercase">BiteChez POS Update</div>
              <div className="text-2xl font-extrabold">Version {offer.version}</div>
              <div className="mt-0.5 text-sm text-white/85">{offer.rollback ? 'BiteChez is moving counters back to a stable version.' : offer.title}</div>
              {forced && <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-saffron-400 px-2.5 py-1 text-[11px] font-extrabold text-ink-900"><AlertTriangle size={12} /> Required update</div>}
              {!forced && offer.mandatory && offer.enforceAt && <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-bold">Required from {when(offer.enforceAt)}</div>}
            </div>
            <div className="max-h-[45vh] overflow-y-auto px-6 py-4">
              {!!offer.features?.length && (
                <>
                  <div className="text-xs font-bold tracking-wide text-ink-400 uppercase">What's new</div>
                  <ul className="mt-2 space-y-1.5">{offer.features.map((f, i) => <motion.li key={f} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.04 }} className="flex gap-2 text-sm text-ink-700"><Sparkles size={15} className="mt-0.5 shrink-0 text-brand-500" />{f}</motion.li>)}</ul>
                </>
              )}
              {!!offer.fixes?.length && (
                <>
                  <div className="mt-4 text-xs font-bold tracking-wide text-ink-400 uppercase">Fixes</div>
                  <ul className="mt-2 space-y-1.5">{offer.fixes.map((f) => <li key={f} className="flex gap-2 text-sm text-ink-700"><CheckCircle2 size={15} className="mt-0.5 shrink-0 text-saffron-500" />{f}</li>)}</ul>
                </>
              )}
              {offer.notes && <p className="mt-4 text-sm whitespace-pre-line text-ink-600">{offer.notes}</p>}
              <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 rounded-2xl bg-ink-50 px-3 py-2.5 text-xs text-ink-600">
                {!!offer.bytes && <span><b>{mb(offer.bytes)}</b> download</span>}
                <span>Takes <b>{eta(offer.bytes)}</b></span>
                <span>Your data is backed up first</span>
              </div>
              {(downloading || ready || failed) && (
                <div className="mt-3">
                  <div className="flex justify-between text-xs font-semibold text-ink-600"><span>{ready ? 'Downloaded and checked' : failed ? 'Download failed' : 'Downloading in the background'}</span>{downloading && <span>{u?.percent ?? 0}%</span>}</div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-ink-100"><motion.div className={cn('h-full rounded-full', failed ? 'bg-saffron-400' : 'bg-brand-500')} animate={{ width: `${ready ? 100 : failed ? 100 : u?.percent ?? 0}%` }} /></div>
                  {failed && <div className="mt-1 text-xs text-ink-500">{u?.error} Tap Update Now to try again.</div>}
                </div>
              )}
            </div>
            <div className="flex gap-2 border-t border-ink-100 px-6 py-4">
              {!forced && <Button className="flex-1" onClick={later}>Remind Me Later</Button>}
              <Button className="flex-1" tone="primary" disabled={installing || (downloading && !ready)} onClick={() => void now()}>
                {installing ? <><Loader2 size={16} className="animate-spin" /> Restarting…</> : downloading ? <><Loader2 size={16} className="animate-spin" /> {u?.percent ?? 0}%</> : <><Download size={16} /> Update Now</>}
              </Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
