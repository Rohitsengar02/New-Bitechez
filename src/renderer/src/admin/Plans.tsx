import { useEffect, useState } from 'react'
import { Plus, Pencil, Archive, ArchiveRestore, Eye, EyeOff, Check, X, CalendarRange } from 'lucide-react'
import { MODULES, moduleInfo, type Module } from '@/lib/modules'
import { Button, Modal, Field, inputCls, Toggle, Badge } from '@/components/ui'
import { cn } from '@/lib/format'
import { useQuery, aapi, act, can, rupees, Loading, ErrorBox, PageHead } from './kit'

type Limits = { outlets: number | null; counters: number | null; staff: number | null; waMessages: number; qrOrdering: boolean; aggregators: boolean; inventory: boolean; crm: boolean; kds: boolean; ai: boolean; modules?: Module[] }
type Plan = { id: string; name: string; blurb: string; tag: string | null; price_monthly: number; price_yearly: number; features: string[]; limits: Limits; is_public: boolean; sort: number; archived: boolean; restaurants: number }

const modsOf = (l: Limits): Module[] => (Array.isArray(l.modules) ? MODULES.filter((m) => l.modules!.includes(m)) : [...MODULES])
const blank: Plan = {
  id: '', name: '', blurb: '', tag: null, price_monthly: 0, price_yearly: 0, features: [], is_public: true, sort: 10, archived: false, restaurants: 0,
  limits: { outlets: 1, counters: 2, staff: 10, waMessages: 500, qrOrdering: true, aggregators: false, inventory: true, crm: true, kds: true, ai: false, modules: MODULES.filter((m) => !['online', 'ai', 'outlets', 'website', 'games', 'payroll'].includes(m)) }
}

export default function Plans() {
  const { data, error, loading, reload } = useQuery<Plan[]>('/plans')
  const [edit, setEdit] = useState<Plan | null>(null)
  const [isNew, setIsNew] = useState(false)
  const mgr = can('manager')
  if (error && !data) return <ErrorBox msg={error} retry={reload} />
  if (loading && !data) return <Loading />
  const plans = data ?? []
  const toggle = (p: Plan, body: Partial<Plan>, msg: string) => act(() => aapi('PATCH', `/plans/${p.id}`, body), msg).then((ok) => { if (ok) void reload() })
  return (
    <>
      <PageHead
        title="Plans & pricing"
        sub="Prices, features, limits and WhatsApp allowances. Restaurants see only the features ticked on their plan. Changes reach the website and sign-up within a minute, and every POS within two minutes."
        actions={mgr && <Button tone="primary" onClick={() => (setEdit({ ...blank, limits: { ...blank.limits } }), setIsNew(true))}><Plus size={16} /> New plan</Button>}
      />
      <TermsCard />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {plans.map((p) => (
          <div key={p.id} className={cn('card flex flex-col p-5', p.archived && 'opacity-60')}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-lg font-extrabold">{p.name}</span>
                  {p.tag && <Badge tone="amber">{p.tag}</Badge>}
                  {!p.is_public && <Badge>hidden</Badge>}
                  {p.archived && <Badge tone="red">archived</Badge>}
                </div>
                <div className="text-xs text-ink-400">id: {p.id} · {p.restaurants} restaurants</div>
              </div>
              {mgr && <button onClick={() => (setEdit(structuredClone(p)), setIsNew(false))} className="grid size-8 place-items-center rounded-lg ring-1 ring-ink-200" aria-label="Edit"><Pencil size={14} /></button>}
            </div>
            <div className="mt-3 flex items-baseline gap-1">
              <span className="text-3xl font-extrabold tracking-tight">{rupees(p.price_monthly)}</span>
              <span className="text-sm text-ink-400">/ month</span>
            </div>
            <div className="text-xs text-ink-500">{rupees(p.price_yearly > 0 ? p.price_yearly : p.price_monthly * 12)} for 12 months{p.price_monthly > 0 && p.price_yearly > 0 && ` · saves ${Math.round((1 - p.price_yearly / (p.price_monthly * 12)) * 100)}%`}</div>
            {p.blurb && <p className="mt-2 text-sm text-ink-500">{p.blurb}</p>}
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              {[['Outlets', p.limits.outlets], ['Counters', p.limits.counters], ['Staff', p.limits.staff], ['WhatsApp / mo', p.limits.waMessages]].map(([l, v]) => (
                <div key={l as string} className="rounded-xl bg-ink-50 p-2">
                  <div className="text-ink-400">{l}</div>
                  <div className="text-sm font-bold">{v === null ? 'Unlimited' : Number(v).toLocaleString('en-IN')}</div>
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {MODULES.map((m) => {
                const on = modsOf(p.limits).includes(m)
                return (
                  <span key={m} className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold', on ? 'bg-brand-50 text-brand-700' : 'bg-ink-50 text-ink-300 line-through')}>
                    {on ? <Check size={11} /> : <X size={11} />}{moduleInfo[m].label}
                  </span>
                )
              })}
            </div>
            {mgr && (
              <div className="mt-auto flex gap-2 pt-4">
                <Button size="sm" onClick={() => toggle(p, { is_public: !p.is_public }, p.is_public ? 'Hidden from pricing page' : 'Shown on pricing page')}>{p.is_public ? <EyeOff size={14} /> : <Eye size={14} />}{p.is_public ? 'Hide' : 'Show'}</Button>
                <Button size="sm" onClick={() => toggle(p, { archived: !p.archived } as Partial<Plan>, p.archived ? 'Plan restored' : 'Plan archived')}>{p.archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}{p.archived ? 'Restore' : 'Archive'}</Button>
              </div>
            )}
          </div>
        ))}
      </div>
      {edit && <PlanEditor plan={edit} isNew={isNew} onClose={() => setEdit(null)} onSaved={() => (setEdit(null), reload())} />}
    </>
  )
}

function NumField({ label, value, onChange, nullable, hint }: { label: string; value: number | null; onChange: (v: number | null) => void; nullable?: boolean; hint?: string }) {
  return (
    <Field label={label} hint={hint}>
      <div className="flex gap-2">
        <input inputMode="numeric" disabled={value === null} value={value ?? ''} onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, '')) || 0)} className={cn(inputCls, value === null && 'bg-ink-50')} placeholder={value === null ? 'Unlimited' : ''} />
        {nullable && (
          <button type="button" onClick={() => onChange(value === null ? 1 : null)} className={cn('shrink-0 rounded-xl px-2 text-[11px] font-bold ring-1', value === null ? 'bg-ink-900 text-white ring-ink-900' : 'text-ink-500 ring-ink-200')}>∞</button>
        )}
      </div>
    </Field>
  )
}

