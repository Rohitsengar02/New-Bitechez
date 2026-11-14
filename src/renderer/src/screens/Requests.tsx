import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ConciergeBell, GlassWater, Receipt, LifeBuoy, Sparkles, QrCode, Smartphone, Check, UserPlus, Timer, Plus, Trophy } from 'lucide-react'
import { usePos } from '@/store/pos'
import type { RequestType, RequestStatus } from '@/data/seed2'
import { staff } from '@/data/seed'
import { Page, Segmented, Badge, Button, Avatar, Empty, SectionTitle, softSpring } from '@/components/ui'
import { ago, mins, cn } from '@/lib/format'
import { useNow } from '@/lib/useNow'

const typeMeta: Record<RequestType, { icon: typeof ConciergeBell; color: string; bg: string }> = {
  Service: { icon: ConciergeBell, color: 'text-white', bg: 'bg-brand-500' },
  Refill: { icon: GlassWater, color: 'text-brand-300', bg: 'bg-brand-900' },
  Bill: { icon: Receipt, color: 'text-white', bg: 'bg-saffron-400' },
  Assistance: { icon: LifeBuoy, color: 'text-brand-700', bg: 'bg-brand-50 ring-1 ring-brand-100' },
  Special: { icon: Sparkles, color: 'text-saffron-600', bg: 'bg-saffron-50 ring-1 ring-saffron-100' }
}

