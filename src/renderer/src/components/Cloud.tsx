import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ShieldAlert, Crown, Check, IndianRupee, LogOut, RefreshCw, Phone, Mail, MessageCircle, Smartphone, Link2Off, Loader2, Info, Megaphone, CloudOff } from 'lucide-react'
import { useAccount, usePlans, usePlanTerms, termPrice, errMsg, type PlanInfo } from '@/store/account'
import { TermPicker, PlanFeatures, termLabel } from './PlanTerms'
import { api } from '@/lib/api'
import { cn, inr } from '@/lib/format'
import { Button, Badge } from './ui'

// Screens that only exist for a real (cloud) restaurant account: plan status, payment, WhatsApp linking.

const fmtDate = (ms: number | null) => (ms ? new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '')
const daysLeft = (ms: number | null) => (ms ? Math.ceil((ms - Date.now()) / 86400_000) : null)

// ------------------------------------------------------------------ Cashfree

type CashfreeSdk = { checkout(o: { paymentSessionId: string; redirectTarget: '_modal' }): Promise<{ error?: { message?: string }; paymentDetails?: unknown }> }
let cfLoading: Promise<void> | null = null
function loadCashfree() {
  if ((window as unknown as { Cashfree?: unknown }).Cashfree) return Promise.resolve()
  cfLoading ??= new Promise((res, rej) => {
    const s = document.createElement('script')
    s.src = 'https://sdk.cashfree.com/js/v3/cashfree.js'
    s.onload = () => res()
    s.onerror = () => ((cfLoading = null), rej(new Error('Could not load Cashfree. Check the internet connection.')))
    document.head.appendChild(s)
  })
  return cfLoading
}

/** Opens BiteChez's Cashfree Checkout for any order the server created. True when the checkout reports a payment. */
export async function openCashfree(paymentSessionId: string, mode: string): Promise<boolean> {
  await loadCashfree()
  const make = (window as unknown as { Cashfree: (opts: { mode: 'sandbox' | 'production' }) => CashfreeSdk }).Cashfree
  const r = await make({ mode: mode === 'sandbox' ? 'sandbox' : 'production' }).checkout({ paymentSessionId, redirectTarget: '_modal' })
  return !(r.error && !r.paymentDetails)
}

export type PlanPayResult = 'paid' | 'cancelled'
/** The bank took the payment but has not confirmed it yet. The webhook turns the plan on when it does. */
export class PaymentPending extends Error {}
export const PAY_CANCELLED_MSG = 'Payment was cancelled or did not go through. No money was taken. You can try again.'

/** Opens Cashfree Checkout for a plan and term with any session token (sign-up uses the new account's token
 *  before the app signs in). 'paid' only once our server has confirmed the money with Cashfree; 'cancelled'
 *  when the payer closed the checkout, the payment failed, or the bank declined. Throws only when the bank is
 *  still confirming after a while (the webhook turns the plan on by itself then). */
export async function checkoutPlan(token: string, planId: string, months: number, coupon?: string): Promise<PlanPayResult> {
  const o = await api('POST', '/api/billing/checkout', { token, body: { planId, months, ...(coupon ? { coupon } : {}) } })
  await loadCashfree()
  const make = (window as unknown as { Cashfree: (opts: { mode: 'sandbox' | 'production' }) => CashfreeSdk }).Cashfree
  const verify = () => api<{ status: string }>('POST', '/api/billing/verify', { token, body: { orderId: o.orderId } })
  const result = await make({ mode: o.mode === 'sandbox' ? 'sandbox' : 'production' }).checkout({ paymentSessionId: o.paymentSessionId, redirectTarget: '_modal' })
  if (result.error && !result.paymentDetails) {
    // Closed by the payer or failed: still ask the server once, in case the money went through just before closing.
    const v = await verify().catch(() => ({ status: 'pending' }))
    return v.status === 'paid' ? 'paid' : 'cancelled'
  }
  // The checkout says a payment happened. The bank can take a few seconds to confirm, so check a few times.
  for (let i = 0; i < 6; i++) {
    const v = await verify().catch(() => ({ status: 'pending' }))
    if (v.status === 'paid') return 'paid'
    // Every attempt on this order failed or was dropped (the server asks Cashfree, never the browser).
    if (v.status === 'failed') return 'cancelled'
    await new Promise((r) => setTimeout(r, 2500))
  }
  throw new PaymentPending('Payment is still being confirmed by the bank. Your plan will turn on by itself within a few minutes.')
}

