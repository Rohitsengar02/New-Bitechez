import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { Crown, Check, IndianRupee, Loader2, CalendarClock, MessageCircle, Users, Store, MonitorSmartphone, Receipt, RefreshCw, ShieldCheck, Sparkles, Phone, Mail } from 'lucide-react'
import { useAccount, usePlans, useTrialDays, usePlanTerms, termPrice, yearPrice, errMsg, type PlanInfo } from '@/store/account'
import { TermPicker, PlanFeatures, termLabel, useOneMonth } from '@/components/PlanTerms'
import { useDirectory } from '@/store/directory'
import { payForPlan, PAY_CANCELLED_MSG } from '@/components/Cloud'
import { api } from '@/lib/api'
import { Page, Badge, Button, Modal } from '@/components/ui'
import { cn, inr } from '@/lib/format'

// Subscription & plan: what the restaurant is on, how much of it they use, upgrade or renew with Cashfree,
// and their payment history. Prices come live from the BiteChez admin panel.

type Payment = { id: string; plan_id: string; cycle: string; months?: number | null; amount: number; status: string; method: string; paid_at: string | null; created_at: string; period_end: string | null }

const fmt = (ms: number | string | null | undefined) => (ms ? new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—')
const statusTone = { trial: 'amber', active: 'green', past_due: 'red', suspended: 'red', cancelled: 'gray' } as const
const statusLabel = { trial: 'Free trial', active: 'Active', past_due: 'Payment due', suspended: 'Suspended', cancelled: 'Closed' } as const

function Usage({ icon, label, used, limit }: { icon: React.ReactNode; label: string; used: number; limit: number | null }) {
  const pct = limit ? Math.min(100, (used / limit) * 100) : 0
  return (
    <div className="rounded-2xl bg-white p-4 ring-1 ring-ink-100">
      <div className="flex items-center gap-2 text-xs font-semibold text-ink-500"><span className="text-brand-600">{icon}</span>{label}</div>
      <div className="mt-1.5 text-xl font-extrabold tabular">{used.toLocaleString('en-IN')}<span className="text-sm font-semibold text-ink-400"> / {limit === null ? 'Unlimited' : limit.toLocaleString('en-IN')}</span></div>
      {limit !== null && limit > 0 && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink-100">
          <motion.div initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.8 }} className={cn('h-full rounded-full', limit !== null && used > limit ? 'bg-rose-500' : pct >= 90 ? 'bg-saffron-400' : 'bg-brand-500')} />
        </div>
      )}
    </div>
  )
}

const limitLines = (p: PlanInfo) => [
  p.limits.outlets === null ? 'Unlimited outlets' : `${p.limits.outlets} outlet${p.limits.outlets === 1 ? '' : 's'}`,
  p.limits.counters === null ? 'Unlimited counters' : `${p.limits.counters} billing counter${p.limits.counters === 1 ? '' : 's'}`,
  p.limits.staff === null ? 'Unlimited staff' : `Up to ${p.limits.staff} staff`,
  p.limits.waMessages ? `${p.limits.waMessages.toLocaleString('en-IN')} WhatsApp messages / month` : 'No WhatsApp messages'
]

