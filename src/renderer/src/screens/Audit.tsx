import { useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { ShieldCheck, ShieldAlert, Search, Link2, Lock, Database, CloudUpload } from 'lucide-react'
import { usePos } from '@/store/pos'
import { chainHash, isDesktop, bridge } from '@/lib/platform'
import { Page, Badge, Button, Avatar, Segmented, Empty, inputCls } from '@/components/ui'
import { clock, cn } from '@/lib/format'

const tone = (a: string) => (/void|cancel/i.test(a) ? 'red' : /approval|discount|price/i.test(a) ? 'amber' : /settled|cash/i.test(a) ? 'green' : 'gray') as 'red' | 'amber' | 'green' | 'gray'

export default function Audit() {
  const { audit, syncPending, toast } = usePos()
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<'all' | 'risk' | 'money'>('all')

  const broken = useMemo(() => {
    let prev = 'GENESIS'
    for (const e of audit) {
      if (e.prev !== prev || e.hash !== chainHash(`${e.prev}|${e.ts}|${e.staff}|${e.action}|${e.detail}`)) return e.id
      prev = e.hash
    }
    return null
  }, [audit])

  const list = [...audit]
    .reverse()
    .filter((e) => kind === 'all' || (kind === 'risk' ? /void|cancel|approval|discount|price/i.test(e.action) : /settled|cash/i.test(e.action)))
    .filter((e) => !q || `${e.staff} ${e.action} ${e.detail}`.toLowerCase().includes(q.toLowerCase()))

  const verify = async () => {
    const desk = bridge ? await bridge.audit.verify() : null
    toast(broken === null && desk === null ? { title: 'Audit chain intact', body: `${audit.length} entries verified${isDesktop ? ' (SHA-256 in the local database too)' : ''}`, tone: 'success' } : { title: 'Tampering detected', body: `Chain breaks at entry #${broken ?? desk}`, tone: 'warn' })
  }

  return (
    <Page
      title="Security & audit log"
      subtitle="Every bill, void, discount, price change, cash movement and login, with who and when. Each entry is chained to the one before, so edits are detectable."
      actions={<Button tone="primary" onClick={verify}><ShieldCheck size={16} /> Verify chain</Button>}
    >
      <div className="mb-4 grid gap-3 md:grid-cols-3">
        <div className={cn('card flex items-center gap-3 p-4', broken !== null && 'ring-2 ring-rose-300')}>
          <span className={cn('grid size-11 place-items-center rounded-xl', broken === null ? 'bg-brand-50 text-brand-600' : 'bg-rose-50 text-rose-500')}>{broken === null ? <Link2 size={20} /> : <ShieldAlert size={20} />}</span>
          <div><div className="text-xs text-ink-500">Hash chain</div><div className="font-bold">{broken === null ? `Intact · ${audit.length} entries` : `Broken at #${broken}`}</div></div>
        </div>
        <div className="card flex items-center gap-3 p-4">
          <span className="grid size-11 place-items-center rounded-xl bg-violet-50 text-violet-600">{isDesktop ? <Lock size={20} /> : <Database size={20} />}</span>
          <div><div className="text-xs text-ink-500">Stored on this device</div><div className="font-bold">{isDesktop ? 'Encrypted SQLite (AES-256)' : 'Browser storage (web preview)'}</div></div>
        </div>
        <div className="card flex items-center gap-3 p-4">
          <span className="grid size-11 place-items-center rounded-xl bg-sky-50 text-sky-600"><CloudUpload size={20} /></span>
          <div><div className="text-xs text-ink-500">Sync outbox</div><div className="font-bold">{syncPending} changes queued</div></div>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Segmented id="aud-kind" value={kind} onChange={setKind} options={[{ value: 'all', label: 'All' }, { value: 'risk', label: 'Voids & discounts' }, { value: 'money', label: 'Bills & cash' }]} />
        <div className="relative ml-auto w-full sm:w-72">
          <Search size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search staff, action, bill…" className={cn(inputCls, 'pl-9')} />
        </div>
      </div>

      <div className="card overflow-hidden">
        {list.length === 0 && <Empty icon={<ShieldCheck size={26} />} title="No entries yet" body="Bill something, give a discount or void an item, and it shows up here." />}
        {list.map((e, i) => (
          <motion.div key={e.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.015, 0.2) }} className="flex items-start gap-3 border-b border-ink-50 px-4 py-3 text-[13px] last:border-0">
            <Avatar name={e.staff} className="size-8 text-[10px]" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{e.staff}</span>
                <Badge tone={tone(e.action)}>{e.action}</Badge>
                <span className="text-[11px] text-ink-400">{new Date(e.ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}, {clock(e.ts)}</span>
              </div>
              <div className="mt-0.5 text-ink-600">{e.detail}</div>
            </div>
            <code className="hidden shrink-0 rounded-md bg-ink-50 px-1.5 py-0.5 text-[10px] text-ink-400 ring-1 ring-ink-100 sm:block">#{e.id} · {e.hash.slice(0, 8)}</code>
          </motion.div>
        ))}
      </div>
    </Page>
  )
}