export default function Requests() {
  const { requests, setRequest, addRequest, toast } = usePos()
  // Average minutes from request to done, per staff member, for today.
  const speed = (() => {
    const t0 = new Date().setHours(0, 0, 0, 0)
    const by = new Map<string, number[]>()
    for (const r of requests) if (r.status === 'done' && r.doneAt && r.createdAt >= t0 && r.assignedTo) by.set(r.assignedTo, [...(by.get(r.assignedTo) ?? []), (r.doneAt - r.createdAt) / 60000])
    return [...by].map(([id, xs]) => ({ name: staff.find((m) => m.id === id)?.name ?? id, avg: Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10, n: xs.length })).sort((a, b) => a.avg - b.avg).slice(0, 5)
  })()
  const [status, setStatus] = useState<RequestStatus | 'all'>('pending')
  const now = useNow(15000)
  const list = requests.filter((r) => status === 'all' || r.status === status).sort((a, b) => b.createdAt - a.createdAt)
  const captains = staff.filter((s) => s.role === 'Captain' || s.role === 'Manager')

  const simulate = () => {
    const types: RequestType[] = ['Service', 'Refill', 'Bill', 'Assistance', 'Special']
    const type = types[Math.floor(Math.random() * types.length)]
    const table = ['T2', 'T4', 'T9', 'F5', 'R1'][Math.floor(Math.random() * 5)]
    addRequest({ table, type, note: { Service: 'Need napkins', Refill: 'Water please', Bill: 'Ready to pay', Assistance: 'Question about allergens', Special: 'Anniversary surprise' }[type], source: 'QR' })
    toast({ title: `New ${type.toLowerCase()} request`, body: `Table ${table} via QR`, tone: 'info' })
  }

  return (
    <Page
      title="Table requests"
      subtitle="Requests from QR menus and captain apps, live. Assign one to a captain and track response time."
      toolbar={<Segmented id="req-status" value={status} onChange={setStatus} options={[
            { value: 'pending', label: 'Pending', count: requests.filter((r) => r.status === 'pending').length },
            { value: 'in-progress', label: 'In progress', count: requests.filter((r) => r.status === 'in-progress').length },
            { value: 'done', label: 'Done', count: requests.filter((r) => r.status === 'done').length },
            { value: 'all', label: 'All' }
          ]} />}
      actions={<Button tone="primary" onClick={simulate}><Plus size={16} /> Simulate QR request</Button>}
    >
      <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {(Object.keys(typeMeta) as RequestType[]).map((t, i) => {
          const M = typeMeta[t]
          const n = requests.filter((r) => r.type === t && r.status !== 'done').length
          return (
            <motion.div key={t} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }} className={cn('card flex items-center gap-3 p-3', i === 4 && 'col-span-2 sm:col-span-1')}>
              <span className={cn('grid size-10 place-items-center rounded-xl', M.bg, M.color)}><M.icon size={19} /></span>
              <div>
                <div className="text-xs font-medium text-ink-500">{t}</div>
                <div className="text-xl font-extrabold tabular">{n}</div>
              </div>
            </motion.div>
          )
        })}
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
        <div>
          <motion.div layout className="grid gap-2.5 md:grid-cols-2">
            <AnimatePresence mode="popLayout">
              {list.map((r) => {
                const M = typeMeta[r.type]
                const waited = mins(now - r.createdAt)
                return (
                  <motion.div layout key={r.id} initial={{ opacity: 0, scale: 0.95, y: -10 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.92, x: 30 }} transition={softSpring} className={cn('card p-3.5', r.status === 'pending' && waited >= 5 && 'ring-2 ring-rose-300')}>
                    <div className="flex items-start gap-3">
                      <span className={cn('grid size-11 shrink-0 place-items-center rounded-xl', M.bg, M.color)}><M.icon size={20} /></span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-extrabold">Table {r.table}</span>
                          <Badge tone="gray">{r.type}</Badge>
                          <span className="ml-auto flex items-center gap-1 text-[11px] text-ink-400">{r.source === 'QR' ? <QrCode size={12} /> : <Smartphone size={12} />}{r.source}</span>
                        </div>
                        <div className="mt-0.5 text-[13px] text-ink-600">{r.note}</div>
                        <div className="mt-1.5 flex items-center gap-2 text-[11px]">
                          <span className={cn('flex items-center gap-1 font-bold tabular', r.status === 'pending' && waited >= 5 ? 'text-rose-500' : 'text-ink-400')}><Timer size={11} />{ago(r.createdAt)}</span>
                          {r.assignedTo && <span className="flex items-center gap-1 font-semibold text-ink-500">· <Avatar name={r.assignedTo} className="size-5 text-[8px]" /> {r.assignedTo}</span>}
                        </div>
                      </div>
                    </div>
                    {r.status !== 'done' && (
                      <div className="mt-3 flex gap-2">
                        {r.status === 'pending' ? (
                          <div className="flex flex-1 gap-1.5">
                            {captains.map((c) => (
                              <Button key={c.id} size="sm" tone="secondary" className="flex-1" onClick={() => setRequest(r.id, 'in-progress', c.name)}>
                                <UserPlus size={13} /> {c.name.split(' ')[0]}
                              </Button>
                            ))}
                          </div>
                        ) : (
                          <Button size="sm" tone="primary" className="flex-1" onClick={() => setRequest(r.id, 'done')}><Check size={14} /> Mark done</Button>
                        )}
                      </div>
                    )}
                  </motion.div>
                )
              })}
            </AnimatePresence>
          </motion.div>
          {list.length === 0 && <Empty icon={<ConciergeBell size={26} />} title="All caught up" body="No requests in this list right now." />}
        </div>

        <div className="card h-fit p-4">
          <SectionTitle icon={<Trophy size={18} />}>Response time today</SectionTitle>
          {speed.length === 0 && <div className="py-6 text-center text-xs text-ink-400">Response times appear here once requests are assigned and marked done today.</div>}
          {speed.map((s, i) => (
            <div key={s.name} className="flex items-center gap-3 border-t border-ink-100 py-2.5 first:border-0">
              <Avatar name={s.name} />
              <div className="flex-1">
                <div className="text-[13px] font-semibold">{s.name}</div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ink-100">
                  <motion.div initial={{ width: 0 }} animate={{ width: `${Math.max(8, 100 - s.avg * 12)}%` }} transition={{ delay: 0.2 + i * 0.1, duration: 0.8 }} className={cn('h-full rounded-full', s.avg < 3 ? 'bg-brand-500' : s.avg < 4 ? 'bg-saffron-400' : 'bg-rose-400')} />
                </div>
              </div>
              <div className="text-right">
                <div className="text-sm font-bold tabular">{s.avg}m</div>
                <div className="text-[10px] text-ink-400">{s.n} req</div>
              </div>
            </div>
          ))}
          <p className="mt-2 rounded-xl bg-ink-50 p-2.5 text-[11.5px] text-ink-500">Requests waiting over 5 minutes are outlined in red and pushed to every captain phone.</p>
        </div>
      </div>
    </Page>
  )
}
