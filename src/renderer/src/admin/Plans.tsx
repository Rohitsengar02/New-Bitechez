import { useState } from 'react'
import { Plus, Pencil, Archive, ArchiveRestore, Eye, EyeOff, Check, X } from 'lucide-react'
import { Button, Modal, Field, inputCls, Toggle, Badge } from '@/components/ui'
import { cn } from '@/lib/format'
import { useQuery, aapi, act, can, rupees, Loading, ErrorBox, PageHead } from './kit'

type Limits = { outlets: number | null; counters: number | null; staff: number | null; waMessages: number; qrOrdering: boolean; aggregators: boolean; inventory: boolean; crm: boolean; kds: boolean; ai: boolean }
type Plan = { id: string; name: string; blurb: string; tag: string | null; price_monthly: number; price_yearly: number; features: string[]; limits: Limits; is_public: boolean; sort: number; archived: boolean; restaurants: number }

const FEATURES: [keyof Limits, string][] = [['qrOrdering', 'QR table ordering'], ['aggregators', 'Swiggy / Zomato orders'], ['inventory', 'Inventory & recipes'], ['crm', 'Customers & loyalty'], ['kds', 'Kitchen display'], ['ai', 'AI insights']]
const blank: Plan = {
  id: '', name: '', blurb: '', tag: null, price_monthly: 0, price_yearly: 0, features: [], is_public: true, sort: 10, archived: false, restaurants: 0,
  limits: { outlets: 1, counters: 2, staff: 10, waMessages: 500, qrOrdering: true, aggregators: false, inventory: true, crm: true, kds: true, ai: false }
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
        sub="Prices, limits and WhatsApp message allowances. Changes apply to every restaurant on the plan right away."
        actions={mgr && <Button tone="primary" onClick={() => (setEdit({ ...blank, limits: { ...blank.limits } }), setIsNew(true))}><Plus size={16} /> New plan</Button>}
      />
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
            <div className="text-xs text-ink-500">{rupees(p.price_yearly)} / year{p.price_monthly > 0 && p.price_yearly > 0 && ` · saves ${Math.round((1 - p.price_yearly / (p.price_monthly * 12)) * 100)}%`}</div>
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
              {FEATURES.map(([k, l]) => (
                <span key={k} className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold', p.limits[k] ? 'bg-brand-50 text-brand-700' : 'bg-ink-50 text-ink-300 line-through')}>
                  {p.limits[k] ? <Check size={11} /> : <X size={11} />}{l}
                </span>
              ))}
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
  const save = async () => {
    const body = {
      name: p.name.trim(), blurb: p.blurb, tag: p.tag?.trim() || null, price_monthly: p.price_monthly, price_yearly: p.price_yearly,
      features: feat.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 20), limits: p.limits, is_public: p.is_public, sort: p.sort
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
        <NumField label="Price per year (₹, before GST)" value={p.price_yearly} onChange={(v) => setP({ ...p, price_yearly: v ?? 0 })} hint={p.price_monthly ? `${rupees(p.price_monthly * 12)} if paid monthly` : undefined} />
        <NumField label="Outlets" value={p.limits.outlets} onChange={(v) => L('outlets', v)} nullable />
        <NumField label="Counters per outlet" value={p.limits.counters} onChange={(v) => L('counters', v)} nullable />
        <NumField label="Staff logins" value={p.limits.staff} onChange={(v) => L('staff', v)} nullable />
        <NumField label="WhatsApp messages per month" value={p.limits.waMessages} onChange={(v) => L('waMessages', v ?? 0)} hint="0 turns WhatsApp automation off for this plan" />
      </div>
      <div className="mt-4 text-xs font-semibold text-ink-500">Features</div>
      <div className="mt-1 grid gap-2 sm:grid-cols-2">
        {FEATURES.map(([k, l]) => (
          <div key={k} className="flex items-center justify-between rounded-xl px-3 py-2 ring-1 ring-ink-100">
            <span className="text-sm font-semibold">{l}</span>
            <Toggle on={!!p.limits[k]} onChange={(v) => L(k, v)} label={l} />
          </div>
        ))}
        <div className="flex items-center justify-between rounded-xl px-3 py-2 ring-1 ring-ink-100">
          <span className="text-sm font-semibold">Show on pricing page</span>
          <Toggle on={p.is_public} onChange={(v) => setP({ ...p, is_public: v })} label="Public" />
        </div>
      </div>
      <div className="mt-4">
        <Field label="Feature list on the pricing page" hint="One per line, up to 20.">
          <textarea value={feat} onChange={(e) => setFeat(e.target.value)} rows={5} className={cn(inputCls, 'h-auto py-2')} />
        </Field>
      </div>
    </Modal>
  )
}
