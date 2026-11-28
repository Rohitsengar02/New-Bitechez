import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Check, X, UserCog, Monitor, Receipt, KeyRound, Plus, Pencil, Trash2, ShieldCheck, CalendarCheck, Wallet, Users, EyeOff, Eye, Lock, Ban, Search } from 'lucide-react'
import { usePos, finYear, type ScreenId } from '@/store/pos'
import { staff } from '@/data/seed'
import { useAccount } from '@/store/account'
import { useDirectory, hashPin, initialsOf, defaultHr, type StaffMember, type HrProfile, type PayType } from '@/store/directory'
import { useOps } from '@/store/ops'
import { Modal, Field, inputCls, Toggle } from '@/components/ui'
import { can, rolePerms, permLabel, roleScreens, allPerms, permsOf, screensOf, type Perm, type Role } from '@/lib/roles'
import { buttonGroups, roleHidden, useShow } from '@/lib/access'
import { useModule, screenAllowed } from '@/lib/modules'
import { nav } from '@/components/nav'
import { Page, Badge, Avatar, SectionTitle, Segmented, Button } from '@/components/ui'
import { cn, inr } from '@/lib/format'
import { useTab } from '@/lib/useTab'
import { AttendanceBoard } from '@/components/staff/AttendanceBoard'
import { Payroll } from '@/components/staff/Payroll'

const roles: Role[] = ['Owner', 'Manager', 'Cashier', 'Captain', 'Chef']
const roleTone: Record<Role, 'violet' | 'blue' | 'green' | 'amber' | 'red'> = { Owner: 'violet', Manager: 'blue', Cashier: 'green', Captain: 'amber', Chef: 'red' }
type Tab = 'team' | 'access' | 'attendance' | 'salary'

/** In the live demo the sample team becomes editable: it is copied into the team list on first edit. */
function ensureDirectory() {
  const d = useDirectory.getState()
  if (d.staff.length) return
  d.setAll(staff.map((s) => ({ ...s, pinHash: '', active: true, createdAt: Date.now() })))
}

export function useTeam() {
  const account = useAccount((s) => s.account)
  const dir = useDirectory((s) => s.staff)
  return useMemo(() => (dir.length ? dir.filter((m) => m.active) : staff.map((s) => ({ ...s, pinHash: '', active: true, createdAt: 0 }) as StaffMember)), [dir, account]) // eslint-disable-line react-hooks/exhaustive-deps
}

export default function Staff() {
  const { staffId } = usePos()
  const me = staff.find((s) => s.id === staffId)
  const [tab, setTab] = useTab<Tab>('staff', 'team')
  const salaryOk = useShow('staff.salary') && !!me && can(me, 'staff.salary')
  // Tabs follow the restaurant's plan: advanced access, attendance and salary are plan features.
  const accessOk = useModule('access')
  const attendanceOk = useModule('attendance')
  const tabs: { value: Tab; label: React.ReactNode }[] = [
    { value: 'team', label: <><Users size={14} /> Team</> },
    ...(accessOk ? [{ value: 'access' as Tab, label: <><ShieldCheck size={14} /> Access & security</> }] : []),
    ...(attendanceOk ? [{ value: 'attendance' as Tab, label: <><CalendarCheck size={14} /> Attendance</> }] : []),
    ...(salaryOk ? [{ value: 'salary' as Tab, label: <><Wallet size={14} /> Salary</> }] : [])
  ]
  const cur = tabs.some((t) => t.value === tab) ? tab : 'team'
  return (
    <Page title="Staff" toolbar={<Segmented id="staff-tab" value={cur} onChange={setTab} options={tabs} />} actions={<Button tone="primary" onClick={() => usePos.getState().lock()}><KeyRound size={16} /> Switch staff</Button>}>
      <AnimatePresence mode="wait">
        <motion.div key={cur} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}>
          {cur === 'team' && <TeamTab />}
          {cur === 'access' && <AccessTab />}
          {cur === 'attendance' && <AttendanceBoard />}
          {cur === 'salary' && <Payroll />}
        </motion.div>
      </AnimatePresence>
    </Page>
  )
}

function useCanManage() {
  const staffId = usePos((s) => s.staffId)
  useDirectory((d) => d.staff)
  const me = staff.find((s) => s.id === staffId)
  return !!me && can(me, 'staff.manage')
}

