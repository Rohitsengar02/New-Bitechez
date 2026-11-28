import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowLeft, ArrowRight, Check, Eye, EyeOff, Phone, Mail, User, Lock, Store, MapPin, FileCheck2, Settings2, Crown, KeyRound, ShieldCheck,
  UtensilsCrossed, ShoppingBag, Bike, QrCode, Printer, ChefHat, MessageSquareText, PartyPopper, Info, Sparkles, IndianRupee, LogIn, CreditCard, X, BadgeCheck, Smartphone, Loader2
} from 'lucide-react'
import { cn } from '@/lib/format'
import { goTo } from '@/lib/route'
import { payForPlan, checkoutPlan, PaymentPending } from '@/components/Cloud'
import { TermPicker, PlanFeatures, StartChoice, useOneMonth } from '@/components/PlanTerms'
import { useAccount, usePlans, usePlansFailed, useTrialDays, useOnlinePayments, usePlanTerms, termPrice, valid, states, plans as fallbackPlans, passwordScore, errMsg, type Account, type RestaurantType, type Plan } from '@/store/account'
import { api, ApiError, needsServerAddress, setServerAddress, apiBase } from '@/lib/api'
import { BrandMark } from './brand'
import { sitePage } from '@/lib/site'

const ease = [0.22, 1, 0.36, 1] as const

// ---------------------------------------------------------------- shared bits

const inputBase = 'h-12 w-full rounded-xl bg-white px-3.5 text-[15px] text-ink-900 ring-1 ring-ink-200 outline-none transition placeholder:text-ink-300 focus:ring-2 focus:ring-brand-400 disabled:bg-ink-50 disabled:text-ink-400'

function Field({ label, hint, error, children, optional, group }: { label: string; hint?: string; error?: string | false; children: React.ReactNode; optional?: boolean; group?: boolean }) {
  // A <label> forwards clicks to its first button, so groups of buttons use a plain wrapper.
  const Tag = group ? 'div' : 'label'
  return (
    <Tag className="block" role={group ? 'group' : undefined} aria-label={group ? label : undefined}>
      <span className="mb-1.5 flex items-center gap-1.5 text-sm font-bold text-ink-700">
        {label} {optional && <span className="text-xs font-semibold text-ink-400">optional</span>}
      </span>
      {children}
      <AnimatePresence initial={false}>
        {error ? (
          <motion.span key="e" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-1.5 block text-xs font-semibold text-rose-500">{error}</motion.span>
        ) : hint ? (
          <span className="mt-1.5 block text-xs text-ink-400">{hint}</span>
        ) : null}
      </AnimatePresence>
    </Tag>
  )
}

function IconInput({ icon, className, ...rest }: React.InputHTMLAttributes<HTMLInputElement> & { icon: React.ReactNode }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-400">{icon}</span>
      <input {...rest} className={cn(inputBase, 'pl-10', className)} />
    </div>
  )
}

function PasswordInput({ value, onChange, placeholder, autoComplete }: { value: string; onChange: (v: string) => void; placeholder?: string; autoComplete?: string }) {
  const [show, setShow] = useState(false)
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-400"><Lock size={17} /></span>
      <input type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoComplete={autoComplete} className={cn(inputBase, 'pr-11 pl-10')} />
      <button type="button" onClick={() => setShow(!show)} className="absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-ink-400 hover:bg-ink-50" aria-label={show ? 'Hide password' : 'Show password'}>
        {show ? <EyeOff size={17} /> : <Eye size={17} />}
      </button>
    </div>
  )
}

function Strength({ value }: { value: string }) {
  const s = passwordScore(value)
  const label = ['Too short', 'Weak', 'Fair', 'Good', 'Strong', 'Very strong'][s]
  const color = s <= 1 ? 'bg-rose-400' : s === 2 ? 'bg-saffron-400' : 'bg-brand-500'
  if (!value) return null
  return (
    <div className="mt-2 flex items-center gap-2">
      <div className="flex flex-1 gap-1">
        {Array.from({ length: 5 }).map((_, i) => <motion.span key={i} animate={{ opacity: i < s ? 1 : 0.25 }} className={cn('h-1.5 flex-1 rounded-full', i < s ? color : 'bg-ink-200')} />)}
      </div>
      <span className="w-20 text-right text-xs font-semibold text-ink-500">{label}</span>
    </div>
  )
}

function Chip({ on, onClick, children, icon }: { on: boolean; onClick: () => void; children: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <motion.button type="button" whileTap={{ scale: 0.96 }} onClick={onClick} className={cn('flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-bold ring-1 transition', on ? 'bg-brand-50 text-brand-700 ring-brand-300' : 'bg-white text-ink-600 ring-ink-200 hover:ring-ink-300')}>
      {icon}
      {children}
      <AnimatePresence>{on && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}><Check size={15} /></motion.span>}</AnimatePresence>
    </motion.button>
  )
}

function Stepper({ value, onChange, min = 0, max = 999 }: { value: number; onChange: (n: number) => void; min?: number; max?: number }) {
  return (
    <div className="flex h-12 items-center rounded-xl bg-white ring-1 ring-ink-200">
      <button type="button" onClick={() => onChange(Math.max(min, value - 1))} className="grid h-full w-12 place-items-center text-xl font-bold text-ink-500 hover:text-brand-600">−</button>
      <input value={value} onChange={(e) => onChange(Math.min(max, Math.max(min, Number(e.target.value.replace(/\D/g, '')) || 0)))} inputMode="numeric" className="h-full min-w-0 flex-1 bg-transparent text-center text-base font-bold outline-none" />
      <button type="button" onClick={() => onChange(Math.min(max, value + 1))} className="grid h-full w-12 place-items-center text-xl font-bold text-ink-500 hover:text-brand-600">+</button>
    </div>
  )
}

function Primary({ children, disabled, onClick, type = 'button', loading }: { children: React.ReactNode; disabled?: boolean; onClick?: () => void; type?: 'button' | 'submit'; loading?: boolean }) {
  return (
    <motion.button type={type} whileTap={disabled ? undefined : { scale: 0.98 }} disabled={disabled || loading} onClick={onClick} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand-500 px-5 text-[15px] font-bold text-white shadow-(--shadow-glow) transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none">
      {loading ? <span className="size-5 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : children}
    </motion.button>
  )
}

/** Codes are sent on WhatsApp from the BiteChez number. `code` is set once a code is on its way. */
function useOtp() {
  const [code, setCode] = useState<string | null>(null)
  const [devCode, setDevCode] = useState<string | null>(null)
  const [left, setLeft] = useState(0)
  const [sending, setSending] = useState(false)
  useEffect(() => {
    if (left <= 0) return
    const t = setTimeout(() => setLeft(left - 1), 1000)
    return () => clearTimeout(t)
  }, [left])
  const send = async (mobile: string, purpose: 'signup' | 'login' | 'reset') => {
    setSending(true)
    try {
      const r = await useAccount.getState().sendOtp(mobile, purpose)
      setCode('sent')
      setDevCode(r.devCode ?? null)
      setLeft(30)
    } finally {
      setSending(false)
    }
  }
  return { code, devCode, left, sending, send, reset: () => (setCode(null), setDevCode(null)) }
}

function OtpBoxes({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const refs = useRef<(HTMLInputElement | null)[]>([])
  const digits = value.padEnd(6, ' ').split('').slice(0, 6)
  return (
    <div className="flex gap-2" onPaste={(e) => { const t = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6); if (t) (e.preventDefault(), onChange(t), refs.current[Math.min(5, t.length)]?.focus()) }}>
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => { refs.current[i] = el }}
          value={d.trim()}
          inputMode="numeric"
          maxLength={1}
          autoFocus={i === 0}
          aria-label={`Digit ${i + 1}`}
          onChange={(e) => {
            const c = e.target.value.replace(/\D/g, '').slice(-1)
            const arr = value.padEnd(6, ' ').split('')
            arr[i] = c || ' '
            onChange(arr.join('').trimEnd())
            if (c) refs.current[i + 1]?.focus()
          }}
          onKeyDown={(e) => e.key === 'Backspace' && !d.trim() && refs.current[i - 1]?.focus()}
          className="h-13 w-full min-w-0 rounded-xl bg-white text-center text-xl font-extrabold ring-1 ring-ink-200 outline-none focus:ring-2 focus:ring-brand-400"
        />
      ))}
    </div>
  )
}

function DemoSms({ code }: { code: string | null }) {
  return (
    <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className="flex items-start gap-2.5 rounded-xl bg-brand-50 p-3 text-xs text-brand-800 ring-1 ring-brand-100">
      <MessageSquareText size={16} className="mt-0.5 shrink-0" />
      {code ? (
        <span>Test server: your code is <b className="font-mono text-sm tracking-widest text-ink-900">{code}</b></span>
      ) : (
        <span>We sent a 6-digit code to this number on <b>WhatsApp</b>. It expires in 10 minutes.</span>
      )}
    </motion.div>
  )
}

