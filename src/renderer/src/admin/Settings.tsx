import { useEffect, useState } from 'react'
import { Save, UserPlus, KeyRound, Megaphone, Gauge, Building, LifeBuoy, Shield } from 'lucide-react'
import { Button, Modal, Field, inputCls, Toggle, Badge } from '@/components/ui'
import { cn } from '@/lib/format'
import { useQuery, aapi, act, can, rel, Status, Loading, ErrorBox, PageHead, DataTable, useAdmin, type AdminUser } from './kit'
import { usePlansList } from './Restaurants'

type S = {
  trialDays: number; signupEnabled: boolean; defaultPlan: string; supportPhone: string; supportEmail: string
  announcement: { text: string; tone: 'info' | 'warn' | 'success'; active: boolean }
  waPacing: { minGapSec: number; maxGapSec: number; dailyCapNewNumber: number }
  gstOnSubscription: number
}

function Card({ icon, title, sub, children }: { icon: React.ReactNode; title: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="card p-5">
      <div className="mb-4 flex items-start gap-3">
        <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600">{icon}</div>
        <div><div className="font-bold">{title}</div>{sub && <div className="text-xs text-ink-500">{sub}</div>}</div>
      </div>
      {children}
    </div>
  )
}

export default function SettingsPage() {
  const { data, error, loading, reload } = useQuery<S>('/settings')
  const [s, setS] = useState<S | null>(null)
  const plans = usePlansList()
  useEffect(() => setS(data), [data])
  const owner = can('owner')
  if (error && !data) return <ErrorBox msg={error} retry={reload} />
  if (loading && !s) return <Loading />
  if (!s) return null
  const dirty = JSON.stringify(s) !== JSON.stringify(data)
  const save = async () => {
    const ok = await act(async () => {
      const r = await aapi<S>('PUT', '/settings', s)
      setS(r)
    }, 'Settings saved')
    if (ok) reload()
  }
  const num = (v: string) => Number(v.replace(/[^\d.]/g, '')) || 0
  return (
    <>
      <PageHead title="Settings" sub="Platform-wide rules for signups, billing, announcements and WhatsApp." actions={owner && <Button tone="primary" disabled={!dirty} onClick={save}><Save size={16} /> Save changes</Button>} />
      {!owner && <div className="mb-4 rounded-xl bg-ink-100 px-3 py-2 text-sm text-ink-600">Only owner admins can change these settings.</div>}
      <fieldset disabled={!owner} className="grid gap-3 lg:grid-cols-2">
        <Card icon={<Building size={18} />} title="Signups and trials">
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-xl px-3 py-2 ring-1 ring-ink-100">
              <div><div className="text-sm font-semibold">Allow new signups</div><div className="text-xs text-ink-400">Turn off to pause new restaurants.</div></div>
              <Toggle on={s.signupEnabled} onChange={(v) => setS({ ...s, signupEnabled: v })} label="Signups" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Free trial (days)"><input inputMode="numeric" value={s.trialDays} onChange={(e) => setS({ ...s, trialDays: num(e.target.value) })} className={inputCls} /></Field>
              <Field label="Default plan"><select value={s.defaultPlan} onChange={(e) => setS({ ...s, defaultPlan: e.target.value })} className={inputCls}>{plans.filter((p) => !p.archived).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
              <Field label="GST on subscriptions (%)"><input inputMode="decimal" value={s.gstOnSubscription} onChange={(e) => setS({ ...s, gstOnSubscription: num(e.target.value) })} className={inputCls} /></Field>
            </div>
          </div>
        </Card>
        <Card icon={<LifeBuoy size={18} />} title="Support contact" sub="Shown to restaurants when their account is locked.">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Support phone / WhatsApp"><input value={s.supportPhone} onChange={(e) => setS({ ...s, supportPhone: e.target.value })} className={inputCls} /></Field>
            <Field label="Support email"><input value={s.supportEmail} onChange={(e) => setS({ ...s, supportEmail: e.target.value })} className={inputCls} /></Field>
          </div>
        </Card>
        <Card icon={<Megaphone size={18} />} title="Announcement banner" sub="Shows at the top of every counter. Use it for maintenance or offers.">
          <div className="space-y-3">
            <textarea value={s.announcement.text} onChange={(e) => setS({ ...s, announcement: { ...s.announcement, text: e.target.value } })} rows={2} maxLength={300} placeholder="e.g. New: Swiggy orders now print automatically." className={cn(inputCls, 'h-auto py-2')} />
            <div className="flex flex-wrap items-center gap-2">
              {(['info', 'success', 'warn'] as const).map((t) => (
                <button key={t} type="button" onClick={() => setS({ ...s, announcement: { ...s.announcement, tone: t } })} className={cn('rounded-full px-3 py-1 text-xs font-bold capitalize ring-1', s.announcement.tone === t ? 'bg-ink-900 text-white ring-ink-900' : 'ring-ink-200')}>{t === 'warn' ? 'warning' : t}</button>
              ))}
              <span className="ml-auto flex items-center gap-2 text-sm font-semibold">Live <Toggle on={s.announcement.active} onChange={(v) => setS({ ...s, announcement: { ...s.announcement, active: v } })} label="Announcement live" /></span>
            </div>
          </div>
        </Card>
        <Card icon={<Gauge size={18} />} title="WhatsApp safety pacing" sub="Gaps between messages from the same number. Slower is safer against bans.">
          <div className="grid grid-cols-3 gap-3">
            <Field label="Min gap (s)"><input inputMode="numeric" value={s.waPacing.minGapSec} onChange={(e) => setS({ ...s, waPacing: { ...s.waPacing, minGapSec: num(e.target.value) } })} className={inputCls} /></Field>
            <Field label="Max gap (s)"><input inputMode="numeric" value={s.waPacing.maxGapSec} onChange={(e) => setS({ ...s, waPacing: { ...s.waPacing, maxGapSec: num(e.target.value) } })} className={inputCls} /></Field>
            <Field label="Daily cap, new numbers"><input inputMode="numeric" value={s.waPacing.dailyCapNewNumber} onChange={(e) => setS({ ...s, waPacing: { ...s.waPacing, dailyCapNewNumber: num(e.target.value) } })} className={inputCls} /></Field>
          </div>
        </Card>
      </fieldset>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <ChangePassword />
        {owner && <Team />}
      </div>
    </>
  )
}

function ChangePassword() {
  const [cur, setCur] = useState('')
  const [pw, setPw] = useState('')
  return (
    <Card icon={<KeyRound size={18} />} title="Your password">
      <div className="space-y-3">
        <Field label="Current password"><input type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} className={inputCls} /></Field>
        <Field label="New password" hint="At least 10 characters."><input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} className={inputCls} /></Field>
        <Button tone="primary" disabled={!cur || pw.length < 10} onClick={async () => (await act(() => aapi('POST', '/auth/password', { current: cur, password: pw }), 'Password changed')) && (setCur(''), setPw(''))}>Change password</Button>
      </div>
    </Card>
  )
}