/** Opens Cashfree Checkout for a plan and term (12, 24, 36 or 48 months, or the one-month plan). Resolves true when
 *  the server has confirmed the payment and the plan is active. The server prices the term itself and refuses anything else. */
export async function payForPlan(planId: string, months: number, coupon?: string): Promise<boolean> {
  const a = useAccount.getState().account
  if (!a) return false
  if ((await checkoutPlan(a.token, planId, months, coupon)) !== 'paid') return false
  await useAccount.getState().refresh()
  return true
}

export function PlanCards({ current, onDone, compact }: { current?: string; onDone?: () => void; compact?: boolean }) {
  const plans = usePlans()
  const terms = usePlanTerms()
  const [months, setMonths] = useState(terms.months[0] ?? 12)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const pay = async (p: PlanInfo) => {
    setBusy(p.id)
    setErr('')
    try {
      if (await payForPlan(p.id, months)) onDone?.()
      else setErr(PAY_CANCELLED_MSG)
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy('')
    }
  }
  if (!plans) return <div className="grid h-32 place-items-center"><Loader2 className="animate-spin text-brand-500" /></div>
  return (
    <div>
      <TermPicker value={months} onChange={setMonths} className="mb-4" />
      <div className={cn('grid gap-3', compact ? 'sm:grid-cols-3' : 'md:grid-cols-3')}>
        {plans.filter((p) => p.price_monthly > 0 || p.id === current).map((p) => {
          const t = termPrice(p, months, terms)
          const isCurrent = p.id === current
          return (
            <div key={p.id} className={cn('flex flex-col rounded-2xl bg-white p-4 ring-1', p.tag ? 'ring-2 ring-brand-400' : 'ring-ink-200')}>
              <div className="flex items-center gap-2 font-extrabold">{p.name}{p.tag && <Badge tone="amber">{p.tag}</Badge>}{isCurrent && <Badge tone="green">Current</Badge>}</div>
              <div className="mt-1 text-xs text-ink-500">{p.blurb}</div>
              <div className="mt-3 flex items-baseline gap-1"><span className="flex items-center text-2xl font-extrabold"><IndianRupee size={18} strokeWidth={2.6} />{t.perMonth.toLocaleString('en-IN')}</span><span className="text-xs text-ink-400">/month + GST</span></div>
              <div className="text-xs font-semibold text-ink-500">{inr(t.base)} for {termLabel(months)}{t.off > 0 ? ` (${t.pct}% off)` : ''}</div>
              {!compact && <PlanFeatures plan={p} max={8} className="mt-3 flex-1" />}
              <div className="mt-2 text-xs text-ink-500">{p.limits.waMessages ? `${p.limits.waMessages.toLocaleString('en-IN')} WhatsApp messages / month` : 'No WhatsApp messages'}</div>
              <Button tone="primary" className="mt-3 w-full" disabled={!!busy || t.base <= 0} onClick={() => pay(p)}>{busy === p.id ? <Loader2 size={16} className="animate-spin" /> : isCurrent ? `Renew for ${termLabel(months)}` : `Choose ${termLabel(months)}`}</Button>
            </div>
          )
        })}
      </div>
      <div className="mt-3 flex items-center justify-center gap-1.5 text-xs text-ink-500"><Check size={13} className="text-brand-500" /> Paid time starts after your free trial or current plan ends, so no day is lost.</div>
      {err && <div className="mt-3 rounded-xl bg-rose-50 px-3 py-2.5 text-sm font-semibold text-rose-600">{err}</div>}
    </div>
  )
}

// ------------------------------------------------------------------ gate

