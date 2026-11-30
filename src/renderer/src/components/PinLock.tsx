import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Delete, LogOut, LogIn, MonitorSmartphone, Clock3, ShieldCheck } from 'lucide-react'
import { useAccount } from '@/store/account'
import { useDirectory, checkPin, hashPin } from '@/store/directory'
import { usePos } from '@/store/pos'
import { useOps, localDay } from '@/store/ops'
import { staff } from '@/data/seed'
import { isDesktop } from '@/lib/platform'
import { cn } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { spring, softSpring, Avatar } from './ui'
import { Logo } from './Shell'

type Mode = 'open' | 'clock'

// Wrong PINs: after 5 in a row the pad waits 30 seconds, then doubles each time.
const lockout = { fails: 0, until: 0 }

/**
 * The staff lock screen. Shown every time the app opens (unless the owner turned that off in
 * Staff › Access), after the idle time in Settings, and when someone taps the lock. Each person picks
 * themselves and types their own 4-digit PIN. "Clock in/out" records attendance without opening the POS.
 */
export function PinLock() {
  const { locked, unlock, staffId, toast, log } = usePos()
  const now = useNow(1000)
  const [who, setWho] = useState<string | null>(null)
  const [pin, setPin] = useState('')
  const [first, setFirst] = useState('')
  const [shake, setShake] = useState(0)
  const [mode, setMode] = useState<Mode>('open')
  const [wait, setWait] = useState(0)
  const [askOut, setAskOut] = useState(false)
  const account = useAccount((s) => s.current())
  const demo = useAccount((s) => s.demo)
  const logout = useAccount((s) => s.logout)
  const dir = useDirectory((s) => s.staff)
  const attendance = useOps((s) => s.attendance)
  const policy = useOps((s) => s.hrPolicy)
  const team = useMemo(() => (account ? dir.filter((m) => m.active && !m.suspended) : staff), [account, dir])
  const member = account && who ? dir.find((m) => m.id === who) : undefined
  const person = team.find((m) => m.id === who)
  // The owner on a new device (or after a reset) picks a PIN here; the account login already proved who they are.
  const settingPin = !!account && !!member && !member.pinHash && member.role === 'Owner'
  const onDuty = (id: string) => attendance.some((a) => a.staffId === id && !a.out)

  // Start on the person who used this counter last, so a quick re-lock is one PIN away.
  useEffect(() => {
    if (!locked) return
    setPin('')
    setFirst('')
    setMode('open')
    setAskOut(false)
    setWho(team.length === 1 ? team[0].id : team.some((m) => m.id === staffId) && window.innerWidth >= 768 ? staffId : null)
  }, [locked]) // eslint-disable-line react-hooks/exhaustive-deps

  // The lock screen stays put: nothing behind it scrolls while it is showing.
  useEffect(() => {
    if (!locked) return
    const el = document.documentElement
    const prev = [el.style.overflow, document.body.style.overflow, document.body.style.overscrollBehavior]
    el.style.overflow = 'hidden'
    document.body.style.overflow = 'hidden'
    document.body.style.overscrollBehavior = 'none'
    return () => {
      el.style.overflow = prev[0]
      document.body.style.overflow = prev[1]
      document.body.style.overscrollBehavior = prev[2]
    }
  }, [locked])

  useEffect(() => {
    if (!wait) return
    const t = setInterval(() => setWait(Math.max(0, Math.ceil((lockout.until - Date.now()) / 1000))), 500)
    return () => clearInterval(t)
  }, [wait])

  const busy = useRef(false)
  useEffect(() => {
    if (pin.length < 4 || !who || busy.current) return
    if (Date.now() < lockout.until) return (setPin(''), setWait(Math.ceil((lockout.until - Date.now()) / 1000)))
    let alive = true
    const fail = () => {
      setShake((x) => x + 1)
      setTimeout(() => setPin(''), 300)
    }
    busy.current = true
    void (async () => {
      try {
        if (settingPin && member) {
          if (!first) {
            if (/^(\d)\1{3}$/.test(pin) || pin === '1234') return fail()
            setFirst(pin)
            setPin('')
            return
          }
          if (pin !== first) return (setFirst(''), fail())
          useDirectory.getState().upsert({ ...member, pinHash: await hashPin(useDirectory.getState().salt, member.id, pin) })
          setFirst('')
          return done()
        }
        const ok = await checkPin(who, pin, !account)
        if (!alive) return
        if (!ok) {
          lockout.fails += 1
          if (lockout.fails >= 5) {
            lockout.until = Date.now() + 30000 * 2 ** (lockout.fails - 5)
            setWait(Math.ceil((lockout.until - Date.now()) / 1000))
            log('PIN locked out', `${lockout.fails} wrong PINs for ${person?.name ?? who}`, person?.name ?? 'Unknown')
          }
          return fail()
        }
        lockout.fails = 0
        done()
      } finally {
        busy.current = false
      }
    })()
    return () => {
      alive = false
    }
  }, [pin]) // eslint-disable-line react-hooks/exhaustive-deps

  const done = () => {
    if (!who) return
    const name = person?.name ?? ''
    const ops = useOps.getState()
    if (mode === 'clock') {
      const isIn = onDuty(who)
      if (isIn) ops.clockOut(who)
      else ops.clockIn(who)
      log(isIn ? 'Clock out' : 'Clock in', name, name)
      toast({ title: `${name.split(' ')[0]} clocked ${isIn ? 'out' : 'in'}`, body: new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }), tone: 'success' })
      setPin('')
      setWho(null)
      setMode('open')
      return
    }
    if (policy.clockOnUnlock && !ops.attendance.some((a) => a.staffId === who && a.date === localDay())) {
      ops.clockIn(who)
      log('Clock in', `${name} (first unlock today)`, name)
    }
    setTimeout(() => (unlock(who), setPin('')), 160)
  }

  useEffect(() => {
    if (!locked) return
    const k = (e: KeyboardEvent) => {
      if (askOut && e.key === 'Escape') return setAskOut(false)
      if (!who || askOut) return
      if (/^\d$/.test(e.key)) setPin((p) => (p.length < 4 ? p + e.key : p))
      if (e.key === 'Backspace') setPin((p) => p.slice(0, -1))
      if (e.key === 'Escape' && team.length > 1) (setWho(null), setPin(''))
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [locked, who, team.length, askOut])

  const signOut = () => {
    setAskOut(false)
    void logout()
    location.hash = account || isDesktop ? '/login' : '/'
  }
  const canSignOut = !!account || demo

  const press = (k: string) => setPin((p) => (k === 'del' ? p.slice(0, -1) : p.length < 4 ? p + k : p))
  const restaurant = account?.restaurant.name ?? 'BiteChez'
  const date = new Date(now)
  const hint = wait
    ? `Too many wrong PINs. Try again in ${wait}s`
    : settingPin
      ? first ? 'Enter the same PIN again to confirm' : 'Choose a 4-digit PIN for this counter'
      : mode === 'clock'
        ? who && onDuty(who) ? 'Enter your PIN to clock out' : 'Enter your PIN to clock in'
        : account ? 'Enter your 4-digit PIN' : 'Enter your 4-digit PIN · demo PIN 1234'

  const picker = (
    <div className="min-w-0">
      <div className="mb-3 flex items-center justify-between">
        <div className="text-[15px] font-extrabold">Who's working?</div>
        <span className="text-[11px] font-semibold text-ink-400">{team.filter((m) => onDuty(m.id)).length} on duty</span>
      </div>
      <div className="scroll-thin grid max-h-[46dvh] grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-4 md:max-h-[420px] md:grid-cols-3">
        {team.map((s, i) => (
          <motion.button
            key={s.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: Math.min(i, 12) * 0.025 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => (setWho(s.id), setPin(''), setFirst(''))}
            className={cn('relative flex flex-col items-center gap-1.5 rounded-2xl p-2.5 text-center ring-1 transition', who === s.id ? 'bg-brand-50 ring-2 ring-brand-400' : 'ring-ink-100 hover:bg-ink-50')}
          >
            <span className="relative">
              <Avatar name={s.name} className="size-12 text-sm" />
              {onDuty(s.id) && <span className="absolute -right-0.5 -bottom-0.5 size-3.5 rounded-full bg-brand-500 ring-2 ring-white" />}
            </span>
            <span className="w-full truncate text-[12px] font-bold">{s.name.split(' ')[0]}</span>
            <span className="-mt-1 text-[10px] text-ink-400">{s.role}</span>
          </motion.button>
        ))}
      </div>
    </div>
  )

  const pad = person && (
    <div className="mx-auto w-full max-w-[300px]">
      <div className="mb-4 flex items-center gap-3">
        {team.length > 1 && (
          <button onClick={() => (setWho(null), setPin(''))} className="grid size-9 place-items-center rounded-xl text-ink-500 hover:bg-ink-100 md:hidden" aria-label="Back">
            <ArrowLeft size={18} />
          </button>
        )}
        <Avatar name={person.name} className="size-12 text-sm" />
        <div className="min-w-0">
          <div className="truncate font-extrabold">{person.name}</div>
          <div className="text-xs text-ink-400">{person.role}{onDuty(person.id) ? ' · on duty' : ''}</div>
        </div>
      </div>
      {!settingPin && (
        <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-ink-50 p-1 ring-1 ring-ink-100">
          {([['open', MonitorSmartphone, 'Open POS'], ['clock', Clock3, onDuty(person.id) ? 'Clock out' : 'Clock in']] as const).map(([m, I, l]) => (
            <button key={m} onClick={() => (setMode(m), setPin(''))} className={cn('relative flex h-9 items-center justify-center gap-1.5 rounded-lg text-[12.5px] font-bold transition-colors', mode === m ? 'text-brand-800' : 'text-ink-500')}>
              {mode === m && <motion.span layoutId="lock-mode" transition={spring} className="absolute inset-0 rounded-lg bg-white shadow-sm ring-1 ring-ink-100" />}
              <I size={14} className="relative" /> <span className="relative">{l}</span>
            </button>
          ))}
        </div>
      )}
      <motion.div key={shake} animate={shake ? { x: [0, -10, 10, -8, 8, 0] } : {}} transition={{ duration: 0.35 }} className="mb-4 flex justify-center gap-3">
        {[0, 1, 2, 3].map((i) => (
          <motion.span key={i} animate={{ scale: pin.length > i ? 1.15 : 1 }} transition={spring} className={cn('size-3.5 rounded-full transition-colors', pin.length > i ? 'bg-brand-500' : 'bg-ink-200')} />
        ))}
      </motion.div>
      <div className="grid grid-cols-3 gap-2">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((k) =>
          k === '' ? (
            <span key="blank" />
          ) : (
            <motion.button key={k} disabled={!!wait} whileTap={{ scale: 0.9 }} transition={spring} onClick={() => press(k)} className="grid h-14 place-items-center rounded-2xl bg-ink-50 text-xl font-bold text-ink-800 transition-colors hover:bg-ink-100 disabled:opacity-40" aria-label={k === 'del' ? 'Delete' : k}>
              {k === 'del' ? <Delete size={20} /> : k}
            </motion.button>
          )
        )}
      </div>
      <p className={cn('mt-3 text-center text-xs', wait ? 'font-semibold text-rose-600' : 'text-ink-400')}>{hint}</p>
    </div>
  )

  return (
    <AnimatePresence>
      {locked && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, scale: 1.02 }} transition={{ duration: 0.25 }} className="fixed inset-0 z-[70] flex h-dvh touch-none flex-col items-center justify-center overflow-hidden overscroll-none bg-gradient-to-br from-brand-700 via-brand-800 to-ink-900 p-4">
          <div className="pointer-events-none absolute -top-40 -left-40 size-[480px] rounded-full bg-brand-400/30 blur-3xl" />
          <div className="pointer-events-none absolute -right-32 -bottom-32 size-[420px] rounded-full bg-saffron-400/20 blur-3xl" />
          <div className="relative mb-4 text-center text-white [@media(max-height:620px)]:hidden">
            <div className="text-4xl font-extrabold tracking-tight tabular md:text-5xl">{date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</div>
            <div className="mt-1 text-sm font-medium text-white/70">{date.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })} · {restaurant}</div>
          </div>
          <motion.div initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={softSpring} className="relative w-full max-w-[400px] touch-auto rounded-[28px] bg-white/95 p-5 shadow-2xl backdrop-blur md:max-w-[760px] md:p-6">
            <div className="mb-4 flex items-center justify-between">
              <Logo />
              <div className="flex items-center gap-2">
                <span className="hidden items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-1 text-[11px] font-bold text-brand-700 sm:flex"><ShieldCheck size={13} /> Locked</span>
                {canSignOut && (
                  <button onClick={() => setAskOut(true)} className="flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-bold text-rose-600 ring-1 ring-rose-200 transition-colors hover:bg-rose-50">
                    <LogOut size={14} /> {account ? 'Log out' : 'Leave demo'}
                  </button>
                )}
              </div>
            </div>
            <div className="md:grid md:grid-cols-[1.25fr_1fr] md:gap-6">
              <div className={cn(person && 'hidden md:block')}>{picker}</div>
              <div className={cn('md:border-l md:border-ink-100 md:pl-6', !person && 'hidden md:grid md:place-items-center')}>
                {pad ?? (
                  <div className="text-center text-ink-400">
                    <LogIn size={28} className="mx-auto mb-2 text-ink-300" />
                    <div className="text-sm font-semibold">Tap your name to sign in</div>
                    <div className="mt-1 text-xs">Then type your 4-digit PIN</div>
                  </div>
                )}
              </div>
            </div>
            <AnimatePresence>
              {askOut && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 z-10 grid place-items-center rounded-[28px] bg-white/90 p-5 backdrop-blur-sm">
                  <motion.div initial={{ y: 12, scale: 0.97 }} animate={{ y: 0, scale: 1 }} transition={spring} className="w-full max-w-[320px] rounded-2xl bg-white p-5 text-center shadow-xl ring-1 ring-ink-100">
                    <span className="mx-auto mb-3 grid size-11 place-items-center rounded-full bg-rose-50 text-rose-600"><LogOut size={20} /></span>
                    <div className="font-extrabold">{account ? `Log out of ${restaurant}?` : 'Leave the demo?'}</div>
                    <p className="mt-1 text-xs text-ink-500">{account ? 'This counter goes back to the login page. Bills not yet synced are uploaded first.' : 'You will go back to the start page.'}</p>
                    <div className="mt-4 grid grid-cols-2 gap-2">
                      <button onClick={() => setAskOut(false)} className="h-10 rounded-xl text-sm font-bold text-ink-700 ring-1 ring-ink-200 hover:bg-ink-50">Cancel</button>
                      <button onClick={signOut} className="h-10 rounded-xl bg-rose-600 text-sm font-bold text-white hover:bg-rose-700">Log out</button>
                    </div>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/**
 * Locks the counter when the app opens (unless turned off) and after the idle time set in Settings.
 * The kitchen display never auto-locks, so chefs can keep watching tickets.
 */
export function useLockGuards() {
  useEffect(() => {
    const atOpen = () => {
      const p = useOps.getState().hrPolicy
      const st = usePos.getState()
      if (!p.lockOnOpen && st.locked && staff.some((x) => x.id === st.staffId)) st.unlock(st.staffId)
    }
    if (useOps.persist.hasHydrated()) atOpen()
    const offHydrate = useOps.persist.onFinishHydration(atOpen)

    let last = Date.now()
    const touch = () => (last = Date.now())
    const evs = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const
    for (const e of evs) window.addEventListener(e, touch, { passive: true })
    const t = setInterval(() => {
      const mins = useOps.getState().prefs.autoLockMins
      const st = usePos.getState()
      if (!mins || st.locked || st.screen === 'kitchen') return
      if (Date.now() - last > mins * 60000) st.lock()
    }, 15000)
    return () => {
      offHydrate()
      clearInterval(t)
      for (const e of evs) window.removeEventListener(e, touch)
    }
  }, [])
}