type AdminRow = AdminUser & { status: string; last_login_at: string | null; created_at: string }
const ROLES: [AdminUser['role'], string][] = [['owner', 'Owner: everything'], ['manager', 'Manager: plans, suspend, payments'], ['support', 'Support: edit, reset logins'], ['viewer', 'Viewer: read only']]

function Team() {
  const { data, reload } = useQuery<AdminRow[]>('/admins')
  const me = useAdmin((s) => s.session?.admin.id)
  const [add, setAdd] = useState(false)
  const [f, setF] = useState({ name: '', email: '', password: '', role: 'support' as AdminUser['role'] })
  return (
    <Card icon={<Shield size={18} />} title="Admin team" sub="People who can open this panel.">
      <div className="-mx-5 border-y border-ink-50">
        <DataTable rows={data ?? []} keyOf={(a) => a.id} empty="Only you." cols={[
          { h: 'Admin', cell: (a) => <div><div className="font-bold">{a.name} {a.id === me && <Badge tone="green">you</Badge>}</div><div className="text-xs text-ink-400">{a.email}</div></div> },
          { h: 'Role', cell: (a) => a.id === me ? <span className="capitalize">{a.role}</span> : (
            <select value={a.role} onClick={(e) => e.stopPropagation()} onChange={async (e) => (await act(() => aapi('PATCH', `/admins/${a.id}`, { role: e.target.value }), 'Role changed')) && reload()} className="rounded-lg bg-white px-2 py-1 text-xs font-semibold ring-1 ring-ink-200">
              {ROLES.map(([r]) => <option key={r} value={r}>{r}</option>)}
            </select>
          ) },
          { h: 'Status', cell: (a) => <Status s={a.status} /> },
          { h: 'Last login', cell: (a) => rel(a.last_login_at) },
          { h: '', cell: (a) => a.id !== me && <div className="flex justify-end" onClick={(e) => e.stopPropagation()}><Button size="sm" tone={a.status === 'active' ? 'danger' : 'secondary'} onClick={async () => (await act(() => aapi('PATCH', `/admins/${a.id}`, { status: a.status === 'active' ? 'disabled' : 'active' }), a.status === 'active' ? 'Admin disabled' : 'Admin enabled')) && reload()}>{a.status === 'active' ? 'Disable' : 'Enable'}</Button></div> }
        ]} />
      </div>
      <Button className="mt-4" onClick={() => setAdd(true)}><UserPlus size={15} /> Add admin</Button>
      <Modal open={add} onClose={() => setAdd(false)} title="Add an admin" footer={<Button tone="primary" disabled={f.name.trim().length < 2 || !f.email.includes('@') || f.password.length < 10} onClick={async () => (await act(() => aapi('POST', '/admins', f), 'Admin added')) && (setAdd(false), setF({ name: '', email: '', password: '', role: 'support' }), reload())}>Add admin</Button>}>
        <div className="space-y-3">
          <Field label="Name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={inputCls} /></Field>
          <Field label="Email"><input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} className={inputCls} /></Field>
          <Field label="Starting password" hint="At least 10 characters. They can change it in Settings."><input value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} className={inputCls} /></Field>
          <Field label="Role"><select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as AdminUser['role'] })} className={inputCls}>{ROLES.map(([r, l]) => <option key={r} value={r}>{l}</option>)}</select></Field>
        </div>
      </Modal>
    </Card>
  )
}