/** Blocks billing when the restaurant is suspended or its trial or plan ran out. */
export function AccountGate() {
  const a = useAccount((s) => s.account)
  const refresh = useAccount((s) => s.refresh)
  const logout = useAccount((s) => s.logout)
  const [checking, setChecking] = useState(false)
  if (!a || a.access.ok) return null
  const canPay = (a.access.code === 'trial_ended' || a.access.code === 'payment_due') && a.owner.role === 'owner'
  return (
    <div className="fixed inset-0 z-[80] overflow-y-auto bg-ink-900/70 p-4 backdrop-blur-sm">
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="mx-auto mt-[6vh] w-full max-w-3xl rounded-3xl bg-white p-6 shadow-2xl">
        <div className="flex items-start gap-3">
          <span className={cn('grid size-12 shrink-0 place-items-center rounded-2xl', canPay ? 'bg-saffron-50 text-saffron-600' : 'bg-rose-50 text-rose-600')}>{canPay ? <Crown size={24} /> : <ShieldAlert size={24} />}</span>
          <div>
            <h2 className="text-xl font-extrabold">{a.access.code === 'suspended' ? `${a.restaurant.name} is paused` : canPay ? 'Choose a plan to keep billing' : 'Account not active'}</h2>
            <p className="mt-1 text-ink-500">{a.access.reason}</p>
            <p className="mt-1 text-xs text-ink-400">Your bills, menu and customers are safe. Everything opens again as soon as the account is active.</p>
          </div>
        </div>
        {canPay && <div className="mt-5"><PlanCards current={a.planId} onDone={refresh} /></div>}
        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-ink-100 pt-4 text-sm">
          {a.platform.supportPhone && <a href={`tel:${a.platform.supportPhone}`} className="flex items-center gap-1.5 rounded-xl px-3 py-2 font-bold text-ink-700 ring-1 ring-ink-200"><Phone size={15} /> {a.platform.supportPhone}</a>}
          {a.platform.supportEmail && <a href={`mailto:${a.platform.supportEmail}`} className="flex items-center gap-1.5 rounded-xl px-3 py-2 font-bold text-ink-700 ring-1 ring-ink-200"><Mail size={15} /> {a.platform.supportEmail}</a>}
          <Button className="ml-auto" onClick={async () => (setChecking(true), await refresh(), setChecking(false))}><RefreshCw size={15} className={checking ? 'animate-spin' : ''} /> Check again</Button>
          <Button onClick={() => (void logout(), (location.hash = '/login'))}><LogOut size={15} /> Sign out</Button>
        </div>
      </motion.div>
    </div>
  )
}

/** One line above the header: platform announcement, trial ending, or offline. */
export function AccountBanner() {
  const a = useAccount((s) => s.account)
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(navigator.onLine)
    window.addEventListener('online', on)
    window.addEventListener('offline', on)
    return () => (window.removeEventListener('online', on), window.removeEventListener('offline', on))
  }, [])
  if (!a) return null
  const left = a.status === 'trial' ? daysLeft(a.trialEnds) : a.status === 'active' || a.status === 'past_due' ? daysLeft(a.periodEnd) : null
  const ann = a.platform.announcement
  let msg: React.ReactNode = null
  let tone = 'bg-brand-600 text-white'
  if (!online) (msg = <><CloudOff size={14} /> Offline. Billing keeps working; changes sync when the internet is back.</>), (tone = 'bg-ink-800 text-white')
  else if (ann?.active && ann.text) (msg = <><Megaphone size={14} /> {ann.text}</>), (tone = ann.tone === 'warn' ? 'bg-saffron-400 text-ink-900' : ann.tone === 'success' ? 'bg-brand-600 text-white' : 'bg-brand-900 text-white')
  else if (left !== null && left <= 5 && left >= 0)
    (msg = <><Info size={14} /> {a.status === 'trial' ? 'Free trial' : 'Your plan'} ends in {left} day{left === 1 ? '' : 's'} ({fmtDate(a.status === 'trial' ? a.trialEnds : a.periodEnd)}). <button onClick={() => (location.hash = '/app', window.dispatchEvent(new CustomEvent('bitechez:go', { detail: ['subscription'] })))} className="font-extrabold underline">Choose a plan</button></>), (tone = 'bg-saffron-400 text-ink-900')
  if (!msg) return null
  return <div className={cn('flex shrink-0 items-center justify-center gap-1.5 px-3 py-1.5 text-center text-xs font-semibold', tone)}>{msg}</div>
}

// ------------------------------------------------------------------ subscription (Settings tab)