function TeamTab() {
  const { terminalId, setTerminal, billSeq, staffId, toast } = usePos()
  const account = useAccount((s) => s.account)
  const attendance = useOps((s) => s.attendance)
  const team = useTeam()
  const [edit, setEdit] = useState<{ m: StaffMember | null; tab?: EditTab } | null>(null)
  const [q, setQ] = useState('')
  const canManage = useCanManage()
  const limit = account?.plan?.limits.staff ?? null
  const list = team.filter((m) => !q || `${m.name} ${m.role} ${m.phone ?? ''}`.toLowerCase().includes(q.toLowerCase()))
  const remove = (m: StaffMember) => {
    if (m.id === staffId) return toast({ title: 'You cannot remove yourself', tone: 'warn' })
    if (m.role === 'Owner' && team.filter((x) => x.role === 'Owner').length < 2) return toast({ title: 'Keep at least one owner', tone: 'warn' })
    ensureDirectory()
    useDirectory.getState().remove(m.id)
    usePos.getState().log('Staff removed', `${m.name} (${m.role})`)
    toast({ title: `${m.name} removed`, body: 'Their PIN no longer works on any counter.', tone: 'info' })
  }
  const open = (m: StaffMember | null, tab?: EditTab) => (ensureDirectory(), setEdit({ m: m ? useDirectory.getState().staff.find((x) => x.id === m.id) ?? m : null, tab }))
  const onDuty = (id: string) => attendance.some((a) => a.staffId === id && !a.out)
  const payroll = team.reduce((t, m) => t + (m.hr?.payType === 'monthly' ? m.hr.amount : 0), 0)
  return (
    <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
      <div className="card p-4">
        <SectionTitle icon={<UserCog size={18} />} right={canManage ? <Button size="sm" tone="primary" disabled={limit !== null && team.length >= limit} onClick={() => open(null)}><Plus size={14} /> Add member</Button> : undefined}>
          Team{limit !== null && account ? <span className="ml-2 text-xs font-semibold text-ink-400">{team.length}/{limit}</span> : null}
        </SectionTitle>
        <div className="relative mb-2">
          <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, role or mobile" className={cn(inputCls, 'h-9 pl-9')} />
        </div>
        {account && team.length <= 1 && <p className="mb-2 rounded-xl bg-brand-50 p-3 text-xs text-brand-800">Add your cashiers, captains and chefs. Each gets a 4-digit PIN that works on every counter of this outlet.</p>}
        {list.map((s, i) => {
          const sc = screensOf(s)
          return (
            <motion.div key={s.id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i, 10) * 0.03 }} className="flex items-center gap-3 border-t border-ink-50 py-2.5 first:border-0">
              <span className="relative">
                <Avatar name={s.name} />
                {onDuty(s.id) && <span className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full bg-brand-500 ring-2 ring-white" />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13.5px] font-semibold">
                  {s.name}
                  {s.id === staffId && <span className="ml-2 text-[11px] font-bold text-brand-600">· logged in</span>}
                  {s.suspended && <span className="ml-2 text-[11px] font-bold text-rose-600">· suspended</span>}
                </div>
                <div className="truncate text-[11px] text-ink-400">
                  {s.hr?.designation ? `${s.hr.designation} · ` : ''}
                  {sc === 'all' ? 'all screens' : `${sc.length} screens`} · {permsOf(s).length} permissions
                  {s.hide?.length ? <span className="font-bold text-saffron-600"> · {s.hide.length} buttons hidden</span> : null}
                  {s.hr?.amount ? ` · ${inr(s.hr.amount)}/${s.hr.payType === 'monthly' ? 'mo' : s.hr.payType === 'daily' ? 'day' : 'hr'}` : ''}
                </div>
              </div>
              <Badge tone={roleTone[s.role]}>{s.role}</Badge>
              {canManage && (
                <span className="flex gap-1">
                  <button onClick={() => open(s, 'access')} className="grid size-8 place-items-center rounded-lg text-ink-500 hover:bg-ink-50" aria-label={`Access for ${s.name}`} title="Access"><ShieldCheck size={14} /></button>
                  <button onClick={() => open(s)} className="grid size-8 place-items-center rounded-lg text-ink-500 hover:bg-ink-50" aria-label={`Edit ${s.name}`}><Pencil size={14} /></button>
                  <button onClick={() => remove(s)} className="grid size-8 place-items-center rounded-lg text-ink-500 hover:bg-rose-50 hover:text-rose-600" aria-label={`Remove ${s.name}`}><Trash2 size={14} /></button>
                </span>
              )}
            </motion.div>
          )
        })}
      </div>

      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-3">
          {[['Team', team.length], ['On duty', team.filter((m) => onDuty(m.id)).length], ['Monthly pay', payroll ? inr(payroll) : '—']].map(([l, v]) => (
            <div key={l} className="card p-3">
              <div className="text-[11px] font-semibold text-ink-400">{l}</div>
              <div className="mt-0.5 text-lg font-extrabold tabular">{v}</div>
            </div>
          ))}
        </div>
        <div className="card p-4">
          <SectionTitle icon={<Monitor size={18} />}>This terminal</SectionTitle>
          <div className="mb-2 text-xs text-ink-500">Each counter gets its own bill series, so two terminals billing offline can never issue the same number.</div>
          <Segmented id="term" value={terminalId} onChange={setTerminal} options={['T1', 'T2', 'T3', 'T4'].map((t) => ({ value: t, label: t }))} />
          <div className="mt-3 flex items-center gap-3 rounded-xl bg-ink-900 p-3 text-white">
            <Receipt size={18} className="text-brand-400" />
            <div>
              <div className="text-[11px] text-ink-300">Next bill number</div>
              <div className="font-mono text-base font-bold">{terminalId}/{finYear()}/{String(billSeq).padStart(6, '0')}</div>
            </div>
          </div>
        </div>
      </div>
      {edit && <StaffEditor member={edit.m} startTab={edit.tab} onClose={() => setEdit(null)} />}
    </div>
  )
}