export default function Subscription() {
  const a = useAccount((s) => s.account)
  const refresh = useAccount((s) => s.refresh)
  const plans = usePlans()
  const trialDays = useTrialDays()
  const staffCount = useDirectory((s) => s.staff.filter((m) => m.active).length)
  const terms = usePlanTerms()
  const oneMonth = useOneMonth()
  const [months, setMonths] = useState(terms.months[0] ?? 12)
  const [payments, setPayments] = useState<Payment[]>([])
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [ok, setOk] = useState('')
  const [confirmFree, setConfirmFree] = useState<PlanInfo | null>(null)
  const [loadingPays, setLoadingPays] = useState(true)

  const loadPayments = () => {
    if (!a) return
    setLoadingPays(true)
    api<{ payments: Payment[] }>('GET', '/api/billing', { token: a.token })
      .then((r) => setPayments(r.payments))
      .catch(() => {})
      .finally(() => setLoadingPays(false))
  }
  useEffect(() => {
    if (!a) return
    void refresh()
    loadPayments()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a?.token])

  if (!a)
    return (
      <Page title="Subscription">
        <div className="card p-6 text-sm text-ink-500">Your plan, upgrades and payments show here once you sign in with your restaurant account. You are viewing the live demo.</div>
      </Page>
    )

  const isOwner = a.owner.role === 'owner'
  const until = a.status === 'trial' ? a.trialEnds : a.periodEnd
  const left = until ? Math.ceil((until - Date.now()) / 86400_000) : null
  const span = a.status === 'trial' ? trialDays : a.billing === 'yearly' ? 365 : 30
  const lastPaid = payments.find((x) => x.status === 'paid')
  const current = a.plan
  const pay = async (p: PlanInfo) => {
    setBusy(p.id)
    setErr('')
    setOk('')
    try {
      if (await payForPlan(p.id, months)) {
        setOk(`${p.name} is active for ${termLabel(months)}. Thank you!`)
        loadPayments()
      } else setErr(PAY_CANCELLED_MSG)
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy('')
    }
  }
  const goFree = async (p: PlanInfo) => {
    setConfirmFree(null)
    setBusy(p.id)
    setErr('')
    try {
      await api('POST', '/api/billing/free', { token: a.token, body: { planId: p.id } })
      await refresh()
      setOk(`You are now on the free ${p.name} plan.`)
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy('')
    }
  }
  const list = [...(plans ?? [])].sort((x, y) => x.price_monthly - y.price_monthly)
  const rank = (p: PlanInfo) => p.price_monthly
  const currentRank = current ? rank(current) : 0

  return (
    <Page title="Subscription" actions={<Button onClick={() => (void refresh(), loadPayments())}><RefreshCw size={15} /> <span className="hidden sm:inline">Refresh</span></Button>}>
      <div className="grid gap-4 xl:grid-cols-[1.1fr_1fr]">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-700 via-brand-800 to-brand-900 p-5 text-white shadow-(--shadow-lift) sm:p-6">
          <div className="absolute -top-16 -right-16 size-56 rounded-full border-[30px] border-white/5" />
          <div className="relative flex flex-wrap items-start gap-3">
            <span className="grid size-12 place-items-center rounded-2xl bg-white/10 text-saffron-300 ring-1 ring-white/15"><Crown size={24} /></span>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-brand-100/70">Current plan</div>
              <div className="text-2xl font-extrabold tracking-tight">{current?.name ?? a.planId}</div>
              <div className="text-sm text-brand-100/80">{current?.blurb}</div>
            </div>
            <Badge tone={statusTone[a.status]} dot>{statusLabel[a.status]}</Badge>
          </div>
          <div className="relative mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div><div className="text-[11px] text-brand-100/70">{a.status === 'trial' ? 'Trial ends' : current?.price_monthly ? 'Renews on' : 'Valid'}</div><div className="font-extrabold">{current?.price_monthly || a.status === 'trial' ? fmt(until) : 'Forever'}</div></div>
            <div><div className="text-[11px] text-brand-100/70">Billing</div><div className="font-extrabold">{!current?.price_monthly ? 'Free' : lastPaid ? termLabel(lastPaid.months ?? (lastPaid.cycle === 'yearly' ? 12 : 1)) : a.status === 'trial' ? `${trialDays}-day trial` : 'Yearly'}</div></div>
            <div className="col-span-2 sm:col-span-1"><div className="text-[11px] text-brand-100/70">Price</div><div className="flex items-center font-extrabold"><IndianRupee size={14} strokeWidth={2.6} />{(current ? yearPrice(current) : 0).toLocaleString('en-IN')}<span className="ml-1 text-xs font-semibold text-brand-100/70">/year</span></div></div>
          </div>
          {left !== null && (current?.price_monthly || a.status === 'trial') ? (
            <div className="relative mt-4">
              <div className="mb-1 flex justify-between text-[11px] font-semibold text-brand-100/80"><span><CalendarClock size={12} className="mr-1 inline" />{left > 0 ? `${left} day${left === 1 ? '' : 's'} left` : 'Expired'}</span><span>{fmt(until)}</span></div>
              <div className="h-2 overflow-hidden rounded-full bg-white/10"><motion.div initial={{ width: 0 }} animate={{ width: `${Math.max(3, Math.min(100, (Math.max(0, left) / span) * 100))}%` }} transition={{ duration: 0.9 }} className={cn('h-full rounded-full', left <= 5 ? 'bg-saffron-400' : 'bg-brand-300')} /></div>
            </div>
          ) : null}
          {isOwner && current && current.price_monthly > 0 && (
            <div className="relative mt-5 flex flex-wrap gap-2">
              <button disabled={!!busy || !a.platform.payments} onClick={() => pay(current)} className="flex h-10 items-center gap-2 rounded-xl bg-saffron-400 px-4 text-sm font-extrabold text-ink-900 transition hover:bg-saffron-300 disabled:opacity-60">{busy === current.id ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />} {a.status === 'trial' ? `Pay for ${current.name} · ${termLabel(months)}` : `Renew for ${termLabel(months)}`}</button>
            </div>
          )}
        </motion.div>

        <div className="grid grid-cols-2 gap-3">
          <Usage icon={<MessageCircle size={15} />} label="WhatsApp this month" used={a.wa.used} limit={a.wa.limit} />
          <Usage icon={<Users size={15} />} label="Staff" used={staffCount} limit={current?.limits.staff ?? null} />
          <Usage icon={<Store size={15} />} label="Outlets" used={a.outlets.length} limit={current?.limits.outlets ?? null} />
          <Usage icon={<MonitorSmartphone size={15} />} label="Billing counters" used={1} limit={current?.limits.counters ?? null} />
        </div>
      </div>

      {(err || ok) && <div className={cn('mt-4 rounded-2xl px-4 py-3 text-sm font-semibold', err ? 'bg-rose-50 text-rose-600' : 'bg-brand-50 text-brand-800')}>{err || ok}</div>}
      {!a.platform.payments && isOwner && <div className="mt-4 rounded-2xl bg-saffron-50 px-4 py-3 text-sm font-semibold text-saffron-700">Online payment is not switched on yet. Contact BiteChez support to change or renew your plan.</div>}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <div className="text-lg font-extrabold">Plans</div>
          <div className="text-xs text-ink-500">{isOwner ? `Plans are bought for ${terms.months.join(', ')} months${oneMonth ? `, or 1 month once for ₹${terms.oneMonth?.price}` : ''}. Paid time starts after your trial or current plan.` : 'Only the owner can change the plan.'} GST is added at checkout.</div>
        </div>
        <TermPicker value={months} onChange={setMonths} className="w-full sm:w-auto" />
      </div>

      {!plans ? (
        <div className="mt-3 grid gap-3 md:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="h-80 animate-pulse rounded-3xl bg-ink-100" />)}</div>
      ) : (
        <div className={cn('mt-3 grid gap-3', list.length >= 4 ? 'md:grid-cols-2 xl:grid-cols-4' : 'md:grid-cols-3')}>
          {list.map((p, i) => {
            const t = termPrice(p, months, terms)
            const isCurrent = p.id === current?.id
            const free = p.price_monthly <= 0
            const up = rank(p) > currentRank
            const label = isCurrent ? (free ? 'Your plan' : a.status === 'trial' ? 'Pay and keep' : 'Renew') : free ? 'Move to free' : up ? `Upgrade to ${p.name}` : `Switch to ${p.name}`
            return (
              <motion.div key={p.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} className={cn('relative flex flex-col rounded-3xl bg-white p-5 ring-1', isCurrent ? 'ring-2 ring-brand-500' : p.tag ? 'ring-2 ring-saffron-300' : 'ring-ink-200')}>
                {(isCurrent || p.tag) && <span className={cn('absolute -top-2.5 left-5 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold', isCurrent ? 'bg-brand-500 text-white' : 'bg-saffron-400 text-ink-900')}>{isCurrent ? 'Current plan' : p.tag}</span>}
                <div className="text-lg font-extrabold">{p.name}</div>
                <div className="text-xs text-ink-500">{p.blurb}</div>
                <div className="mt-3 flex items-baseline gap-1"><span className="flex items-center text-3xl font-extrabold tracking-tight"><IndianRupee size={22} strokeWidth={2.6} />{(free ? 0 : t.perMonth).toLocaleString('en-IN')}</span><span className="text-xs font-semibold text-ink-400">{free ? 'forever' : '/month'}</span></div>
                {!free && <div className="text-xs font-semibold text-ink-500">{inr(t.base)} for {termLabel(months)} + GST{t.save > 0 ? <span className="font-bold text-brand-600"> · save {inr(t.save)}</span> : null}</div>}
                <ul className="mt-4 space-y-1.5 text-[13px] text-ink-600">
                  {limitLines(p).map((f) => <li key={f} className="flex gap-1.5"><Check size={14} className="mt-0.5 shrink-0 text-brand-500" />{f}</li>)}
                </ul>
                <div className="mt-3 border-t border-ink-100 pt-3 text-[11px] font-bold uppercase tracking-wide text-ink-400">Features</div>
                <PlanFeatures plan={p} all className="mt-2 flex-1" />
                {p.features.length > 0 && <ul className="mt-3 space-y-1 text-xs text-ink-500">{p.features.slice(0, 6).map((f) => <li key={f}>• {f}</li>)}</ul>}
                {isOwner && (
                  <Button
                    tone={isCurrent || up ? 'primary' : 'secondary'}
                    className="mt-4 w-full"
                    disabled={!!busy || (isCurrent && free) || (!free && !a.platform.payments)}
                    onClick={() => (free ? setConfirmFree(p) : pay(p))}
                  >
                    {busy === p.id ? <Loader2 size={16} className="animate-spin" /> : up && !isCurrent ? <Sparkles size={15} /> : null} {label}
                  </Button>
                )}
              </motion.div>
            )
          })}
        </div>
      )}

      <div className="card mt-6 overflow-hidden">
        <div className="flex items-center gap-2 border-b border-ink-100 px-5 py-3 font-extrabold"><Receipt size={17} className="text-brand-600" /> Payment history</div>
        {loadingPays ? (
          <div className="grid h-24 place-items-center"><Loader2 className="animate-spin text-brand-500" /></div>
        ) : !payments.length ? (
          <div className="p-5 text-sm text-ink-400">No payments yet.</div>
        ) : (
          <div className="divide-y divide-ink-100">
            {payments.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm">
                <span className="font-bold capitalize">{(plans ?? []).find((x) => x.id === p.plan_id)?.name ?? p.plan_id} · {p.months ? termLabel(p.months) : p.cycle}</span>
                <Badge tone={p.status === 'paid' ? 'green' : p.status === 'pending' ? 'amber' : 'gray'}>{p.status}</Badge>
                <span className="text-ink-400">{fmt(p.paid_at ?? p.created_at)}{p.period_end ? ` · valid till ${fmt(p.period_end)}` : ''}</span>
                <span className="ml-auto font-extrabold tabular">{inr(p.amount)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 text-sm text-ink-500">
        <ShieldCheck size={16} className="text-brand-600" /> Payments are handled by Cashfree. Your bills, menu and customers stay safe whatever plan you are on.
        {a.platform.supportPhone && <a href={`tel:${a.platform.supportPhone}`} className="ml-auto flex items-center gap-1 font-bold text-ink-700"><Phone size={14} /> {a.platform.supportPhone}</a>}
        {a.platform.supportEmail && <a href={`mailto:${a.platform.supportEmail}`} className="flex items-center gap-1 font-bold text-ink-700"><Mail size={14} /> {a.platform.supportEmail}</a>}
      </div>

      <Modal open={!!confirmFree} onClose={() => setConfirmFree(null)} title={`Move to ${confirmFree?.name ?? 'the free plan'}?`} footer={<div className="flex flex-wrap items-center justify-end gap-2"><Button onClick={() => setConfirmFree(null)}>Cancel</Button><Button tone="primary" onClick={() => confirmFree && goFree(confirmFree)}>Move to free plan</Button></div>}>
        <p className="text-sm text-ink-600">Features and limits change to the free plan right away.{current?.price_monthly && a.status !== 'trial' && left && left > 0 ? ` You give up the ${left} paid day${left === 1 ? '' : 's'} left on ${current.name}.` : ''} You can upgrade again any time.</p>
      </Modal>
    </Page>
  )
}
