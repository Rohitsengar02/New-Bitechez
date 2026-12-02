import { useState } from 'react'
import { motion } from 'motion/react'
import { MapPin, Hourglass, LogOut, RefreshCw } from 'lucide-react'
import { api, errMsg, type Agent } from '../lib/api'
import { useApp } from '../lib/store'
import { Button, Field, Input, Logo, cn } from '../components/ui'

type AuthRes = { token: string; expiresAt: number; agent: Agent }

export function AuthScreen() {
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [f, setF] = useState({ name: '', email: '', mobile: '', login: '', password: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr('')
    setBusy(true)
    try {
      const r = mode === 'login'
        ? await api<AuthRes>('POST', '/auth/login', { login: f.login.trim(), password: f.password })
        : await api<AuthRes>('POST', '/auth/signup', { name: f.name, email: f.email, mobile: f.mobile, password: f.password })
      useApp.getState().setSession(r)
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="pt-safe pb-safe flex min-h-full flex-col bg-white">
      <div className="relative overflow-hidden bg-gradient-to-br from-brand-50 via-white to-saffron-50 px-6 pt-10 pb-8">
        <div className="absolute -top-16 -right-16 size-48 rounded-full bg-brand-200/40 blur-3xl" />
        <div className="absolute -bottom-20 -left-10 size-40 rounded-full bg-saffron-100/70 blur-3xl" />
        <div className="relative">
          <Logo />
          <motion.h1 initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-8 text-[28px] leading-tight font-extrabold tracking-tight">
            Every visit,<br />on the <span className="text-brand-600">map</span>.
          </motion.h1>
          <p className="mt-2 text-sm text-ink-500">Log restaurant visits with the exact location, follow up leads and send the owner a WhatsApp intro in one tap.</p>
        </div>
      </div>
      <div className="flex-1 px-6 pt-6">
        <div className="relative grid grid-cols-2 rounded-xl bg-ink-100 p-1">
          {(['login', 'signup'] as const).map((m) => (
            <button key={m} onClick={() => (setMode(m), setErr(''))} className={cn('relative z-10 h-10 rounded-lg text-sm font-bold transition-colors', mode === m ? 'text-ink-900' : 'text-ink-500')}>
              {mode === m && <motion.span layoutId="auth-tab" className="absolute inset-0 -z-10 rounded-lg bg-white shadow-sm" />}
              {m === 'login' ? 'Sign in' : 'Create account'}
            </button>
          ))}
        </div>
        <form onSubmit={submit} className="mt-5 space-y-4">
          {mode === 'signup' ? (
            <>
              <Field label="Your name" required><Input value={f.name} onChange={set('name')} autoComplete="name" placeholder="Ravi Kumar" /></Field>
              <Field label="Mobile number" required><Input value={f.mobile} onChange={set('mobile')} inputMode="tel" autoComplete="tel" placeholder="98765 43210" /></Field>
              <Field label="Email" required><Input value={f.email} onChange={set('email')} type="email" autoComplete="email" placeholder="you@example.com" /></Field>
            </>
          ) : (
            <Field label="Email or mobile"><Input value={f.login} onChange={set('login')} autoComplete="username" autoCapitalize="none" placeholder="you@example.com" /></Field>
          )}
          <Field label="Password" hint={mode === 'signup' ? 'At least 8 characters' : undefined}>
            <Input value={f.password} onChange={set('password')} type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
          </Field>
          {err && <div className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">{err}</div>}
          <Button tone="primary" size="lg" busy={busy} className="w-full">{mode === 'login' ? 'Sign in' : 'Create account'}</Button>
        </form>
        <p className="mt-6 flex items-start gap-2 pb-6 text-xs text-ink-400"><MapPin size={14} className="mt-0.5 shrink-0" />BiteChez Field records your location while the app is open, so your admin can see visits on the map.</p>
      </div>
    </div>
  )
}

export function PendingScreen({ agent, onCheck }: { agent: Agent; onCheck: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const blocked = agent.status === 'blocked'
  return (
    <div className="pt-safe flex min-h-full flex-col items-center justify-center bg-white px-8 text-center">
      <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className={cn('grid size-20 place-items-center rounded-3xl', blocked ? 'bg-rose-50 text-rose-500' : 'bg-saffron-50 text-saffron-600')}>
        <Hourglass size={34} />
      </motion.div>
      <h1 className="mt-5 text-xl font-extrabold">{blocked ? 'Your login is blocked' : `Thanks, ${agent.name.split(' ')[0]}!`}</h1>
      <p className="mt-2 text-sm text-ink-500">{blocked ? 'Contact your BiteChez admin to get access again.' : 'Your account is waiting for approval. Ask your BiteChez admin to approve you, then tap Check again.'}</p>
      {!blocked && <Button tone="primary" className="mt-6 w-full max-w-xs" busy={busy} onClick={async () => (setBusy(true), await onCheck().finally(() => setBusy(false)))}><RefreshCw size={16} /> Check again</Button>}
      <Button tone="ghost" className="mt-2" onClick={() => useApp.getState().setSession(null)}><LogOut size={16} /> Sign out</Button>
    </div>
  )
}
