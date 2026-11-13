import { motion } from 'motion/react'
import { Check, X, UserCog, Monitor, Receipt, KeyRound } from 'lucide-react'
import { usePos, finYear } from '@/store/pos'
import { staff } from '@/data/seed'
import { rolePerms, permLabel, roleScreens, type Perm, type Role } from '@/lib/roles'
import { nav } from '@/components/nav'
import { Page, Badge, Avatar, SectionTitle, Segmented, Button } from '@/components/ui'
import { cn } from '@/lib/format'

const roles: Role[] = ['Owner', 'Manager', 'Cashier', 'Captain', 'Chef']
const roleTone: Record<Role, 'violet' | 'blue' | 'green' | 'amber' | 'red'> = { Owner: 'violet', Manager: 'blue', Cashier: 'green', Captain: 'amber', Chef: 'red' }

export default function Staff() {
  const { terminalId, setTerminal, billSeq, staffId, lock } = usePos()
  return (
    <Page
      title="Staff & roles"
      subtitle="Each person logs in with their own PIN. What they can do depends on their role; anything above it needs a manager's PIN."
      actions={<Button tone="primary" onClick={lock}><KeyRound size={16} /> Switch staff</Button>}
    >
      <div className="grid gap-4 xl:grid-cols-[1fr_1.4fr]">
        <div className="space-y-4">
          <div className="card p-4">
            <SectionTitle icon={<UserCog size={18} />}>Team</SectionTitle>
            {staff.map((s, i) => (
              <motion.div key={s.id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }} className="flex items-center gap-3 border-t border-ink-50 py-2.5 first:border-0">
                <Avatar name={s.name} />
                <div className="flex-1">
                  <div className="text-[13.5px] font-semibold">{s.name}{s.id === staffId && <span className="ml-2 text-[11px] font-bold text-brand-600">· logged in</span>}</div>
                  <div className="text-[11px] text-ink-400">PIN set · {(() => { const r = roleScreens[s.role]; return r === 'all' ? 'all screens' : `${r.length} screens` })()}</div>
                </div>
                <Badge tone={roleTone[s.role]}>{s.role}</Badge>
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
    </Page>
  )
}