/** Desktop app only: where the BiteChez server is, when the build does not have it built in. */
function ServerAddress() {
  const [need] = useState(needsServerAddress)
  const [v, setV] = useState(apiBase() || 'https://')
  const [saved, setSaved] = useState(false)
  if (!need) return null
  return (
    <div className="mt-4 rounded-xl bg-saffron-50 p-3 ring-1 ring-saffron-100">
      <div className="mb-1.5 text-xs font-bold text-saffron-600">Server address (once per computer)</div>
      <div className="flex gap-2">
        <input value={v} onChange={(e) => (setV(e.target.value), setSaved(false))} placeholder="https://pos.yourdomain.com" className={cn(inputBase, 'h-10 text-sm')} />
        <button type="button" onClick={() => (setServerAddress(v), setSaved(true))} className="h-10 shrink-0 rounded-xl bg-ink-900 px-3 text-sm font-bold text-white">{saved ? 'Saved' : 'Save'}</button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- layout

const sideCopy: Record<string, { title: string; body: string; points: string[] }> = {
  login: { title: 'Welcome back to the counter', body: 'Sign in to open your POS. Your bills, tables and stock are right where you left them.', points: ['Billing keeps working offline', 'Every action logged with staff name', 'Daily encrypted backups'] },
  register: { title: 'Your restaurant, set up in minutes', body: 'Tell us about your place once. BiteChez prints it on every bill, KOT and report.', points: ['{trial}-day free trial on paid plans', 'No card needed to start', 'GST and FSSAI ready bills'] }
}

function AuthLayout({ mode, children, aside }: { mode: 'login' | 'register'; children: React.ReactNode; aside?: React.ReactNode }) {
  const c = sideCopy[mode]
  const trialDays = useTrialDays()
  useEffect(() => {
    document.title = mode === 'login' ? 'Log in · BiteChez' : 'Create account · BiteChez'
  }, [mode])
  return (
    <div className="grid min-h-dvh bg-white lg:grid-cols-[minmax(380px,0.85fr)_1.15fr]">
      <aside className="relative hidden overflow-hidden bg-brand-900 p-10 text-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
        <motion.div animate={{ rotate: 360 }} transition={{ duration: 70, repeat: Infinity, ease: 'linear' }} className="pointer-events-none absolute -top-48 -right-48 size-[34rem] rounded-full border-[60px] border-brand-500/15" />
        <motion.div animate={{ scale: [1, 1.08, 1] }} transition={{ duration: 8, repeat: Infinity }} className="pointer-events-none absolute -bottom-32 -left-24 size-96 rounded-full bg-brand-500/20 blur-3xl" />
        <BrandMark light />
        <div className="relative mt-auto">
          {aside}
          <motion.h2 initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease }} className="mt-8 text-[34px] leading-tight font-extrabold tracking-tight">{c.title}</motion.h2>
          <p className="mt-3 max-w-md text-brand-100/80">{c.body}</p>
          <ul className="mt-6 space-y-2.5">
            {c.points.map((p, i) => (
              <motion.li key={p} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2 + i * 0.1 }} className="flex items-center gap-2.5 text-sm font-semibold">
                <span className="grid size-6 place-items-center rounded-full bg-brand-500/25 text-brand-300"><Check size={14} /></span>{p.replace('{trial}', String(trialDays))}
              </motion.li>
            ))}
          </ul>
        </div>
        <div className="relative mt-10 text-xs text-brand-100/50">© {new Date().getFullYear()} BiteChez</div>
      </aside>
      <main className="flex min-h-dvh flex-col">
        <div className="flex h-16 items-center justify-between px-5 sm:px-8">
          <div className="lg:hidden"><BrandMark /></div>
          <button onClick={() => goTo('/')} className="ml-auto flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-semibold text-ink-500 hover:bg-ink-50 hover:text-ink-800"><ArrowLeft size={16} /> Back to site</button>
        </div>
        <div className="flex flex-1 items-start justify-center px-5 pt-4 pb-12 sm:px-8 lg:items-center lg:pt-0">{children}</div>
      </main>
    </div>
  )
}

// ---------------------------------------------------------------- login

export function Login() {
  const [tab, setTab] = useState<'password' | 'otp' | 'forgot'>(location.hash.includes('forgot') ? 'forgot' : 'password')
  const account = useAccount()
  const trialDays = useTrialDays()
  const [id, setId] = useState('')
  const [pw, setPw] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const otp = useOtp()
  const [code, setCode] = useState('')
  const [newPw, setNewPw] = useState('')
  const [done, setDone] = useState(false)

  const idOk = valid.mobile(id.replace(/\D/g, '').slice(-10)) || valid.email(id)
  const switchTab = (t: typeof tab) => (setTab(t), setErr(''), otp.reset(), setCode(''), setDone(false))

  const mobile = id.replace(/\D/g, '').slice(-10)
  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setErr('')
    try {
      await fn()
    } catch (e) {
      if (e instanceof ApiError && e.code === 'must_reset') {
        // BiteChez asked this login to set a new password: go straight to the reset with a WhatsApp code.
        setTab('forgot')
        otp.reset()
        setErr('For your security, set a new password. Get a code on WhatsApp below.')
        return
      }
      setErr(e instanceof ApiError && e.code === 'no_account' ? 'No account with that mobile or email. Create one below.' : errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  const submitPassword = (e: React.FormEvent) => {
    e.preventDefault()
    void run(async () => {
      await account.login(id, pw)
      goTo('/app')
    })
  }
  const sendCode = () => {
    if (id.includes('@') || !valid.mobile(mobile)) return setErr('Enter your registered mobile number to get a code.')
    void run(() => otp.send(mobile, tab === 'forgot' ? 'reset' : 'login'))
  }
  const submitOtp = (e: React.FormEvent) => {
    e.preventDefault()
    void run(async () => {
      const t = await account.verifyOtp(mobile, 'login', code)
      await account.loginWithOtp(t)
      goTo('/app')
    })
  }
  const submitReset = (e: React.FormEvent) => {
    e.preventDefault()
    if (!valid.password(newPw)) return setErr('Use at least 8 characters with a letter and a number.')
    void run(async () => {
      const t = await account.verifyOtp(mobile, 'reset', code)
      await account.resetPassword(t, newPw)
      setDone(true)
    })
  }

  return (
    <AuthLayout mode="login">
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease }} className="w-full max-w-[420px]">
        <h1 className="text-3xl font-extrabold tracking-tight">{tab === 'forgot' ? 'Reset your password' : 'Log in'}</h1>
        <ServerAddress />
        <p className="mt-1.5 text-ink-500">{tab === 'forgot' ? "We'll send a code to your registered mobile." : 'Use the mobile number or email you signed up with.'}</p>

        {tab !== 'forgot' && (
          <div className="mt-6 grid grid-cols-2 rounded-xl bg-ink-50 p-1 ring-1 ring-ink-100">
            {(['password', 'otp'] as const).map((t) => (
              <button key={t} onClick={() => switchTab(t)} className={cn('relative h-10 rounded-lg text-sm font-bold transition-colors', tab === t ? 'text-ink-900' : 'text-ink-500')}>
                {tab === t && <motion.span layoutId="login-tab" className="absolute inset-0 rounded-lg bg-white shadow-(--shadow-card) ring-1 ring-ink-100" />}
                <span className="relative">{t === 'password' ? 'Password' : 'One-time code'}</span>
              </button>
            ))}
          </div>
        )}

        <AnimatePresence mode="wait">
          <motion.form key={tab + String(!!otp.code) + String(done)} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.22 }} onSubmit={tab === 'password' ? submitPassword : tab === 'otp' ? submitOtp : submitReset} className="mt-6 space-y-4">
            {done ? (
              <div className="rounded-2xl bg-brand-50 p-5 text-center ring-1 ring-brand-100">
                <span className="mx-auto grid size-12 place-items-center rounded-full bg-brand-500 text-white"><Check size={24} /></span>
                <div className="mt-3 font-extrabold">Password changed</div>
                <p className="mt-1 text-sm text-ink-500">Log in with your new password.</p>
                <div className="mt-4"><Primary onClick={() => switchTab('password')}>Back to log in</Primary></div>
              </div>
            ) : (
              <>
                <Field label="Mobile number or email">
                  <IconInput icon={id.includes('@') ? <Mail size={17} /> : <Phone size={17} />} value={id} onChange={(e) => (setId(e.target.value), setErr(''))} placeholder="98100 00000 or you@restaurant.in" autoComplete="username" autoFocus disabled={!!otp.code && tab !== 'password'} />
                </Field>
                {tab === 'password' && (
                  <Field label="Password">
                    <PasswordInput value={pw} onChange={(v) => (setPw(v), setErr(''))} autoComplete="current-password" />
                  </Field>
                )}
                {tab !== 'password' && otp.code && (
                  <>
                    <DemoSms code={otp.devCode} />
                    <Field group label="Enter the 6-digit code"><OtpBoxes value={code} onChange={(v) => (setCode(v), setErr(''))} /></Field>
                    <div className="text-right text-xs">
                      {otp.left > 0 ? <span className="text-ink-400">Resend in {otp.left}s</span> : <button type="button" onClick={sendCode} className="font-bold text-brand-600">Resend code</button>}
                    </div>
                    {tab === 'forgot' && (
                      <Field label="New password" hint="At least 8 characters with a letter and a number.">
                        <PasswordInput value={newPw} onChange={setNewPw} autoComplete="new-password" />
                        <Strength value={newPw} />
                      </Field>
                    )}
                  </>
                )}
                <AnimatePresence>{err && <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="rounded-xl bg-rose-50 px-3 py-2.5 text-sm font-semibold text-rose-600">{err}</motion.div>}</AnimatePresence>
                {tab === 'password' ? (
                  <>
                    <div className="flex justify-end"><button type="button" onClick={() => switchTab('forgot')} className="text-sm font-bold text-brand-600 hover:text-brand-700">Forgot password?</button></div>
                    <Primary type="submit" disabled={!idOk || !pw} loading={busy}><LogIn size={18} /> Log in</Primary>
                  </>
                ) : otp.code ? (
                  <Primary type="submit" disabled={code.length < 6 || (tab === 'forgot' && !newPw)} loading={busy}>{tab === 'forgot' ? 'Set new password' : 'Verify and log in'}</Primary>
                ) : (
                  <Primary onClick={sendCode} disabled={!idOk} loading={busy || otp.sending}>Send code <ArrowRight size={18} /></Primary>
                )}
                {tab === 'forgot' && <button type="button" onClick={() => switchTab('password')} className="w-full text-center text-sm font-bold text-ink-500 hover:text-ink-800">Back to log in</button>}
              </>
            )}
          </motion.form>
        </AnimatePresence>

        <div className="my-7 flex items-center gap-3 text-xs font-semibold text-ink-400"><span className="h-px flex-1 bg-ink-100" />New to BiteChez?<span className="h-px flex-1 bg-ink-100" /></div>
        <button onClick={() => goTo('/register')} className="h-12 w-full rounded-xl text-sm font-bold text-ink-800 ring-1 ring-ink-200 transition hover:bg-ink-50">Create account · {trialDays} days free</button>
      </motion.div>
    </AuthLayout>
  )
}

