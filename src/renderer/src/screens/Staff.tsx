import { useState } from 'react'
import { motion } from 'motion/react'
import { Check, X, UserCog, Monitor, Receipt, KeyRound, Plus, Pencil, Trash2 } from 'lucide-react'
import { usePos, finYear } from '@/store/pos'
import { staff } from '@/data/seed'
import { useAccount } from '@/store/account'
import { useDirectory, hashPin, initialsOf, type StaffMember } from '@/store/directory'
import { Modal, Field, inputCls } from '@/components/ui'
import { can, rolePerms, permLabel, roleScreens, allPerms, permsOf, screensOf, type Perm, type Role } from '@/lib/roles'
import type { ScreenId } from '@/store/pos'
import { nav } from '@/components/nav'
import { Page, Badge, Avatar, SectionTitle, Segmented, Button } from '@/components/ui'
import { cn } from '@/lib/format'

const roles: Role[] = ['Owner', 'Manager', 'Cashier', 'Captain', 'Chef']
const roleTone: Record<Role, 'violet' | 'blue' | 'green' | 'amber' | 'red'> = { Owner: 'violet', Manager: 'blue', Cashier: 'green', Captain: 'amber', Chef: 'red' }

export default function Staff() {
  const { terminalId, setTerminal, billSeq, staffId, lock, toast } = usePos()
  const account = useAccount((s) => s.account)
  const dir = useDirectory((s) => s.staff)
  const [edit, setEdit] = useState<StaffMember | 'new' | null>(null)
  const me = staff.find((s) => s.id === staffId)
  const canManage = !!account && !!me && can(me, 'staff.manage')
  const team = account ? dir.filter((m) => m.active) : staff
  const limit = account?.plan?.limits.staff ?? null
  const remove = (m: StaffMember) => {
    if (m.id === staffId) return toast({ title: 'You cannot remove yourself', tone: 'warn' })
    if (m.role === 'Owner' && dir.filter((x) => x.active && x.role === 'Owner').length < 2) return toast({ title: 'Keep at least one owner', tone: 'warn' })
    useDirectory.getState().remove(m.id)
    usePos.getState().log('Staff removed', `${m.name} (${m.role})`)
    toast({ title: `${m.name} removed`, body: 'Their PIN no longer works on any counter.', tone: 'info' })
  }
  return (
    <Page
      title="Staff & roles"
      subtitle="Each person logs in with their own PIN. What they can do depends on their role; anything above it needs a manager's PIN."
      actions={<Button tone="primary" onClick={lock}><KeyRound size={16} /> Switch staff</Button>}
    >
      <div className="grid gap-4 xl:grid-cols-[1fr_1.4fr]">
        <div className="space-y-4">
          <div className="card p-4">
            <SectionTitle icon={<UserCog size={18} />} right={canManage ? <Button size="sm" tone="primary" disabled={limit !== null && team.length >= limit} onClick={() => setEdit('new')}><Plus size={14} /> Add member</Button> : undefined}>Team{limit !== null && account ? <span className="ml-2 text-xs font-semibold text-ink-400">{team.length}/{limit}</span> : null}</SectionTitle>
            {account && team.length <= 1 && <p className="mb-2 rounded-xl bg-brand-50 p-3 text-xs text-brand-800">Add your cashiers, captains and chefs. Each gets a 4-digit PIN that works on every counter of this outlet.</p>}
            {team.map((s, i) => (
              <motion.div key={s.id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }} className="flex items-center gap-3 border-t border-ink-50 py-2.5 first:border-0">
                <Avatar name={s.name} />
                <div className="flex-1">
                  <div className="text-[13.5px] font-semibold">{s.name}{s.id === staffId && <span className="ml-2 text-[11px] font-bold text-brand-600">· logged in</span>}</div>
                  <div className="text-[11px] text-ink-400">{'pinHash' in s && !(s as StaffMember).pinHash ? 'PIN not set' : 'PIN set'} · {(() => { const r = screensOf(s); return r === 'all' ? 'all screens' : `${r.length} screens` })()} · {permsOf(s).length} permissions{s.perms || s.screens ? <span className="font-bold text-saffron-600"> · custom</span> : null}</div>
                </div>
                <Badge tone={roleTone[s.role]}>{s.role}</Badge>
                {canManage && 'pinHash' in s && (
                  <span className="flex gap-1">
                    <button onClick={() => setEdit(s as StaffMember)} className="grid size-8 place-items-center rounded-lg text-ink-500 hover:bg-ink-50" aria-label={`Edit ${s.name}`}><Pencil size={14} /></button>
                    <button onClick={() => remove(s as StaffMember)} className="grid size-8 place-items-center rounded-lg text-ink-500 hover:bg-rose-50 hover:text-rose-600" aria-label={`Remove ${s.name}`}><Trash2 size={14} /></button>
                  </span>
                )}
              </motion.div>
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

        <div className="card overflow-hidden">
          <div className="p-4 pb-2"><SectionTitle icon={<KeyRound size={18} />}>Permissions by role</SectionTitle></div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-[13px]">
              <thead>
                <tr className="text-[11px] font-bold tracking-wide text-ink-400 uppercase">
                  <th className="px-4 py-2 text-left">Action</th>
                  {roles.map((r) => <th key={r} className="px-2 py-2 text-center">{r}</th>)}
                </tr>
              </thead>
              <tbody>
                {(Object.keys(permLabel) as Perm[]).map((p, i) => (
                  <motion.tr key={p} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.02 }} className="border-t border-ink-50">
                    <td className="px-4 py-2.5 font-medium">{permLabel[p]}</td>
                    {roles.map((r) => (
                      <td key={r} className="px-2 py-2.5 text-center">
                        <span className={cn('inline-grid size-6 place-items-center rounded-full', rolePerms[r].includes(p) ? 'bg-brand-50 text-brand-600' : 'bg-ink-50 text-ink-300')}>
                          {rolePerms[r].includes(p) ? <Check size={14} strokeWidth={3} /> : <X size={12} />}
                        </span>
                      </td>
                    ))}
                  </motion.tr>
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
      </div>
      {edit && <StaffEditor member={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </Page>
  )
}

function StaffEditor({ member, onClose }: { member: StaffMember | null; onClose: () => void }) {
  const { toast, log } = usePos()
  const [name, setName] = useState(member?.name ?? '')
  const [role, setRole] = useState<Role>(member?.role ?? 'Cashier')
  const [phone, setPhone] = useState(member?.phone ?? '')
  const [pin, setPin] = useState('')
  const [pin2, setPin2] = useState('')
  const [custom, setCustom] = useState(!!(member?.perms || member?.screens))
  const [perms, setPerms] = useState<Perm[]>(member ? permsOf(member) : rolePerms.Cashier)
  const [screens, setScreens] = useState<ScreenId[]>(() => {
    const r = member ? screensOf(member) : roleScreens.Cashier
    return r === 'all' ? nav.map((n) => n.id) : r
  })
  const [err, setErr] = useState('')
  const isOwner = role === 'Owner'
  const pickRole = (r: Role) => {
    setRole(r)
    // A new role starts from that role's defaults; tick boxes below to change them.
    setPerms(rolePerms[r])
    const sc = roleScreens[r]
    setScreens(sc === 'all' ? nav.map((n) => n.id) : sc)
  }
  const flip = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  const save = async () => {
    if (name.trim().length < 2) return setErr('Enter the name.')
    if (!member && !/^\d{4}$/.test(pin)) return setErr('Set a 4-digit PIN.')
    if (pin && !/^\d{4}$/.test(pin)) return setErr('PIN must be 4 digits.')
    if (pin && (/^(\d)\1{3}$/.test(pin) || pin === '1234')) return setErr('Pick a PIN harder to guess than 1234 or 0000.')
    if (pin && pin !== pin2) return setErr('The two PINs do not match.')
    if (custom && !isOwner && !screens.length) return setErr('Give at least one screen.')
    const d = useDirectory.getState()
    const id = member?.id ?? `st_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
    // Two people with the same PIN would unlock as whoever is picked first, so PINs must be unique.
    if (pin) {
      for (const o of d.staff.filter((x) => x.active && x.id !== id && x.pinHash)) {
        if ((await hashPin(d.salt, o.id, pin)) === o.pinHash) return setErr(`${o.name} already uses this PIN. Pick another one.`)
      }
    }
    const allScreens = screens.length === nav.length
    const m: StaffMember = {
      id, name: name.trim(), role, initials: initialsOf(name), phone: phone.replace(/\D/g, '').slice(-10) || undefined, active: true,
      createdAt: member?.createdAt ?? Date.now(),
      pinHash: pin ? await hashPin(d.salt, id, pin) : member?.pinHash ?? '',
      perms: custom && !isOwner ? perms : undefined,
      screens: custom && !isOwner ? (allScreens ? 'all' : screens) : undefined
    }
    d.upsert(m)
    log(member ? 'Staff updated' : 'Staff added', `${m.name} (${m.role})${m.perms ? ', custom permissions' : ''}${pin && member ? ', PIN changed' : ''}`)
    toast({ title: member ? 'Saved' : `${m.name} added`, body: member ? undefined : 'They can unlock any counter with their PIN now.', tone: 'success' })
    onClose()
  }
  return (
    <Modal open onClose={onClose} wide title={member ? `Edit ${member.name}` : 'Add team member'} footer={<div className="flex flex-wrap items-center justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button tone="primary" onClick={save}>Save</Button></div>}>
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
          <div className="grid grid-cols-2 gap-3">
            <Field label={member ? 'New PIN (optional)' : '4-digit PIN'}><input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" type="password" autoComplete="new-password" className={cn(inputCls, 'tracking-[0.4em]')} placeholder="••••" /></Field>
            <Field label="Repeat PIN"><input value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" type="password" autoComplete="new-password" className={cn(inputCls, 'tracking-[0.4em]')} placeholder="••••" /></Field>
          </div>
          <p className="text-xs text-ink-400">The PIN unlocks every counter of this outlet. Anything this person is not allowed to do asks for a manager's PIN.</p>
        </div>
        <div className="rounded-2xl bg-ink-50/70 p-3 ring-1 ring-ink-100">
          {isOwner ? (
            <p className="p-2 text-sm text-ink-500">Owners can do everything on every screen.</p>
          ) : (
            <>
              <label className="flex items-center justify-between gap-2 text-sm font-bold">
                <span>Custom permissions<span className="block text-[11px] font-medium text-ink-400">{custom ? 'Only the ticked items apply to this person.' : `Using the ${role} defaults.`}</span></span>
                <input type="checkbox" checked={custom} onChange={(e) => setCustom(e.target.checked)} className="size-5 accent-brand-500" />
              </label>
              <div className={cn('mt-3 space-y-3', !custom && 'pointer-events-none opacity-50')}>
                <div>
                  <div className="mb-1 text-[11px] font-bold tracking-wide text-ink-400 uppercase">Can do</div>
                  <div className="grid gap-1 sm:grid-cols-2">
                    {allPerms.map((p) => (
                      <label key={p} className="flex items-center gap-2 rounded-lg bg-white px-2 py-1.5 text-[12.5px] font-medium ring-1 ring-ink-100">
                        <input type="checkbox" checked={perms.includes(p)} onChange={() => setPerms(flip(perms, p))} className="size-4 accent-brand-500" />{permLabel[p]}
                      </label>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="mb-1 text-[11px] font-bold tracking-wide text-ink-400 uppercase">Can open</div>
                  <div className="flex flex-wrap gap-1.5">
                    {nav.map((n) => (
                      <button key={n.id} type="button" onClick={() => setScreens(flip(screens, n.id))} className={cn('rounded-lg px-2.5 py-1.5 text-[12px] font-semibold ring-1', screens.includes(n.id) ? 'bg-brand-50 text-brand-800 ring-brand-200' : 'bg-white text-ink-400 ring-ink-100')}>{n.label}</button>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
      {err && <div className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-600">{err}</div>}
    </Modal>
  )
}