export function Subscription() {
  const a = useAccount((s) => s.account)
  const refresh = useAccount((s) => s.refresh)
  const [payments, setPayments] = useState<{ id: string; plan_id: string; cycle: string; amount: number; status: string; method: string; paid_at: string | null; created_at: string; period_end: string | null }[]>([])
  useEffect(() => {
    if (!a) return
    void refresh()
    api('GET', '/api/billing', { token: a.token }).then((r) => setPayments(r.payments)).catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a?.token])
  if (!a) return <div className="card p-6 text-sm text-ink-500">Plans and payments appear here for a signed-in restaurant. You are viewing the live demo.</div>
  const until = a.status === 'trial' ? a.trialEnds : a.periodEnd
  return (
    <div className="space-y-4">
      <div className="card grid gap-4 p-5 sm:grid-cols-4">
        <div><div className="text-xs text-ink-400">Plan</div><div className="text-lg font-extrabold">{a.plan?.name ?? a.planId}</div></div>
        <div><div className="text-xs text-ink-400">Status</div><div className="text-lg font-extrabold capitalize">{a.status.replace('_', ' ')}</div></div>
        <div><div className="text-xs text-ink-400">{a.status === 'trial' ? 'Trial ends' : 'Renews / ends'}</div><div className="text-lg font-extrabold">{fmtDate(until) || '—'}</div></div>
        <div><div className="text-xs text-ink-400">WhatsApp this month</div><div className="text-lg font-extrabold">{a.wa.used.toLocaleString('en-IN')} / {a.wa.limit.toLocaleString('en-IN')}</div></div>
      </div>
      <div className="card p-5">
        <div className="mb-3 font-extrabold">Change or renew plan</div>
        {a.owner.role === 'owner' ? <PlanCards current={a.planId} onDone={refresh} compact /> : <p className="text-sm text-ink-500">Only the owner can change the plan.</p>}
      </div>
      <div className="card overflow-hidden">
        <div className="border-b border-ink-100 px-5 py-3 font-extrabold">Payments</div>
        {payments.length === 0 ? <div className="p-5 text-sm text-ink-400">No payments yet.</div> : (
          <div className="divide-y divide-ink-100">
            {payments.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                <span className="font-bold capitalize">{p.plan_id} · {p.cycle}</span>
                <Badge tone={p.status === 'paid' ? 'green' : p.status === 'pending' ? 'amber' : 'gray'}>{p.status}</Badge>
                <span className="text-ink-400">{new Date(p.paid_at ?? p.created_at).toLocaleDateString('en-IN')}</span>
                <span className="ml-auto font-extrabold">{inr(p.amount)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ WhatsApp linking

type WaInfo = { configured: boolean; status: string; phone: string | null; name: string | null; limit: number; used: number }

/** Scan-to-link card for the restaurant's own WhatsApp number (WhatsApp › Linked devices). */
export function WhatsAppConnect() {
  const a = useAccount((s) => s.account)
  const [info, setInfo] = useState<WaInfo | null>(null)
  const [qr, setQr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const poll = useRef<ReturnType<typeof setInterval> | undefined>(undefined)

  const load = async () => {
    if (!a) return
    try {
      const r = await api<WaInfo>('GET', '/api/wa', { token: a.token })
      setInfo(r)
      useAccount.setState((s) => (s.account ? { account: { ...s.account, wa: { status: r.status, phone: r.phone, limit: r.limit, used: r.used } } } : {}))
    } catch (e) {
      setErr(errMsg(e))
    }
  }
  useEffect(() => {
    void load()
    return () => clearInterval(poll.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a?.token])

  const startPolling = () => {
    clearInterval(poll.current)
    let n = 0
    poll.current = setInterval(async () => {
      if (!a || ++n > 100) return clearInterval(poll.current)
      try {
        const r = await api<{ qr: string | null; status: string; phone: string | null }>('GET', '/api/wa/qr', { token: a.token })
        setQr(r.qr)
        setInfo((i) => (i ? { ...i, status: r.status, phone: r.phone ?? i.phone } : i))
        if (r.status === 'ready') {
          clearInterval(poll.current)
          setQr(null)
          void load()
        }
      } catch {
        /* keep trying */
      }
    }, 3000)
  }

  const connect = async () => {
    if (!a) return
    setBusy(true)
    setErr('')
    try {
      await api('POST', '/api/wa/connect', { token: a.token, timeoutMs: 70_000 })
      startPolling()
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  const disconnect = async () => {
    if (!a || !confirmUnlink()) return
    setBusy(true)
    try {
      await api('POST', '/api/wa/disconnect', { token: a.token })
      await load()
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  if (!a) return null
  const ready = info?.status === 'ready'
  const pct = info && info.limit ? Math.min(100, Math.round((info.used / info.limit) * 100)) : 0
  return (
    <div className="card mb-4 overflow-hidden">
      <div className="flex flex-col gap-4 p-5 md:flex-row md:items-start">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="grid size-10 place-items-center rounded-xl bg-[#e7f8ee] text-[#16a34a]"><MessageCircle size={20} /></span>
            <div>
              <div className="font-extrabold">WhatsApp automation</div>
              <div className="text-xs text-ink-500">{ready ? <>Linked to <b>+{info?.phone}</b>{info?.name ? ` (${info.name})` : ''}</> : 'Link your restaurant number to send bills, order updates and offers automatically.'}</div>
            </div>
            <Badge tone={ready ? 'green' : info?.status === 'qr_ready' ? 'amber' : 'gray'} dot className="ml-auto">{ready ? 'Connected' : info?.status === 'qr_ready' ? 'Waiting for scan' : info?.status === 'authenticating' ? 'Linking…' : 'Not connected'}</Badge>
          </div>
          {info && (
            <div className="mt-4">
              <div className="mb-1 flex justify-between text-xs font-semibold text-ink-500"><span>Messages this month</span><span>{info.used.toLocaleString('en-IN')} of {info.limit.toLocaleString('en-IN')}</span></div>
              <div className="h-2 overflow-hidden rounded-full bg-ink-100"><motion.div initial={{ width: 0 }} animate={{ width: `${pct}%` }} className={cn('h-full rounded-full', pct > 90 ? 'bg-rose-500' : 'bg-brand-500')} /></div>
            </div>
          )}
          {!ready && (
            <ol className="mt-4 space-y-1.5 text-sm text-ink-600">
              <li className="flex gap-2"><span className="grid size-5 shrink-0 place-items-center rounded-full bg-ink-100 text-[11px] font-bold">1</span>Tap <b>Show QR code</b>.</li>
              <li className="flex gap-2"><span className="grid size-5 shrink-0 place-items-center rounded-full bg-ink-100 text-[11px] font-bold">2</span>On the restaurant phone open WhatsApp › <b>Settings › Linked devices › Link a device</b>.</li>
              <li className="flex gap-2"><span className="grid size-5 shrink-0 place-items-center rounded-full bg-ink-100 text-[11px] font-bold">3</span>Scan the code. Automations start sending right away.</li>
            </ol>
          )}
          <p className="mt-3 flex gap-1.5 text-xs text-ink-400"><Info size={13} className="mt-0.5 shrink-0" />Use a number your guests know. Send to people who ordered from you; bulk messages to strangers can get a number blocked by WhatsApp.</p>
          {err && <div className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-600">{err}</div>}
          <div className="mt-4 flex flex-wrap gap-2">
            {ready ? (
              <Button onClick={disconnect} disabled={busy}><Link2Off size={15} /> Unlink number</Button>
            ) : (
              <Button tone="primary" onClick={connect} disabled={busy || a.owner.role !== 'owner'}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Smartphone size={15} />} Show QR code</Button>
            )}
            <Button onClick={load}><RefreshCw size={15} /> Refresh</Button>
          </div>
        </div>
        <AnimatePresence>
          {!ready && (qr || info?.status === 'qr_ready' || info?.status === 'initializing') && (
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className="mx-auto w-60 shrink-0 rounded-2xl bg-white p-3 text-center ring-1 ring-ink-200">
              {qr ? <img src={qr} alt="WhatsApp link QR code" className="aspect-square w-full" /> : <div className="grid aspect-square w-full place-items-center"><Loader2 className="animate-spin text-brand-500" /></div>}
              <div className="mt-2 text-xs text-ink-500">{qr ? 'Scan with WhatsApp on the restaurant phone. The code refreshes on its own.' : 'Preparing the code…'}</div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

function confirmUnlink() {
  // A plain confirm would block the POS on some kiosks; a second tap within 4 seconds confirms instead.
  const now = Date.now()
  const last = Number(sessionStorage.getItem('wa-unlink') ?? 0)
  sessionStorage.setItem('wa-unlink', String(now))
  if (now - last < 4000) return true
  alertOnce()
  return false
}
function alertOnce() {
  window.dispatchEvent(new CustomEvent('bitechez:toast', { detail: { title: 'Tap Unlink again to confirm', tone: 'warn' } }))
}