function AccessTab() {
  const ops = useOps()
  const team = useTeam()
  const canManage = useCanManage()
  const [edit, setEdit] = useState<StaffMember | null>(null)
  const p = ops.hrPolicy
  const guard = (fn: () => void) => async () => {
    if (await usePos.getState().requestApproval('staff.manage', 'Change team security settings')) fn()
  }
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_1.4fr]">
      <div className="space-y-4">
        <div className="card p-4">
          <SectionTitle icon={<Lock size={18} />}>Counter security</SectionTitle>
          <div className="divide-y divide-ink-100">
            <Line title="PIN on every app open" desc="Each person picks their name and enters their PIN before the POS opens.">
              <Toggle on={p.lockOnOpen} onChange={(v) => void guard(() => ops.setHrPolicy({ lockOnOpen: v }))()} label="PIN on open" />
            </Line>
            <Line title="Auto-lock when idle" desc="Locks the counter after no taps. The kitchen screen never locks.">
              <select value={ops.prefs.autoLockMins} onChange={(e) => ops.setPrefs({ autoLockMins: Number(e.target.value) })} className={cn(inputCls, 'h-9 w-28')}>
                {[1, 2, 5, 10, 30, 0].map((m) => <option key={m} value={m}>{m ? `${m} min` : 'Never'}</option>)}
              </select>
            </Line>
            <Line title="Clock in on first unlock" desc="The first PIN of the day also marks attendance.">
              <Toggle on={p.clockOnUnlock} onChange={(v) => void guard(() => ops.setHrPolicy({ clockOnUnlock: v }))()} label="Clock in on unlock" />
            </Line>
          </div>
          <p className="mt-3 rounded-xl bg-ink-50 p-3 text-[11.5px] text-ink-500">After 5 wrong PINs the pad pauses for 30 seconds, then longer each time, and the attempt is written to the audit log.</p>
        </div>
        <div className="card p-4">
          <SectionTitle icon={<EyeOff size={18} />}>Who sees what</SectionTitle>
          {team.filter((m) => m.role !== 'Owner').map((m) => {
            const sc = screensOf(m)
            return (
              <div key={m.id} className="flex items-center gap-3 border-t border-ink-50 py-2.5 first:border-0">
                <Avatar name={m.name} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-semibold">{m.name} <span className="text-[11px] font-medium text-ink-400">· {m.role}</span></div>
                  <div className="text-[11px] text-ink-400">{sc === 'all' ? 'All screens' : `${sc.length} screens`} · {m.hide?.length ?? 0} buttons hidden · {permsOf(m).length} permissions</div>
                </div>
                {canManage && <Button size="sm" onClick={() => (ensureDirectory(), setEdit(useDirectory.getState().staff.find((x) => x.id === m.id) ?? m))}><ShieldCheck size={13} /> Edit access</Button>}
              </div>
            )
          })}
          {team.filter((m) => m.role !== 'Owner').length === 0 && <p className="text-sm text-ink-400">Add team members on the Team tab first.</p>}
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="p-4 pb-2"><SectionTitle icon={<KeyRound size={18} />}>Default permissions by role</SectionTitle><p className="-mt-1 text-xs text-ink-400">Starting point for each role. Anyone can be given their own permissions, screens and buttons from Edit access.</p></div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-[13px]">
            <thead>
              <tr className="text-[11px] font-bold tracking-wide text-ink-400 uppercase">
                <th className="px-4 py-2 text-left">Action</th>
                {roles.map((r) => <th key={r} className="px-2 py-2 text-center">{r}</th>)}
              </tr>
            </thead>
            <tbody>
              {(Object.keys(permLabel) as Perm[]).map((pm) => (
                <tr key={pm} className="border-t border-ink-50">
                  <td className="px-4 py-2 font-medium">{permLabel[pm]}</td>
                  {roles.map((r) => (
                    <td key={r} className="px-2 py-2 text-center">
                      <span className={cn('inline-grid size-6 place-items-center rounded-full', rolePerms[r].includes(pm) ? 'bg-brand-50 text-brand-600' : 'bg-ink-50 text-ink-300')}>
                        {rolePerms[r].includes(pm) ? <Check size={14} strokeWidth={3} /> : <X size={12} />}
                      </span>
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="border-t border-ink-100 bg-ink-50/60">
                <td className="px-4 py-2.5 font-medium">Screens</td>
                {roles.map((r) => {
                  const sc = roleScreens[r]
                  return <td key={r} className="px-2 py-2.5 text-center text-[11px] text-ink-500">{sc === 'all' ? 'All' : sc.map((x) => nav.find((n) => n.id === x)?.short).filter(Boolean).join(', ')}</td>
                })}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      {edit && <StaffEditor member={edit} startTab="access" onClose={() => setEdit(null)} />}
    </div>
  )
}

function Line({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0"><div className="text-[13.5px] font-semibold">{title}</div>{desc && <div className="text-[11.5px] text-ink-400">{desc}</div>}</div>
      {children}
    </div>
  )
}

type EditTab = 'profile' | 'access' | 'pay'
const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

function StaffEditor({ member, onClose, startTab }: { member: StaffMember | null; onClose: () => void; startTab?: EditTab }) {
  const { toast, log, staffId } = usePos()
  const me = staff.find((s) => s.id === staffId)
  const salaryOk = !!me && can(me, 'staff.salary')
  const accessOk = useModule('access')
  const [tab0, setTab] = useState<EditTab>(startTab ?? 'profile')
  const tab = tab0 === 'access' && !accessOk ? 'profile' : tab0
  const [name, setName] = useState(member?.name ?? '')
  const [role, setRole] = useState<Role>(member?.role ?? 'Cashier')
  const [phone, setPhone] = useState(member?.phone ?? '')
  const [pin, setPin] = useState('')
  const [pin2, setPin2] = useState('')
  const [suspended, setSuspended] = useState(!!member?.suspended)
  const [custom, setCustom] = useState(!!(member?.perms || member?.screens))
  const [perms, setPerms] = useState<Perm[]>(member ? permsOf(member) : rolePerms.Cashier)
  const [screens, setScreens] = useState<ScreenId[]>(() => {
    const r = member ? screensOf(member) : roleScreens.Cashier
    return r === 'all' ? nav.map((n) => n.id) : r
  })
  const [hide, setHide] = useState<string[]>(member?.hide ?? (member ? [] : roleHidden.Cashier))
  const [hr, setHr] = useState<HrProfile>({ ...defaultHr(), ...(member?.hr ?? {}) })
  const [err, setErr] = useState('')
  const isOwner = role === 'Owner'
  const pickRole = (r: Role) => {
    setRole(r)
    // A new role starts from that role's defaults; tick boxes below to change them.
    setPerms(rolePerms[r])
    const sc = roleScreens[r]
    setScreens(sc === 'all' ? nav.map((n) => n.id) : sc)
    setHide(roleHidden[r] ?? [])
  }
  const flip = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  const shownScreens = new Set(custom ? screens : (() => { const r = roleScreens[role]; return r === 'all' ? nav.map((n) => n.id) : r })())
  const setH = <K extends keyof HrProfile>(k: K, v: HrProfile[K]) => setHr((h) => ({ ...h, [k]: v }))
  const save = async () => {
    if (name.trim().length < 2) return (setTab('profile'), setErr('Enter the name.'))
    const d = useDirectory.getState()
    const needPin = !member && d.salt !== '' // live demo: everyone uses 1234
    if (needPin && !/^\d{4}$/.test(pin)) return (setTab('profile'), setErr('Set a 4-digit PIN.'))
    if (pin && !/^\d{4}$/.test(pin)) return (setTab('profile'), setErr('PIN must be 4 digits.'))
    if (pin && (/^(\d)\1{3}$/.test(pin) || pin === '1234')) return (setTab('profile'), setErr('Pick a PIN harder to guess than 1234 or 0000.'))
    if (pin && pin !== pin2) return (setTab('profile'), setErr('The two PINs do not match.'))
    if (custom && !isOwner && !screens.length) return (setTab('access'), setErr('Give at least one screen.'))
    if (hr.amount < 0 || hr.otRate < 0) return (setTab('pay'), setErr('Pay cannot be negative.'))
    const id = member?.id ?? `st_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
    // Two people with the same PIN would unlock as whoever is picked first, so PINs must be unique.
    if (pin) {
      for (const o of d.staff.filter((x) => x.active && x.id !== id && x.pinHash)) {
        if ((await hashPin(d.salt, o.id, pin)) === o.pinHash) return (setTab('profile'), setErr(`${o.name} already uses this PIN. Pick another one.`))
      }
    }
    if (member?.id === staffId && suspended) return (setTab('profile'), setErr('You cannot suspend yourself.'))
    const allScreens = screens.length === nav.length
    const m: StaffMember = {
      id, name: name.trim(), role, initials: initialsOf(name), phone: phone.replace(/\D/g, '').slice(-10) || undefined, active: true,
      createdAt: member?.createdAt ?? Date.now(),
      pinHash: pin ? await hashPin(d.salt, id, pin) : member?.pinHash ?? '',
      perms: custom && !isOwner ? perms : undefined,
      screens: custom && !isOwner ? (allScreens ? 'all' : screens) : undefined,
      hide: isOwner || !hide.length ? undefined : hide,
      hr: salaryOk ? hr : { ...hr, payType: member?.hr?.payType ?? 'monthly', amount: member?.hr?.amount ?? 0, otRate: member?.hr?.otRate ?? 0, upi: member?.hr?.upi, bank: member?.hr?.bank },
      suspended: suspended || undefined
    }
    d.upsert(m)
    log(member ? 'Staff updated' : 'Staff added', `${m.name} (${m.role})${m.perms ? ', custom permissions' : ''}${m.hide ? `, ${m.hide.length} buttons hidden` : ''}${pin && member ? ', PIN changed' : ''}${suspended ? ', suspended' : ''}`)
    toast({ title: member ? 'Saved' : `${m.name} added`, body: member ? undefined : 'They can unlock any counter with their PIN now.', tone: 'success' })
    onClose()
  }
  const tabs: { value: EditTab; label: React.ReactNode }[] = [
    { value: 'profile', label: <><UserCog size={14} /> Profile & PIN</> },
    ...(accessOk ? [{ value: 'access' as EditTab, label: <><ShieldCheck size={14} /> Access</> }] : []),
    { value: 'pay', label: <><Wallet size={14} /> {salaryOk ? 'Pay & shift' : 'Shift'}</> }
  ]
  return (
    <Modal open onClose={onClose} wide title={member ? `Edit ${member.name}` : 'Add team member'} footer={<div className="flex flex-wrap items-center justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button tone="primary" onClick={save}>Save</Button></div>}>
      <Segmented id="staff-edit" value={tab} onChange={setTab} options={tabs} className="mb-4" />
      {tab === 'profile' && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-3">
            <Field label="Name"><input autoFocus value={name} onChange={(e) => setName(e.target.value)} className={inputCls} placeholder="Full name" /></Field>
            <Field label="Mobile (optional)"><input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="numeric" className={inputCls} placeholder="98100 00000" /></Field>
            <Field group label="Role">
              <div className="flex flex-wrap gap-1.5">
                {roles.filter((r) => r !== 'Owner' || member?.role === 'Owner').map((r) => (
                  <button key={r} type="button" onClick={() => pickRole(r)} className={cn('rounded-xl px-3 py-2 text-[13px] font-bold ring-1 transition', role === r ? 'bg-brand-500 text-white ring-brand-500' : 'bg-white text-ink-600 ring-ink-200 hover:bg-ink-50')}>{r}</button>
                ))}
              </div>
            </Field>
          </div>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label={member ? 'New PIN (optional)' : '4-digit PIN'}><input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" type="password" autoComplete="new-password" className={cn(inputCls, 'tracking-[0.4em]')} placeholder="••••" /></Field>
              <Field label="Repeat PIN"><input value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" type="password" autoComplete="new-password" className={cn(inputCls, 'tracking-[0.4em]')} placeholder="••••" /></Field>
            </div>
            <p className="text-xs text-ink-400">The PIN unlocks every counter of this outlet. Anything this person is not allowed to do asks for a manager's PIN.</p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Designation"><input value={hr.designation ?? ''} onChange={(e) => setH('designation', e.target.value)} className={inputCls} placeholder="Head chef, Steward…" /></Field>
              <Field label="Joined on"><input type="date" value={hr.joined ?? ''} onChange={(e) => setH('joined', e.target.value)} className={inputCls} /></Field>
            </div>
            <Field label="Emergency contact"><input value={hr.emergency ?? ''} onChange={(e) => setH('emergency', e.target.value)} className={inputCls} placeholder="Name and number" /></Field>
            {member && member.role !== 'Owner' && (
              <label className="flex items-center justify-between gap-3 rounded-xl bg-rose-50/60 p-3 ring-1 ring-rose-100">
                <span><span className="flex items-center gap-1.5 text-sm font-bold text-rose-700"><Ban size={14} /> Suspend</span><span className="block text-[11px] text-rose-600/80">Their PIN stops working until you turn this off. Attendance and salary history stay.</span></span>
                <Toggle on={suspended} onChange={setSuspended} label="Suspend" />
              </label>
            )}
          </div>
        </div>
      )}

      {tab === 'access' && (
        isOwner ? (
          <p className="rounded-2xl bg-ink-50 p-4 text-sm text-ink-500">Owners can do everything on every screen and see every button.</p>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
            <div className="rounded-2xl bg-ink-50/70 p-3 ring-1 ring-ink-100">
              <label className="flex items-center justify-between gap-2 text-sm font-bold">
                <span>Custom permissions<span className="block text-[11px] font-medium text-ink-400">{custom ? 'Only the ticked items apply to this person.' : `Using the ${role} defaults.`}</span></span>
                <Toggle on={custom} onChange={setCustom} label="Custom permissions" />
              </label>
              <div className={cn('mt-3 space-y-3', !custom && 'pointer-events-none opacity-50')}>
                <div>
                  <div className="mb-1 text-[11px] font-bold tracking-wide text-ink-400 uppercase">Can do</div>
                  <div className="grid gap-1 sm:grid-cols-2">
                    {allPerms.map((pm) => (
                      <label key={pm} className="flex items-center gap-2 rounded-lg bg-white px-2 py-1.5 text-[12.5px] font-medium ring-1 ring-ink-100">
                        <input type="checkbox" checked={perms.includes(pm)} onChange={() => setPerms(flip(perms, pm))} className="size-4 accent-brand-500" />{permLabel[pm]}
                      </label>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="mb-1 text-[11px] font-bold tracking-wide text-ink-400 uppercase">Can open</div>
                  <div className="flex flex-wrap gap-1.5">
                    {nav.filter((n) => screenAllowed(n.id)).map((n) => (
                      <button key={n.id} type="button" onClick={() => setScreens(flip(screens, n.id))} className={cn('rounded-lg px-2.5 py-1.5 text-[12px] font-semibold ring-1', screens.includes(n.id) ? 'bg-brand-50 text-brand-800 ring-brand-200' : 'bg-white text-ink-400 ring-ink-100')}>{n.label}</button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            <div className="rounded-2xl p-3 ring-1 ring-ink-100">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="text-sm font-bold">Buttons they see<span className="block text-[11px] font-medium text-ink-400">Switched-off buttons are hidden from {name.split(' ')[0] || 'this person'} completely.</span></div>
                <div className="flex shrink-0 gap-1">
                  <Button size="sm" onClick={() => setHide(roleHidden[role] ?? [])}>Role default</Button>
                  <Button size="sm" onClick={() => setHide([])}><Eye size={13} /> Show all</Button>
                </div>
              </div>
              <div className="scroll-thin max-h-[52dvh] space-y-3 overflow-y-auto pr-1">
                {buttonGroups.filter((g) => screenAllowed(g.screen)).map((g) => {
                  const canOpen = shownScreens.has(g.screen)
                  const ids = g.buttons.map((b) => b.id)
                  const allOff = ids.every((id) => hide.includes(id))
                  return (
                    <div key={g.screen} className={cn(!canOpen && 'opacity-45')}>
                      <div className="mb-1 flex items-center justify-between">
                        <span className="text-[11px] font-bold tracking-wide text-ink-400 uppercase">{g.label}{!canOpen && ' · screen not allowed'}</span>
                        <button type="button" onClick={() => setHide(allOff ? hide.filter((h) => !ids.includes(h)) : [...new Set([...hide, ...ids])])} className="text-[11px] font-bold text-brand-600 hover:underline">{allOff ? 'Show all' : 'Hide all'}</button>
                      </div>
                      <div className="grid gap-1 sm:grid-cols-2">
                        {g.buttons.map((b) => {
                          const on = !hide.includes(b.id)
                          return (
                            <button key={b.id} type="button" onClick={() => setHide(flip(hide, b.id))} className={cn('flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] font-medium ring-1 transition', on ? 'bg-white ring-ink-100' : 'bg-ink-50 text-ink-400 ring-ink-100')}>
                              <span className="truncate">{b.label}</span>
                              {on ? <Eye size={14} className="shrink-0 text-brand-600" /> : <EyeOff size={14} className="shrink-0" />}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        )
      )}

      {tab === 'pay' && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-3">
            {salaryOk ? (
              <>
                <Field group label="Paid by">
                  <Segmented id="paytype" value={hr.payType} onChange={(v: PayType) => setH('payType', v)} options={[{ value: 'monthly', label: 'Month' }, { value: 'daily', label: 'Day' }, { value: 'hourly', label: 'Hour' }]} />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label={hr.payType === 'monthly' ? 'Monthly salary (₹)' : hr.payType === 'daily' ? 'Per day (₹)' : 'Per hour (₹)'}><input type="number" min={0} value={hr.amount || ''} onChange={(e) => setH('amount', Math.max(0, Number(e.target.value)))} className={inputCls} placeholder="0" /></Field>
                  <Field label="Overtime per hour (₹)" hint="0 = no overtime pay"><input type="number" min={0} value={hr.otRate || ''} onChange={(e) => setH('otRate', Math.max(0, Number(e.target.value)))} className={inputCls} placeholder="0" /></Field>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="UPI ID"><input value={hr.upi ?? ''} onChange={(e) => setH('upi', e.target.value.trim())} className={inputCls} placeholder="name@bank" /></Field>
                  <Field label="Bank account / IFSC"><input value={hr.bank ?? ''} onChange={(e) => setH('bank', e.target.value)} className={inputCls} placeholder="Optional" /></Field>
                </div>
              </>
            ) : (
              <p className="rounded-xl bg-ink-50 p-3 text-xs text-ink-500">Salary details are visible only to people with the "Salaries & payslips" permission.</p>
            )}
          </div>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Shift starts"><input type="time" value={hr.shiftStart} onChange={(e) => setH('shiftStart', e.target.value)} className={inputCls} /></Field>
              <Field label="Shift ends"><input type="time" value={hr.shiftEnd} onChange={(e) => setH('shiftEnd', e.target.value)} className={inputCls} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Weekly off">
                <select value={hr.weeklyOff} onChange={(e) => setH('weeklyOff', Number(e.target.value))} className={inputCls}>
                  <option value={-1}>No fixed day</option>
                  {days.map((d, i) => <option key={d} value={i}>{d}</option>)}
                </select>
              </Field>
              <Field label="Paid leaves / month"><input type="number" min={0} max={10} value={hr.paidLeaves} onChange={(e) => setH('paidLeaves', Math.max(0, Math.min(10, Number(e.target.value))))} className={inputCls} /></Field>
            </div>
            <p className="text-xs text-ink-400">Punches after the shift start plus the grace time (Salary › Rules) are marked late. Hours beyond the shift count as overtime when an overtime rate is set.</p>
          </div>
        </div>
      )}
      {err && <div className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-600">{err}</div>}
    </Modal>
  )
}