// ---------------------------------------------------------------- register

type Draft = {
  name: string; mobile: string; email: string; password: string; mobileVerified: boolean
  rName: string; rType: RestaurantType; cuisines: string[]; seats: number; address: string; city: string; state: string; pincode: string
  gstRegistered: boolean; gstin: string; gstScheme: 'Regular' | 'Composition'; legalName: string; fssai: string; pan: string; pricesIncludeTax: boolean
  services: string[]; aggregators: string[]; tables: number; outlets: number; billPrinter: boolean; kotPrinter: boolean
  plan: Plan; months: number
  pin: string; pin2: string; terms: boolean; marketing: boolean
}

const blank: Draft = {
  name: '', mobile: '', email: '', password: '', mobileVerified: false,
  rName: '', rType: 'Casual dining', cuisines: [], seats: 40, address: '', city: '', state: '', pincode: '',
  gstRegistered: true, gstin: '', gstScheme: 'Regular', legalName: '', fssai: '', pan: '', pricesIncludeTax: false,
  services: ['Dine In', 'Takeaway'], aggregators: [], tables: 12, outlets: 1, billPrinter: true, kotPrinter: true,
  plan: 'Growth', months: 12,
  pin: '', pin2: '', terms: false, marketing: true
}

const types: RestaurantType[] = ['Casual dining', 'Fine dining', 'Quick service', 'Cafe', 'Cloud kitchen', 'Bar & pub', 'Bakery & sweets', 'Food court']
const cuisineList = ['North Indian', 'South Indian', 'Chinese', 'Mughlai', 'Street food', 'Biryani', 'Continental', 'Italian', 'Cafe & bakery', 'Desserts', 'Beverages', 'Pure veg']
const steps = [
  { id: 'mobile', label: 'Verify mobile', icon: Smartphone },
  { id: 'account', label: 'Your account', icon: User },
  { id: 'restaurant', label: 'Restaurant', icon: Store },
  { id: 'tax', label: 'GST & licence', icon: FileCheck2 },
  { id: 'setup', label: 'How you serve', icon: Settings2 },
  { id: 'plan', label: 'Plan', icon: Crown },
  { id: 'security', label: 'POS PIN', icon: KeyRound }
] as const

const DRAFT_KEY = 'bitechez-signup-draft'
// Account created but its plan payment not finished yet (cancelled, failed, or the page reloaded mid-checkout).
const PENDING_KEY = 'bitechez-signup-pending'
const SIGNUP_CANCELLED = 'The payment was cancelled or did not go through, and no money was taken.'
const PLAN_STEP = steps.findIndex((s) => s.id === 'plan')
type AuthOk = Parameters<ReturnType<typeof useAccount.getState>['signedIn']>[0]
type Made = { r: AuthOk; pin: string }
const readMade = (): Made | null => {
  try {
    const m = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? 'null') as Made | null
    return m?.r?.token ? m : null
  } catch {
    return null
  }
}
const keepMade = (m: Made | null) => {
  try {
    if (m) sessionStorage.setItem(PENDING_KEY, JSON.stringify(m))
    else sessionStorage.removeItem(PENDING_KEY)
  } catch {
    /* private mode */
  }
}
const monthsTxt = (m: number) => (m === 1 ? '1 month' : `${m} months`)

// Drafts saved before plans were sold by length have no months: 12.
const d0Months = (d: Draft) => (typeof d.months === 'number' ? d.months : 12)