function PlanEditor({ plan, isNew, onClose, onSaved }: { plan: Plan; isNew: boolean; onClose: () => void; onSaved: () => void }) {
  const [p, setP] = useState(plan)
  const [feat, setFeat] = useState(plan.features.join('\n'))
  const L = (k: keyof Limits, v: unknown) => setP({ ...p, limits: { ...p.limits, [k]: v } })
  const [mods, setMods] = useState<Module[]>(modsOf(plan.limits))
  const tick = (m: Module, on: boolean) => setMods(on ? MODULES.filter((x) => x === m || mods.includes(x)) : mods.filter((x) => x !== m))
  const save = async () => {
    const body = {
      name: p.name.trim(), blurb: p.blurb, tag: p.tag?.trim() || null, price_monthly: p.price_monthly, price_yearly: p.price_yearly,
      features: feat.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 20), limits: { ...p.limits, modules: mods }, is_public: p.is_public, sort: p.sort
    }
    const ok = await act(() => (isNew ? aapi('POST', '/plans', { ...body, id: p.id.trim() }) : aapi('PATCH', `/plans/${p.id}`, body)), isNew ? 'Plan created' : 'Plan saved')
    if (ok) onSaved()
  }
  return (
    <Modal open onClose={onClose} wide title={isNew ? 'New plan' : `Edit ${plan.name}`} footer={<Button tone="primary" onClick={save} disabled={p.name.trim().length < 2 || (isNew && !/^[a-z][a-z0-9-]{1,30}$/.test(p.id))}>Save plan</Button>}>
      {!isNew && plan.restaurants > 0 && <div className="mb-3 rounded-xl bg-saffron-50 px-3 py-2 text-xs text-saffron-700">{plan.restaurants} restaurants are on this plan. New limits apply to them at once. New prices apply from their next payment.</div>}
      <div className="grid gap-3 sm:grid-cols-2">
        {isNew && <Field label="Plan id" hint="lowercase, e.g. premium. Cannot change later."><input value={p.id} onChange={(e) => setP({ ...p, id: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} className={inputCls} /></Field>}
        <Field label="Name"><input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} className={inputCls} /></Field>
        <Field label="Badge" hint="e.g. Most popular"><input value={p.tag ?? ''} onChange={(e) => setP({ ...p, tag: e.target.value })} className={inputCls} /></Field>
        <Field label="Sort order"><input inputMode="numeric" value={p.sort} onChange={(e) => setP({ ...p, sort: Number(e.target.value.replace(/[^\d-]/g, '')) || 0 })} className={inputCls} /></Field>
        <div className="sm:col-span-2"><Field label="Short description"><input value={p.blurb} onChange={(e) => setP({ ...p, blurb: e.target.value })} className={inputCls} /></Field></div>
        <NumField label="Price per month (₹, before GST)" value={p.price_monthly} onChange={(v) => setP({ ...p, price_monthly: v ?? 0 })} />
        <NumField label="Price for 12 months (₹, before GST)" value={p.price_yearly} onChange={(v) => setP({ ...p, price_yearly: v ?? 0 })} hint={p.price_monthly ? `0 = 12 × monthly (${rupees(p.price_monthly * 12)}). 24/36/48 months are multiples of this.` : '0 = 12 × the monthly price'} />
        <NumField label="Outlets" value={p.limits.outlets} onChange={(v) => L('outlets', v)} nullable />
        <NumField label="Counters per outlet" value={p.limits.counters} onChange={(v) => L('counters', v)} nullable />
        <NumField label="Staff logins" value={p.limits.staff} onChange={(v) => L('staff', v)} nullable />
        <NumField label="WhatsApp messages per month" value={p.limits.waMessages} onChange={(v) => L('waMessages', v ?? 0)} hint={mods.includes('whatsapp') ? '0 turns WhatsApp automation off for this plan' : 'Tick “WhatsApp bills & messages” below to use this'} />
      </div>
      <div className="mt-4 flex items-center gap-2 text-xs font-semibold text-ink-500">
        <span className="mr-auto">POS features in this plan ({mods.length}/{MODULES.length}) · restaurants see only these</span>
        <button type="button" onClick={() => setMods([...MODULES])} className="font-bold text-brand-600">Tick all</button>
        <button type="button" onClick={() => setMods([])} className="font-bold text-ink-500">Clear</button>
      </div>
      <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
        {MODULES.map((m) => {
          const on = mods.includes(m)
          return (
            <button type="button" key={m} onClick={() => tick(m, !on)} className={cn('flex items-start gap-2.5 rounded-xl px-3 py-2 text-left ring-1 transition', on ? 'bg-brand-50/60 ring-brand-200' : 'ring-ink-100 hover:ring-ink-200')}>
              <span className={cn('mt-0.5 grid size-5 shrink-0 place-items-center rounded-md ring-1', on ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white ring-ink-300')}>{on && <Check size={13} strokeWidth={3} />}</span>
              <span className="min-w-0"><span className="block text-sm font-semibold">{moduleInfo[m].label}</span><span className="block text-[11px] text-ink-400">{moduleInfo[m].desc}</span></span>
            </button>
          )
        })}
      </div>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <div className="flex items-center justify-between rounded-xl px-3 py-2 ring-1 ring-ink-100">
          <span className="text-sm font-semibold">Kitchen display</span>
          <Toggle on={!!p.limits.kds} onChange={(v) => L('kds', v)} label="Kitchen display" />
        </div>
        <div className="flex items-center justify-between rounded-xl px-3 py-2 ring-1 ring-ink-100">
          <span className="text-sm font-semibold">Show on pricing page</span>
          <Toggle on={p.is_public} onChange={(v) => setP({ ...p, is_public: v })} label="Public" />
        </div>
      </div>
      <div className="mt-4">
        <Field label="Extra lines on the pricing page (optional)" hint="One per line, up to 20, e.g. Priority phone support. The ticked features above are listed automatically.">
          <textarea value={feat} onChange={(e) => setFeat(e.target.value)} rows={5} className={cn(inputCls, 'h-auto py-2')} />
        </Field>
      </div>
    </Modal>
  )
}

type Terms = { months: number[]; discounts: Record<string, number>; oneMonth: { enabled: boolean; price: number } }
const NO_ONE_MONTH = { enabled: false, price: 600 }
const ALL_TERMS = [12, 24, 36, 48, 60]

/** Plan lengths on sale everywhere (12 months minimum) and an optional extra discount for each. */
function TermsCard() {
  const { data, reload } = useQuery<{ planTerms?: Terms }>('/settings')
  const owner = can('owner')
  const [t, setT] = useState<Terms | null>(null)
  useEffect(() => {
    if (data) setT(data.planTerms?.months?.length ? { months: data.planTerms.months, discounts: data.planTerms.discounts ?? {}, oneMonth: data.planTerms.oneMonth ?? NO_ONE_MONTH } : { months: [12, 24, 36, 48], discounts: {}, oneMonth: NO_ONE_MONTH })
  }, [data])
  if (!t) return null
  const save = () => act(() => aapi('PUT', '/settings', { planTerms: { months: [...t.months].sort((a, b) => a - b), discounts: Object.fromEntries(t.months.map((m) => [String(m), t.discounts[String(m)] ?? 0])), oneMonth: t.oneMonth } }), 'Plan lengths saved').then((ok) => { if (ok) void reload() })
  return (
    <div className="card mb-4 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <CalendarRange size={18} className="text-brand-600" />
        <div className="mr-auto">
          <div className="font-extrabold">Plan lengths</div>
          <div className="text-xs text-ink-500">Restaurants buy at least 12 months, after the free trial and on every renewal. "Monthly" on the pricing page shows the monthly price with 12 months selected.</div>
        </div>
        {owner && <Button tone="primary" size="sm" onClick={save} disabled={!t.months.length}>Save</Button>}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {ALL_TERMS.map((m) => {
          const on = t.months.includes(m)
          return (
            <div key={m} className={cn('rounded-xl p-2.5 ring-1', on ? 'bg-brand-50/60 ring-brand-200' : 'ring-ink-100')}>
              <div className="flex items-center justify-between gap-2 text-sm font-bold">
                {m} months
                <Toggle on={on} onChange={(v) => owner && setT({ ...t, months: v ? [...t.months, m] : t.months.filter((x) => x !== m) })} label={`${m} months`} />
              </div>
              <div className="mt-2 flex items-center gap-1.5 text-xs text-ink-500">
                Extra off
                <input disabled={!on || !owner} inputMode="numeric" value={t.discounts[String(m)] ?? 0} onChange={(e) => setT({ ...t, discounts: { ...t.discounts, [String(m)]: Math.min(90, Number(e.target.value.replace(/\D/g, '')) || 0) } })} className={cn(inputCls, 'h-8 w-14 px-2 text-center')} />%
              </div>
            </div>
          )
        })}
      </div>
      <div className={cn('mt-3 flex flex-wrap items-center gap-3 rounded-xl p-3 ring-1', t.oneMonth.enabled ? 'bg-saffron-50/70 ring-saffron-200' : 'ring-ink-100')}>
        <div className="mr-auto min-w-[14rem] flex-1">
          <div className="text-sm font-bold">One-month plan</div>
          <div className="text-xs text-ink-500">Lets a restaurant buy 1 month once, before its first 12-month plan, like a paid extended trial. Same price for every plan, plus GST. Once used (or after any paid plan) it is hidden and only the lengths above are offered.</div>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-ink-500">
          ₹
          <input disabled={!t.oneMonth.enabled || !owner} inputMode="numeric" value={t.oneMonth.price} onChange={(e) => setT({ ...t, oneMonth: { ...t.oneMonth, price: Math.min(1_000_000, Number(e.target.value.replace(/\D/g, '')) || 0) } })} className={cn(inputCls, 'h-8 w-20 px-2 text-center')} />
          for 1 month
        </div>
        <Toggle on={t.oneMonth.enabled} onChange={(v) => owner && setT({ ...t, oneMonth: { ...t.oneMonth, enabled: v } })} label="One-month plan" />
      </div>
    </div>
  )
}