export function Register() {
  const live = usePlans()
  const failed = usePlansFailed()
  const trialDays = useTrialDays()
  // Plans and prices come straight from the admin panel. The built-in list only shows when the server cannot be reached.
  const plans = useMemo(() => (live ? live.map((p) => ({ id: p.id, name: p.name, price: p.price_monthly, yearly: p.price_yearly, tag: p.tag ?? undefined, blurb: p.blurb, features: p.features, limits: p.limits as { modules?: string[] } | undefined })) : failed ? fallbackPlans.map((p) => ({ ...p, id: p.id.toLowerCase(), name: p.id, limits: undefined as { modules?: string[] } | undefined })) : []), [live, failed])
  const terms = usePlanTerms()
  const [otpToken, setOtpToken] = useState('')
  const [otpOff, setOtpOff] = useState(false)
  const [serverErr, setServerErr] = useState('')
  const [codeErr, setCodeErr] = useState('')
  useEffect(() => {
    api<{ available: boolean }>('GET', '/api/auth/otp/available').then((r) => setOtpOff(!r.available)).catch(() => {})
  }, [])
  // Set once the account exists on the server but the payment for the picked plan was not completed.
  // The app is not signed in yet, so a cancelled payment never lands the owner on the dashboard.
  const [made, setMade] = useState<Made | null>(readMade)
  const [payNote, setPayNote] = useState('')
  const [step, setStep] = useState(() => (made ? PLAN_STEP : 0))
  const [dir, setDir] = useState(1)
  const [d, setD] = useState<Draft>(() => {
    const planParam = new URLSearchParams(location.hash.split('?')[1] ?? '').get('plan') as Plan | null
    let saved: Partial<Draft> = {}
    try {
      saved = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? '{}')
    } catch {
      /* private mode */
    }
    const startMonth = new URLSearchParams(location.hash.split('?')[1] ?? '').get('start') === 'month'
    return { ...blank, ...saved, password: '', pin: '', pin2: '', mobileVerified: false, ...(planParam ? { plan: planParam.toLowerCase() } : {}), ...(startMonth ? { months: 1 } : {}) }
  })
  const pickedPaid = (plans.find((p) => p.id === d.plan)?.price ?? 0) > 0
  const months = terms.months.includes(d0Months(d)) || (d0Months(d) === 1 && terms.oneMonth?.enabled) ? d0Months(d) : (terms.months[0] ?? 12)
  const [touched, setTouched] = useState(false)
  const [busy, setBusy] = useState(false)
  const payOnline = useOnlinePayments()
  const [payNow, setPayNow] = useState(true)
  // New restaurants choose: the free trial, or the one-month plan (paid now, once).
  const oneMonth = useOneMonth()
  const showStart = oneMonth && payOnline
  const pickStart = (v: 'trial' | 'month') => {
    if (v === 'month') {
      // A free plan has nothing to pay for: move to the first paid plan (the tagged one if there is one).
      const paid = plans.filter((p) => p.price > 0)
      const cur = plans.find((p) => p.id === d.plan)
      setD((x) => ({ ...x, months: 1, ...(cur && cur.price > 0 ? {} : { plan: (paid.find((p) => p.tag) ?? paid[0])?.id ?? x.plan }) }))
      setPayNow(true)
    } else {
      setD((x) => ({ ...x, months: terms.months[0] ?? 12 }))
      setPayNow(false)
    }
  }
  const [paid, setPaid] = useState<'paid' | 'skipped' | null>(null)
  const [payErr, setPayErr] = useState('')
  const [created, setCreated] = useState<Account | null>(null)
  const otp = useOtp()
  const [code, setCode] = useState('')

  useEffect(() => {
    // Keep the draft (without secrets) so a refresh doesn't lose the form.
    const { password: _p, pin: _a, pin2: _b, ...safe } = d
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify(safe))
    } catch {
      /* ignore */
    }
  }, [d])

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }))
  // Keep the picked plan valid when the admin renames, hides or adds plans.
  useEffect(() => {
    if (!plans.length || plans.some((p) => p.id === d.plan)) return
    const same = plans.find((p) => p.id.toLowerCase() === String(d.plan).toLowerCase() || p.name.toLowerCase() === String(d.plan).toLowerCase())
    set('plan', (same ?? plans.find((p) => p.tag) ?? plans[0]).id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plans, d.plan])
  const toggle = (k: 'cuisines' | 'services' | 'aggregators', v: string) => setD((x) => ({ ...x, [k]: x[k].includes(v) ? x[k].filter((y) => y !== v) : [...x[k], v] }))

  // GSTIN fills state and PAN for you.
  const onGstin = (raw: string) => {
    const v = raw.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 15)
    setD((x) => {
      const n = { ...x, gstin: v }
      if (v.length >= 2) {
        const st = states.find(([c]) => c === v.slice(0, 2))
        if (st && !x.state) n.state = st[1]
      }
      if (v.length >= 12) n.pan = v.slice(2, 12)
      return n
    })
  }

  const mobileTaken = false
  const emailTaken = false
  // A detail that already belongs to another restaurant (checked with the server when leaving the step).
  const [taken, setTaken] = useState<{ field: 'email' | 'gstin' | 'pan' | 'fssai'; value: string; message: string } | null>(null)
  const takenMsg = (f: 'email' | 'gstin' | 'pan' | 'fssai') => (taken && taken.field === f && d[f] === taken.value ? taken.message : '')

  const errors = useMemo(() => {
    const e: Record<string, string> = {}
    if (step === 0) {
      if (!valid.mobile(d.mobile)) e.mobile = 'Enter a 10-digit Indian mobile number.'
      else if (mobileTaken) e.mobile = 'This number already has an account. Log in instead.'
      else if (!d.mobileVerified && !otpOff) e.mobileVerified = 'Verify your mobile number with the WhatsApp code to continue.'
    }
    if (step === 1) {
      if (!valid.name(d.name)) e.name = 'Enter your full name.'
      if (!valid.email(d.email)) e.email = 'Enter a valid email address.'
      else if (emailTaken) e.email = 'This email already has an account.'
      else if (takenMsg('email')) e.email = takenMsg('email')
      if (!valid.password(d.password)) e.password = 'Use at least 8 characters with a letter and a number.'
    }
    if (step === 2) {
      if (!valid.name(d.rName)) e.rName = 'Enter the name guests see on the bill.'
      if (d.cuisines.length === 0) e.cuisines = 'Pick at least one cuisine.'
      if (d.address.trim().length < 6) e.address = 'Enter the street address.'
      if (!valid.name(d.city)) e.city = 'Enter the city.'
      if (!d.state) e.state = 'Pick the state.'
      if (!valid.pincode(d.pincode)) e.pincode = 'Enter a 6-digit PIN code.'
    }
    if (step === 3) {
      if (d.gstRegistered) {
        if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(d.gstin)) e.gstin = 'GSTIN has 15 characters, like 07ABCDE1234F1Z5.'
        else if (!valid.gstin(d.gstin)) e.gstin = 'This GSTIN is not valid (the last character does not match). Check it against your GST certificate.'
        else if (takenMsg('gstin')) e.gstin = takenMsg('gstin')
        else {
          const st = states.find(([c]) => c === d.gstin.slice(0, 2))
          if (d.state && st && st[1] !== d.state) e.gstin = `This GSTIN is for ${st[1]}, but the restaurant is in ${d.state}.`
        }
        if (!valid.name(d.legalName)) e.legalName = 'Enter the legal business name on your GST certificate.'
      }
      if (!valid.fssai(d.fssai)) e.fssai = 'FSSAI licence or registration number has 14 digits.'
      else if (takenMsg('fssai')) e.fssai = takenMsg('fssai')
      if (!d.pan || !valid.pan(d.pan)) e.pan = 'Enter your PAN, like ABCDE1234F.'
      else if (d.gstRegistered && valid.gstin(d.gstin) && d.gstin.slice(2, 12) !== d.pan) e.pan = 'This PAN does not match the PAN inside your GSTIN.'
      else if (takenMsg('pan')) e.pan = takenMsg('pan')
    }
    if (step === 4) {
      if (d.services.length === 0) e.services = 'Pick at least one way you serve.'
      if (d.services.includes('Dine In') && d.tables < 1) e.tables = 'Add at least one table for dine-in.'
    }
    if (step === 6) {
      if (!valid.pin(d.pin)) e.pin = 'Choose a 4-digit PIN.'
      else if (/^(\d)\1{3}$/.test(d.pin) || d.pin === '1234') e.pin = 'Pick something harder to guess than 1234 or 0000.'
      if (d.pin2 !== d.pin) e.pin2 = 'PINs do not match.'
      if (!d.terms) e.terms = 'Please accept the terms to create your account.'
    }
    return e
  }, [d, step, mobileTaken, emailTaken, otpOff, taken])

  const ok = Object.keys(errors).length === 0
  const err = (k: string) => touched && errors[k]

  const next = async () => {
    setTouched(true)
    if (!ok) return
    // One account per owner: the email, GSTIN, PAN and FSSAI can't already belong to another restaurant.
    if (step === 1 || step === 3) {
      try {
        const body = step === 1 ? { email: d.email.trim().toLowerCase() } : { gstin: d.gstRegistered ? d.gstin : undefined, pan: d.pan, fssai: d.fssai }
        const r = await api<{ ok: boolean; field?: 'email' | 'gstin' | 'pan' | 'fssai'; message?: string }>('POST', '/api/auth/check', { body })
        if (!r.ok && r.field) {
          setTaken({ field: r.field, value: d[r.field], message: r.message ?? 'This already has an account.' })
          return
        }
      } catch {
        /* no connection: the server checks again when the account is created */
      }
    }
    setTouched(false)
    // The account already exists (an earlier payment was cancelled): finish right here on the plan step.
    if (made && step === PLAN_STEP) return finish(made)
    if (step < steps.length - 1) {
      setDir(1)
      setStep(step + 1)
      return
    }
    setBusy(true)
    setServerErr('')
    let r: AuthOk
    try {
      r = await api<AuthOk>('POST', '/api/auth/register', {
        body: {
          owner: { name: d.name.trim(), mobile: d.mobile, email: d.email.trim().toLowerCase() },
          password: d.password,
          otpToken: otpToken || undefined,
          restaurant: { name: d.rName.trim(), type: d.rType, cuisines: d.cuisines, seats: d.seats, address: d.address.trim(), city: d.city.trim(), state: d.state, pincode: d.pincode },
          business: { gstRegistered: d.gstRegistered, gstin: d.gstRegistered ? d.gstin : '', gstScheme: d.gstScheme, fssai: d.fssai, pan: d.pan, legalName: d.legalName.trim(), pricesIncludeTax: d.pricesIncludeTax },
          setup: { services: d.services, aggregators: d.aggregators, tables: d.services.includes('Dine In') ? d.tables : 0, outlets: d.outlets, billPrinter: d.billPrinter, kotPrinter: d.kotPrinter },
          plan: d.plan,
          billing: 'yearly',
          marketing: d.marketing
        },
        timeoutMs: 30_000
      })
    } catch (e) {
      // Send them back to the step with the problem.
      if (e instanceof ApiError && ['mobile_taken', 'email_taken', 'mobile_unverified', 'otp_token_expired', 'bad_mobile'].includes(e.code)) {
        if (e.code !== 'email_taken') setD((x) => ({ ...x, mobileVerified: false }))
        setOtpToken('')
        setDir(-1)
        setStep(e.code === 'email_taken' ? 1 : 0)
      } else if (e instanceof ApiError && ['gstin_taken', 'pan_taken', 'fssai_taken', 'bad_gstin', 'bad_pan', 'pan_mismatch', 'bad_fssai'].includes(e.code)) {
        setDir(-1)
        setStep(3)
      }
      setServerErr(errMsg(e))
      setBusy(false)
      return
    }
    await finish({ r, pin: d.pin })
  }

  /** Signs the new account into the app and shows the welcome card. */
  const enter = async (m: Made, how: { paid?: boolean; payErr?: string } = {}) => {
    await useAccount.getState().signedIn(m.r, { ownerPin: m.pin })
    if (how.paid) await useAccount.getState().refresh().catch(() => {})
    keepMade(null)
    try {
      sessionStorage.removeItem(DRAFT_KEY)
    } catch {
      /* ignore */
    }
    setPaid(how.paid ? 'paid' : how.payErr ? 'skipped' : null)
    setPayErr(how.payErr ?? '')
    setCreated(useAccount.getState().account)
  }

  /** After the account exists: pay for the picked plan (if they chose to pay now), then enter the app.
   *  A cancelled or failed payment keeps them on the plan step to try again; nothing is turned on. */
  const finish = async (m: Made) => {
    setBusy(true)
    setServerErr('')
    setPayNote('')
    try {
      if (payOnline && pickedPaid && payNow) {
        // Remember the new account first, so a reload during the checkout comes back here, not to step 1.
        keepMade(m)
        setMade(m)
        let res: 'paid' | 'cancelled'
        try {
          res = await checkoutPlan(m.r.token, d.plan, months)
        } catch (e) {
          // The bank took the money but has not confirmed yet: the plan turns on by itself, so let them in.
          if (e instanceof PaymentPending) return await enter(m, { payErr: e.message })
          throw e
        }
        if (res !== 'paid') {
          setDir(-1)
          setTouched(false)
          setStep(PLAN_STEP)
          setPayNote(SIGNUP_CANCELLED)
          return
        }
        return await enter(m, { paid: true })
      }
      await enter(m)
    } catch (e) {
      setStep(PLAN_STEP)
      setServerErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  // Came back to the page with an account whose payment was not finished (reload or a redirect during checkout).
  useEffect(() => {
    if (!made) return
    let live = true
    api<{ payments: { status: string }[] }>('GET', '/api/billing', { token: made.r.token })
      .then((b) => {
        if (!live) return
        if (b.payments.some((p) => p.status === 'paid')) return enter(made, { paid: true })
        setPayNote((n) => n || SIGNUP_CANCELLED)
      })
      .catch(() => live && setPayNote((n) => n || SIGNUP_CANCELLED))
    return () => {
      live = false
    }
    // Only on first load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const back = () => (setDir(-1), setTouched(false), setStep(Math.max(0, step - 1)))

  if (created) return <Welcome account={created} paid={paid} payErr={payErr} />

  const S = steps[step]
  return (
    <AuthLayout
      mode="register"
      aside={
        <div className="space-y-1.5">
          {steps.map((s, i) => (
            <div key={s.id} className={cn('flex items-center gap-3 rounded-xl px-3 py-2 transition', i === step ? 'bg-white/10' : '')}>
              <span className={cn('grid size-8 place-items-center rounded-full text-xs font-extrabold transition', i < step ? 'bg-brand-400 text-brand-900' : i === step ? 'bg-white text-brand-900' : 'bg-white/10 text-white/60')}>
                {i < step ? <Check size={15} /> : i + 1}
              </span>
              <span className={cn('text-sm font-bold', i <= step ? 'text-white' : 'text-white/50')}>{s.label}</span>
            </div>
          ))}
        </div>
      }
    >
      <div className="w-full max-w-[560px]">
        {/* progress (all sizes) */}
        <div className="mb-6">
          <div className="mb-2 flex items-center justify-between text-xs font-bold text-ink-500">
            <span className="flex items-center gap-1.5 text-brand-700"><S.icon size={14} /> Step {step + 1} of {steps.length} · {S.label}</span>
            <span>{Math.round(((step + 1) / steps.length) * 100)}%</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-ink-100">
            <motion.div animate={{ width: `${((step + 1) / steps.length) * 100}%` }} transition={{ duration: 0.5, ease }} className="h-full rounded-full bg-gradient-to-r from-brand-400 to-brand-600" />
          </div>
        </div>

        <AnimatePresence mode="wait" custom={dir}>
          <motion.div key={step} custom={dir} initial={{ opacity: 0, x: 30 * dir }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 * dir }} transition={{ duration: 0.28, ease }}>
            {step === 0 && (
              <section className="space-y-4">
                <Heading title="Verify your mobile" body={otpOff ? 'Enter the mobile number you will log in with.' : 'We send a 6-digit code on WhatsApp from the BiteChez number. Enter it to continue.'} />
                <Field label="Mobile number" error={err('mobile') || err('mobileVerified')} hint={d.mobileVerified || otpOff ? undefined : "We'll send a code on WhatsApp to verify it."}>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[15px] font-bold text-ink-500">+91</span>
                      <input value={d.mobile} onChange={(e) => setD((x) => ({ ...x, mobile: e.target.value.replace(/\D/g, '').slice(0, 10), mobileVerified: false }))} inputMode="numeric" placeholder="98100 00000" autoComplete="tel-national" className={cn(inputBase, 'pl-12', d.mobileVerified && 'pr-24')} />
                      {d.mobileVerified && <span className="absolute top-1/2 right-3 flex -translate-y-1/2 items-center gap-1 text-xs font-bold text-brand-600"><ShieldCheck size={15} /> Verified</span>}
                    </div>
                    {!d.mobileVerified && (
                      <button type="button" hidden={otpOff} disabled={!valid.mobile(d.mobile) || otp.left > 0 || otp.sending} onClick={() => (setCode(''), setCodeErr(''), setServerErr(''), otp.send(d.mobile, 'signup').catch((e) => setServerErr(errMsg(e))))} className="h-12 shrink-0 rounded-xl bg-ink-900 px-4 text-sm font-bold text-white transition hover:bg-ink-800 disabled:opacity-40">
                        {otp.code ? (otp.left > 0 ? `Resend ${otp.left}s` : 'Resend') : 'Send code'}
                      </button>
                    )}
                  </div>
                </Field>
                <AnimatePresence>
                  {otp.code && !d.mobileVerified && (
                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="space-y-3 overflow-hidden">
                      <DemoSms code={otp.devCode} />
                      <OtpBoxes value={code} onChange={(v) => {
                        setCode(v)
                        setCodeErr('')
                        if (v.length === 6)
                          useAccount.getState().verifyOtp(d.mobile, 'signup', v).then((t) => { setOtpToken(t); setD((x) => ({ ...x, mobileVerified: true })); setTouched(false); setDir(1); setTimeout(() => setStep((st) => (st === 0 ? 1 : st)), 450) }).catch((e) => setCodeErr(errMsg(e)))
                      }} />
                      {codeErr && <div className="text-xs font-semibold text-rose-500">{codeErr}</div>}
                    </motion.div>
                  )}
                </AnimatePresence>
              </section>
            )}

            {step === 1 && (
              <section className="space-y-4">
                <Heading title="Create your account" body="You'll use this to log in and get bills and reports." />
                {d.mobileVerified && <div className="flex items-center gap-2 rounded-xl bg-brand-50 px-3 py-2.5 text-sm font-semibold text-brand-800"><ShieldCheck size={16} className="text-brand-600" /> +91 {d.mobile} verified on WhatsApp</div>}
                <Field label="Full name" error={err('name')}><IconInput icon={<User size={17} />} value={d.name} onChange={(e) => set('name', e.target.value)} placeholder="Your full name" autoComplete="name" autoFocus /></Field>
                <Field label="Work email" error={err('email')}><IconInput icon={<Mail size={17} />} type="email" value={d.email} onChange={(e) => set('email', e.target.value)} placeholder="owner@yourrestaurant.in" autoComplete="email" /></Field>
                <Field label="Password" error={err('password')} hint="At least 8 characters with a letter and a number.">
                  <PasswordInput value={d.password} onChange={(v) => set('password', v)} autoComplete="new-password" />
                  <Strength value={d.password} />
                </Field>
              </section>
            )}

            {step === 2 && (
              <section className="space-y-4">
                <Heading title="About your restaurant" body="This is printed on your bills and KOTs. You can change it later in Settings." />
                <Field label="Restaurant name" error={err('rName')}><IconInput icon={<Store size={17} />} value={d.rName} onChange={(e) => set('rName', e.target.value)} placeholder="Spice Route Kitchen" autoFocus /></Field>
                <Field group label="Type of restaurant">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {types.map((t) => (
                      <button key={t} type="button" onClick={() => set('rType', t)} className={cn('rounded-xl px-2 py-3 text-xs font-bold ring-1 transition', d.rType === t ? 'bg-brand-50 text-brand-700 ring-brand-300' : 'bg-white text-ink-600 ring-ink-200 hover:ring-ink-300')}>{t}</button>
                    ))}
                  </div>
                </Field>
                <Field group label="Cuisines" error={err('cuisines')}>
                  <div className="flex flex-wrap gap-2">{cuisineList.map((c) => <Chip key={c} on={d.cuisines.includes(c)} onClick={() => toggle('cuisines', c)}>{c}</Chip>)}</div>
                </Field>
                <Field group label="Seating capacity" hint="Total covers across all floors."><Stepper value={d.seats} onChange={(n) => set('seats', n)} max={2000} /></Field>
                <Field label="Street address" error={err('address')}><IconInput icon={<MapPin size={17} />} value={d.address} onChange={(e) => set('address', e.target.value)} placeholder="Shop 12, Block N, Connaught Place" autoComplete="street-address" /></Field>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="City" error={err('city')}><input value={d.city} onChange={(e) => set('city', e.target.value)} placeholder="New Delhi" autoComplete="address-level2" className={inputBase} /></Field>
                  <Field label="State" error={err('state')}>
                    <select value={d.state} onChange={(e) => set('state', e.target.value)} className={cn(inputBase, 'appearance-none pr-8', !d.state && 'text-ink-300')}>
                      <option value="">Select</option>
                      {states.map(([, n]) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </Field>
                  <Field label="PIN code" error={err('pincode')}><input value={d.pincode} onChange={(e) => set('pincode', e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" placeholder="110001" autoComplete="postal-code" className={inputBase} /></Field>
                </div>
              </section>
            )}

            {step === 3 && (
              <section className="space-y-4">
                <Heading title="GST and food licence" body="Needed for tax invoices. Each GSTIN, PAN and FSSAI number can have one BiteChez account, so every restaurant gets one free trial." />
                <div className="grid grid-cols-2 gap-2">
                  {[true, false].map((v) => (
                    <button key={String(v)} type="button" onClick={() => set('gstRegistered', v)} className={cn('rounded-xl p-3.5 text-left ring-1 transition', d.gstRegistered === v ? 'bg-brand-50 ring-brand-300' : 'bg-white ring-ink-200 hover:ring-ink-300')}>
                      <div className="text-sm font-extrabold">{v ? 'GST registered' : 'Not registered yet'}</div>
                      <div className="text-xs text-ink-500">{v ? 'I have a GSTIN' : 'Turnover under the limit'}</div>
                    </button>
                  ))}
                </div>
                <AnimatePresence initial={false}>
                  {d.gstRegistered && (
                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="space-y-4 overflow-hidden">
                      <Field label="GSTIN" error={err('gstin')} hint={valid.gstin(d.gstin) ? `Valid format · ${states.find(([c]) => c === d.gstin.slice(0, 2))?.[1] ?? 'unknown state'}` : 'The 15-character number on your GST certificate.'}>
                        <div className="relative">
                          <input value={d.gstin} onChange={(e) => onGstin(e.target.value)} placeholder="07ABCDE1234F1Z5" className={cn(inputBase, 'font-mono tracking-wider uppercase')} autoFocus />
                          {valid.gstin(d.gstin) && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} className="absolute top-1/2 right-3 grid size-6 -translate-y-1/2 place-items-center rounded-full bg-brand-500 text-white"><Check size={14} /></motion.span>}
                        </div>
                      </Field>
                      <Field label="Legal business name" error={err('legalName')} hint="Exactly as on the GST certificate."><input value={d.legalName} onChange={(e) => set('legalName', e.target.value)} placeholder="Spice Route Hospitality Pvt Ltd" className={inputBase} /></Field>
                      <Field group label="GST scheme">
                        <div className="grid grid-cols-2 gap-2">
                          {(['Regular', 'Composition'] as const).map((s) => (
                            <button key={s} type="button" onClick={() => set('gstScheme', s)} className={cn('rounded-xl p-3 text-left ring-1 transition', d.gstScheme === s ? 'bg-brand-50 ring-brand-300' : 'bg-white ring-ink-200')}>
                              <div className="text-sm font-bold">{s}</div>
                              <div className="text-xs text-ink-500">{s === 'Regular' ? '5% GST on food bills' : 'No GST charged to guests'}</div>
                            </button>
                          ))}
                        </div>
                      </Field>
                    </motion.div>
                  )}
                </AnimatePresence>
                <Field label="FSSAI licence number" error={err('fssai')} hint="14 digits. Printed on every bill by law."><input value={d.fssai} onChange={(e) => set('fssai', e.target.value.replace(/\D/g, '').slice(0, 14))} inputMode="numeric" placeholder="13324999000123" className={cn(inputBase, 'font-mono tracking-wider')} /></Field>
                <Field label="PAN" error={err('pan')} hint={d.gstRegistered ? 'Filled from your GSTIN.' : undefined}><input value={d.pan} onChange={(e) => set('pan', e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 10))} placeholder="ABCDE1234F" className={cn(inputBase, 'font-mono tracking-wider')} /></Field>
                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-ink-50 p-3.5 ring-1 ring-ink-100">
                  <span><span className="block text-sm font-bold">Menu prices include GST</span><span className="text-xs text-ink-500">Turn on if your menu shows the final price.</span></span>
                  <Switch on={d.pricesIncludeTax} onChange={(v) => set('pricesIncludeTax', v)} />
                </label>
              </section>
            )}

            {step === 4 && (
              <section className="space-y-5">
                <Heading title="How do you serve?" body="We'll switch on the screens you need and hide the rest." />
                <Field group label="Order types" error={err('services')}>
                  <div className="flex flex-wrap gap-2">
                    {([['Dine In', UtensilsCrossed], ['Takeaway', ShoppingBag], ['Delivery', Bike], ['QR ordering', QrCode]] as const).map(([s, I]) => (
                      <Chip key={s} on={d.services.includes(s)} onClick={() => toggle('services', s)} icon={<I size={16} />}>{s}</Chip>
                    ))}
                  </div>
                </Field>
                <Field group label="Online order apps" optional>
                  <div className="flex flex-wrap gap-2">{['Swiggy', 'Zomato', 'ONDC', 'Own website'].map((a) => <Chip key={a} on={d.aggregators.includes(a)} onClick={() => toggle('aggregators', a)}>{a}</Chip>)}</div>
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  {d.services.includes('Dine In') && <Field group label="Number of tables" error={err('tables')}><Stepper value={d.tables} onChange={(n) => set('tables', n)} min={0} max={300} /></Field>}
                  <Field group label="Number of outlets"><Stepper value={d.outlets} onChange={(n) => set('outlets', n)} min={1} max={100} /></Field>
                </div>
                <Field group label="Printers at the counter">
                  <div className="grid grid-cols-2 gap-2">
                    {([['billPrinter', 'Bill printer', Printer], ['kotPrinter', 'Kitchen printer', ChefHat]] as const).map(([k, l, I]) => (
                      <button key={k} type="button" onClick={() => set(k, !d[k])} className={cn('flex items-center gap-3 rounded-xl p-3.5 text-left ring-1 transition', d[k] ? 'bg-brand-50 ring-brand-300' : 'bg-white ring-ink-200')}>
                        <span className={cn('grid size-9 place-items-center rounded-lg', d[k] ? 'bg-brand-500 text-white' : 'bg-ink-100 text-ink-500')}><I size={17} /></span>
                        <span><span className="block text-sm font-bold">{l}</span><span className="text-xs text-ink-500">{d[k] ? 'I have one' : 'Not yet'}</span></span>
                      </button>
                    ))}
                  </div>
                </Field>
              </section>
            )}

            {step === 5 && (
              <section className="space-y-4">
                <AnimatePresence initial={false}>
                  {made && payNote && (
                    <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} role="alert" className="flex items-start gap-3 rounded-2xl bg-saffron-50 p-4 ring-1 ring-saffron-400/50">
                      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-saffron-100 text-saffron-600"><CreditCard size={18} /></span>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-extrabold text-ink-900">Payment not completed</div>
                        <div className="mt-0.5 text-sm text-ink-600">{payNote} Your restaurant is saved: pick a plan and pay again{payOnline ? `, or start with ${trialDays} days free` : ''}.</div>
                      </div>
                      <button type="button" aria-label="Dismiss" onClick={() => setPayNote('')} className="-m-1 rounded-lg p-1 text-ink-400 transition hover:bg-saffron-100 hover:text-ink-700"><X size={16} /></button>
                    </motion.div>
                  )}
                </AnimatePresence>
                <Heading title="Pick a plan" body={payOnline ? `Start with ${trialDays} days free, then plans are bought for ${terms.months.join(', ')} months. Pay securely with Cashfree (UPI, cards, netbanking).` : `Start with ${trialDays} days free, then plans are bought for ${terms.months.join(', ')} months.`} />
                {showStart && (
                  <div>
                    <div className="mb-2 text-sm font-bold text-ink-700">How do you want to start?</div>
                    <StartChoice trialDays={trialDays} value={months === 1 ? 'month' : 'trial'} onPick={pickStart} />
                  </div>
                )}
                <TermPicker value={months} onChange={(m) => (set('months', m), m === 1 && setPayNow(true))} />
                <div className="space-y-2.5">
                  {!plans.length && [0, 1, 2].map((i) => <div key={i} className="h-[76px] animate-pulse rounded-2xl bg-ink-100" />)}
                  {plans.map((p) => {
                    const on = d.plan === p.id
                    const t = termPrice({ price_monthly: p.price, price_yearly: p.yearly }, months, terms)
                    const price = t.perMonth
                    return (
                      <motion.button key={p.id} type="button" layout onClick={() => set('plan', p.id)} className={cn('w-full rounded-2xl p-4 text-left ring-1 transition', on ? 'bg-brand-50 ring-2 ring-brand-400' : 'bg-white ring-ink-200 hover:ring-ink-300')}>
                        <div className="flex items-center gap-3">
                          <span className={cn('grid size-5 place-items-center rounded-full ring-2', on ? 'bg-brand-500 ring-brand-500' : 'ring-ink-300')}>{on && <span className="size-2 rounded-full bg-white" />}</span>
                          <div className="flex-1">
                            <div className="flex items-center gap-2 text-base font-extrabold">{p.name}{p.tag && <span className="rounded-md bg-saffron-100 px-1.5 py-0.5 text-[10px] text-saffron-600">{p.tag}</span>}</div>
                            <div className="text-xs text-ink-500">{p.blurb}</div>
                          </div>
                          <div className="text-right">
                            <div className="flex items-center justify-end text-xl font-extrabold"><IndianRupee size={16} strokeWidth={2.6} />{price.toLocaleString('en-IN')}</div>
                            <div className="text-[11px] text-ink-400">{p.price ? `per month · ₹${t.base.toLocaleString('en-IN')} for ${months} mo` : 'free forever'}</div>
                          </div>
                        </div>
                        <AnimatePresence initial={false}>
                          {on && (
                            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden pt-3 pl-8">
                              <PlanFeatures plan={p} className="grid gap-x-3 gap-y-1.5 space-y-0 sm:grid-cols-2" />
                              {p.features.length > 0 && <ul className="mt-2 grid gap-1 text-xs text-ink-500 sm:grid-cols-2">{p.features.map((f) => <li key={f}>• {f}</li>)}</ul>}
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </motion.button>
                    )
                  })}
                </div>
                {payOnline && pickedPaid && months !== 1 && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {([
                      [true, `Pay now for ${monthsTxt(months)}`, `Your ${months === 1 ? 'paid month starts' : `${months} paid months start`} after the ${trialDays} free days, so you lose nothing.`],
                      [false, `Start ${trialDays} days free`, 'Then buy 12 months or more from More tools › Subscription.']
                    ] as const).map(([v, t, b]) => (
                      <button key={t} type="button" onClick={() => setPayNow(v)} className={cn('rounded-2xl p-3.5 text-left ring-1 transition', payNow === v ? 'bg-brand-50 ring-2 ring-brand-400' : 'bg-white ring-ink-200 hover:ring-ink-300')}>
                        <div className="flex items-center gap-2 text-sm font-extrabold">{v ? <CreditCard size={16} className="text-brand-600" /> : <Sparkles size={16} className="text-saffron-500" />}{t}</div>
                        <div className="mt-0.5 text-xs text-ink-500">{b}</div>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            )}

            {step === 6 && (
              <section className="space-y-4">
                <Heading title="Set your POS PIN" body="Staff unlock the counter with a 4-digit PIN instead of a password. This one is yours, the owner." />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Owner PIN" error={err('pin')}><PinInput value={d.pin} onChange={(v) => set('pin', v)} autoFocus /></Field>
                  <Field label="Confirm PIN" error={err('pin2')}><PinInput value={d.pin2} onChange={(v) => set('pin2', v)} /></Field>
                </div>
                <div className="rounded-2xl bg-ink-50 p-4 ring-1 ring-ink-100">
                  <div className="mb-2 text-sm font-extrabold">Summary</div>
                  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                    {[
                      ['Owner', `${d.name} · +91 ${d.mobile}`],
                      ['Restaurant', `${d.rName}, ${d.city}`],
                      ['GSTIN', d.gstRegistered ? d.gstin : 'Not registered'],
                      ['FSSAI', d.fssai],
                      ['Serving', [...d.services, ...d.aggregators].join(', ')],
                      ['Plan', (() => { const p = plans.find((x) => x.id === d.plan); return p ? `${p.name}${p.price ? ` · ${trialDays} days free, then ${monthsTxt(months)}` : ''}` : d.plan })()]
                    ].map(([k, v]) => (
                      <div key={k} className="contents"><dt className="text-ink-500">{k}</dt><dd className="truncate font-semibold">{v}</dd></div>
                    ))}
                  </dl>
                </div>
                <label className="flex cursor-pointer items-start gap-3">
                  <Checkbox on={d.terms} onChange={(v) => set('terms', v)} />
                  <span className="text-sm text-ink-600">I agree to the BiteChez <a href={sitePage('/terms/')} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="font-semibold text-brand-600 underline">Terms of Service</a> and <a href={sitePage('/privacy/')} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="font-semibold text-brand-600 underline">Privacy Policy</a>, and confirm the GST and FSSAI details are correct.</span>
                </label>
                {err('terms') && <div className="-mt-2 pl-8 text-xs font-semibold text-rose-500">{errors.terms}</div>}
                <label className="flex cursor-pointer items-start gap-3">
                  <Checkbox on={d.marketing} onChange={(v) => set('marketing', v)} />
                  <span className="text-sm text-ink-600">Send me product tips and updates on WhatsApp and email.</span>
                </label>
              </section>
            )}
          </motion.div>
        </AnimatePresence>

        <AnimatePresence>
          {touched && !ok && (
            <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-5 flex items-center gap-2 rounded-xl bg-rose-50 px-3 py-2.5 text-sm font-semibold text-rose-600">
              <Info size={16} /> Please fix the highlighted fields.
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>{serverErr && <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="mt-5 rounded-xl bg-rose-50 px-3 py-2.5 text-sm font-semibold text-rose-600">{serverErr}</motion.div>}</AnimatePresence>
        <div className="mt-7 flex gap-3">
          {step > 0 && !made && (
            <button type="button" onClick={back} className="inline-flex h-12 items-center gap-1.5 rounded-xl px-5 text-[15px] font-bold text-ink-700 ring-1 ring-ink-200 transition hover:bg-ink-50"><ArrowLeft size={18} /> Back</button>
          )}
          <div className="flex-1">
            <Primary onClick={next} loading={busy}>{made && step === PLAN_STEP ? payOnline && pickedPaid && payNow ? <><CreditCard size={18} /> {payNote ? 'Try payment again' : 'Pay now'}</> : <><Sparkles size={18} /> Start my free trial</> : step === steps.length - 1 ? payOnline && pickedPaid && payNow ? <><CreditCard size={18} /> Create & pay</> : <><Sparkles size={18} /> Create my restaurant</> : <>Continue <ArrowRight size={18} /></>}</Primary>
          </div>
        </div>
        {step === 0 && (
          <p className="mt-6 text-center text-sm text-ink-500">Already have an account? <button onClick={() => goTo('/login')} className="font-bold text-brand-600 hover:text-brand-700">Log in</button></p>
        )}
      </div>
    </AuthLayout>
  )
}

function Heading({ title, body }: { title: string; body: string }) {
  return (
    <div className="mb-2">
      <h1 className="text-[28px] leading-tight font-extrabold tracking-tight">{title}</h1>
      <p className="mt-1 text-ink-500">{body}</p>
    </div>
  )
}

function Switch({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className={cn('relative h-7 w-12 shrink-0 rounded-full transition-colors', on ? 'bg-brand-500' : 'bg-ink-200')}>
      <motion.span layout transition={{ type: 'spring', stiffness: 500, damping: 30 }} className={cn('absolute top-1 size-5 rounded-full bg-white shadow', on ? 'right-1' : 'left-1')} />
    </button>
  )
}

function Checkbox({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} onClick={() => onChange(!on)} className={cn('mt-0.5 grid size-5 shrink-0 place-items-center rounded-md ring-2 transition', on ? 'bg-brand-500 ring-brand-500' : 'bg-white ring-ink-300')}>
      <AnimatePresence>{on && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}><Check size={14} className="text-white" strokeWidth={3} /></motion.span>}</AnimatePresence>
    </button>
  )
}

function PinInput({ value, onChange, autoFocus }: { value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  return (
    <div className="relative">
      <input value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" type="password" autoComplete="off" autoFocus={autoFocus} className="absolute inset-0 z-10 size-full cursor-text opacity-0" aria-label="PIN" />
      <div className="grid grid-cols-4 gap-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className={cn('grid h-13 place-items-center rounded-xl bg-white ring-1 transition', i === value.length ? 'ring-2 ring-brand-400' : 'ring-ink-200')}>
            <AnimatePresence>{value[i] && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} className="size-3 rounded-full bg-ink-900" />}</AnimatePresence>
          </div>
        ))}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- welcome

function SetupAnimation({ account, onDone }: { account: Account; onDone: () => void }) {
  const tasks = useMemo(
    () => [
      { icon: Store, label: `Creating ${account.restaurant.name}` },
      { icon: FileCheck2, label: account.business.gstRegistered ? 'Putting your GSTIN and address on bills' : 'Putting your name and address on bills' },
      ...(account.setup.services.includes('Dine In') ? [{ icon: UtensilsCrossed, label: `Laying out ${account.setup.tables} tables` }] : []),
      { icon: KeyRound, label: 'Securing the counter with your PIN' },
      { icon: Crown, label: `Turning on your ${account.plan?.name ?? ''} features` },
      { icon: ShieldCheck, label: 'Backing up to the BiteChez cloud' }
    ],
    [account]
  )
  const [done, setDone] = useState(0)
  useEffect(() => {
    const quick = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
    const step = quick ? 220 : 620
    const t = setInterval(() => setDone((n) => n + 1), step)
    return () => clearInterval(t)
  }, [])
  useEffect(() => {
    if (done > tasks.length) {
      const t = setTimeout(onDone, 500)
      return () => clearTimeout(t)
    }
  }, [done, tasks.length, onDone])
  const pct = Math.min(100, Math.round((Math.min(done, tasks.length) / tasks.length) * 100))
  const Cur = tasks[Math.min(done, tasks.length - 1)].icon
  const r = 54
  const c = 2 * Math.PI * r
  return (
    <motion.div key="setup" exit={{ opacity: 0, scale: 1.04 }} transition={{ duration: 0.4, ease }} className="relative grid min-h-dvh place-items-center overflow-hidden bg-gradient-to-br from-brand-700 via-brand-800 to-[#06301e] px-5 py-10 text-white">
      <motion.div aria-hidden animate={{ scale: [1, 1.15, 1], opacity: [0.35, 0.6, 0.35] }} transition={{ duration: 4, repeat: Infinity }} className="pointer-events-none absolute top-1/2 left-1/2 size-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand-400/20 blur-3xl" />
      <div className="relative w-full max-w-sm text-center">
        <div className="relative mx-auto size-36">
          <svg viewBox="0 0 128 128" className="absolute inset-0 -rotate-90">
            <circle cx="64" cy="64" r={r} fill="none" stroke="rgb(255 255 255 / 0.12)" strokeWidth="8" />
            <motion.circle cx="64" cy="64" r={r} fill="none" stroke="url(#setup-ring)" strokeWidth="8" strokeLinecap="round" strokeDasharray={c} animate={{ strokeDashoffset: c - (c * pct) / 100 }} transition={{ duration: 0.5, ease }} />
            <defs><linearGradient id="setup-ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="#7ee2a8" /><stop offset="100%" stopColor="#ffb02e" /></linearGradient></defs>
          </svg>
          <div className="absolute inset-0 grid place-items-center">
            <AnimatePresence mode="wait">
              {pct < 100 ? (
                <motion.span key={done} initial={{ scale: 0.4, opacity: 0, rotate: -20 }} animate={{ scale: 1, opacity: 1, rotate: 0 }} exit={{ scale: 0.4, opacity: 0 }} transition={{ type: 'spring', stiffness: 320, damping: 18 }} className="grid size-16 place-items-center rounded-2xl bg-white/10 ring-1 ring-white/20"><Cur size={28} /></motion.span>
              ) : (
                <motion.span key="ok" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 300, damping: 14 }} className="grid size-16 place-items-center rounded-full bg-brand-400 text-brand-900"><Check size={32} strokeWidth={3} /></motion.span>
              )}
            </AnimatePresence>
          </div>
        </div>
        <div className="mt-6 text-2xl font-extrabold tracking-tight sm:text-3xl">{pct < 100 ? 'Setting up your POS' : 'All set'}</div>
        <div className="mt-1 text-sm text-brand-100/80 tabular-nums">{pct}% done</div>
        <ul className="mt-7 space-y-2.5 text-left">
          {tasks.map((t, i) => {
            const state = i < done ? 'done' : i === done ? 'now' : 'wait'
            return (
              <motion.li key={t.label} initial={{ opacity: 0, y: 8 }} animate={{ opacity: state === 'wait' ? 0.4 : 1, y: 0 }} transition={{ delay: i * 0.06 }} className="flex items-center gap-3 rounded-xl bg-white/[0.06] px-3.5 py-2.5 text-sm font-semibold ring-1 ring-white/10">
                <span className={cn('grid size-6 shrink-0 place-items-center rounded-full transition-colors', state === 'done' ? 'bg-brand-400 text-brand-900' : 'ring-2 ring-white/25')}>
                  {state === 'done' ? <Check size={14} strokeWidth={3} /> : state === 'now' ? <span className="size-3 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : null}
                </span>
                <span className="min-w-0 truncate">{t.label}</span>
              </motion.li>
            )
          })}
        </ul>
      </div>
    </motion.div>
  )
}

function Welcome({ account: first, paid: paid0, payErr }: { account: Account; paid: 'paid' | 'skipped' | null; payErr: string }) {
  const account = useAccount((s) => s.account) ?? first
  const payOnline = useOnlinePayments()
  const [paid, setPaid] = useState(paid0)
  const [setup, setSetup] = useState(true)
  const finishSetup = useCallback(() => setSetup(false), [])
  const terms = usePlanTerms()
  const [months, setMonths] = useState(terms.months[0] ?? 12)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(payErr)
  const pay = async () => {
    setBusy(true)
    setErr('')
    try {
      if (await payForPlan(account.plan?.id ?? '', months)) setPaid('paid')
      else setErr('Payment was not completed. You can try again, or pay later from More tools › Subscription.')
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  const bits = useMemo(() => Array.from({ length: 40 }, (_, i) => ({ x: (Math.random() - 0.5) * 700, y: -Math.random() * 500 - 80, r: Math.random() * 540, c: ['#31d17f', '#ffb02e', '#0fb866', '#ffd27a', '#0b4d31'][i % 5], d: Math.random() * 0.3 })), [])
  const checklist = [
    [account.business.gstRegistered ? 'Restaurant name, address and GSTIN on bills' : 'Restaurant name and address on bills', true],
    ['Owner PIN set for the counter', true],
    [`${account.setup.tables} tables ready on the floor`, account.setup.services.includes('Dine In')],
    ['Add your menu items', false],
    ['Connect the thermal printer', false]
  ] as const
  return (
    <AnimatePresence mode="wait">
      {setup ? (
        <SetupAnimation key="setup" account={account} onDone={finishSetup} />
      ) : (
        <motion.div key="ready" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="relative min-h-dvh overflow-x-hidden overflow-y-auto bg-[radial-gradient(ellipse_at_top,#dcf5e6,transparent_60%),linear-gradient(to_bottom,#f2fbf6,#ffffff)] px-4 py-8 sm:py-12">
          <div className="pointer-events-none fixed top-1/4 left-1/2 z-10">
            {bits.map((b, i) => (
              <motion.span key={i} initial={{ x: 0, y: 0, opacity: 1, rotate: 0 }} animate={{ x: b.x, y: [0, b.y, b.y + 700], opacity: [1, 1, 0], rotate: b.r }} transition={{ duration: 2.6, delay: 0.15 + b.d, ease: 'easeOut' }} className="absolute size-2.5 rounded-[3px]" style={{ background: b.c }} />
            ))}
          </div>
          <div className="grid min-h-[calc(100dvh-4rem)] place-items-center sm:min-h-[calc(100dvh-6rem)]">
            <motion.div initial={{ opacity: 0, y: 40, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 220, damping: 22 }} className="relative w-full max-w-md rounded-[28px] bg-white p-5 text-center shadow-[0_30px_80px_-20px_rgb(11_77_49/0.35)] ring-1 ring-ink-100 sm:p-8">
              <motion.span initial={{ scale: 0, rotate: -25 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 13, delay: 0.25 }} className="mx-auto grid size-14 place-items-center rounded-2xl bg-brand-500 text-white shadow-(--shadow-glow) sm:size-16"><PartyPopper size={28} /></motion.span>
              <h1 className="mt-4 text-2xl font-extrabold tracking-tight break-words sm:mt-5 sm:text-3xl">{account.restaurant.name} is ready</h1>
              <p className="mt-2 text-sm text-ink-500 sm:text-base">
                Welcome, {account.owner.name.split(' ')[0]}. {!account.plan?.price_monthly ? `You are on the free ${account.plan?.name ?? 'Starter'} plan.` : paid === 'paid' ? `Payment received. Your ${account.plan.name} plan is active.` : `Your ${account.plan.name} trial runs until ${new Date(account.trialEnds ?? Date.now()).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}.`}
              </p>
              {!!account.plan?.price_monthly && paid !== 'paid' && payOnline && (
                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 }} className="mt-4 rounded-2xl bg-saffron-50 p-3 text-left text-sm ring-1 ring-saffron-100 sm:p-3.5">
                  <div className="flex items-start gap-2.5">
                    <CreditCard size={18} className="mt-0.5 shrink-0 text-saffron-600" />
                    <span className="flex-1 font-semibold text-ink-700">Pay for {account.plan.name} ({monthsTxt(months)}) now and keep your {Math.max(0, Math.ceil(((account.trialEnds ?? Date.now()) - Date.now()) / 86400_000))} trial days.</span>
                  </div>
                  <TermPicker value={months} onChange={setMonths} compact className="mt-3" />
                  <button onClick={pay} disabled={busy} className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-ink-900 text-sm font-bold text-white transition hover:bg-ink-800 disabled:opacity-60">{busy ? <Loader2 size={16} className="animate-spin" /> : <CreditCard size={16} />}{busy ? 'Opening payment…' : `Pay now for ${monthsTxt(months)}`}</button>
                  {err && <div className="mt-2 text-xs text-ink-600">{err}</div>}
                </motion.div>
              )}
              {paid === 'paid' && (
                <div className="mt-4 flex items-center justify-center gap-2 rounded-2xl bg-brand-50 p-3 text-sm font-bold text-brand-700"><BadgeCheck size={18} /> Paid with Cashfree</div>
              )}
              <ul className="mt-5 space-y-2 text-left sm:mt-6">
                {checklist.map(([t, done], i) => (
                  <motion.li key={t} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.45 + i * 0.07 }} className="flex items-center gap-3 rounded-xl bg-ink-50 px-3 py-2.5 text-[13px] font-semibold sm:px-3.5 sm:text-sm">
                    <span className={cn('grid size-6 shrink-0 place-items-center rounded-full', done ? 'bg-brand-500 text-white' : 'ring-2 ring-ink-200')}>{done && <Check size={14} strokeWidth={3} />}</span>
                    <span className={done ? 'text-ink-800' : 'text-ink-500'}>{t}</span>
                  </motion.li>
                ))}
              </ul>
              <div className="mt-6 sm:mt-7"><Primary onClick={() => goTo('/app')}>Open my POS <ArrowRight size={18} /></Primary></div>
              <p className="mt-3 text-xs text-ink-400">Unlock the counter with the PIN you just set.</p>
            </motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
