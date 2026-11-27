import { useMemo, useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { CheckCircle2, AlertTriangle, Loader2, Clock, RotateCcw, ScrollText } from 'lucide-react'
import { Badge, Button } from '@/components/ui'
import { cn } from '@/lib/format'
import { useJobs, retry, type PrintJobRec } from '@/lib/printQueue'
import { usePos } from '@/store/pos'

const when = (ms: number) => {
  const d = new Date(ms)
  const today = new Date().toDateString() === d.toDateString()
  return (today ? '' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ' ') + d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
}

const look: Record<PrintJobRec['status'], { tone: 'green' | 'red' | 'amber' | 'gray'; label: string; icon: typeof Clock }> = {
  printed: { tone: 'green', label: 'Printed', icon: CheckCircle2 },
  failed: { tone: 'red', label: 'Failed', icon: AlertTriangle },
  printing: { tone: 'amber', label: 'Printing', icon: Loader2 },
  queued: { tone: 'gray', label: 'Waiting', icon: Clock }
}

/** Every print on this device: what, where, when, and why it failed, with Retry. */
export function PrintLog() {
  const jobs = useJobs((s) => s.jobs)
  const toast = usePos((s) => s.toast)
  const [tab, setTab] = useState<'all' | 'failed'>('all')
  const [busy, setBusy] = useState('')
  const failed = jobs.filter((j) => j.status === 'failed')
  const list = useMemo(() => (tab === 'failed' ? failed : jobs).slice(-60).reverse(), [jobs, tab, failed])

  const again = async (j: PrintJobRec) => {
    if (j.interrupted && !window.confirm('This may already have printed when the app closed. Print it again?')) return
    setBusy(j.id)
    const ok = await retry(j.id)
    setBusy('')
    toast(ok ? { title: `${j.title} printed`, body: j.printerName, tone: 'success' } : { title: `${j.title} did not print`, body: useJobs.getState().jobs.find((x) => x.id === j.id)?.error, tone: 'warn' })
  }
  const retryAll = async () => {
    setBusy('all')
    let ok = 0
    for (const j of failed.filter((x) => x.payload && !x.interrupted)) if (await retry(j.id)) ok++
    setBusy('')
    toast({ title: ok ? `${ok} printed` : 'Nothing printed', body: ok ? undefined : 'Check the printer, then try again.', tone: ok ? 'success' : 'warn' })
  }

  return (
    <div className="card p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-2 font-bold"><ScrollText size={16} className="text-brand-600" /> Print log</span>
        {failed.length > 0 && <Badge tone="red">{failed.length} failed</Badge>}
        <div className="ml-auto flex gap-1 rounded-xl bg-ink-50 p-1">
          {(['all', 'failed'] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={cn('rounded-lg px-3 py-1 text-xs font-bold', tab === t ? 'bg-white text-brand-700 shadow-sm' : 'text-ink-500')}>{t === 'all' ? 'All' : 'Failed'}</button>
          ))}
        </div>
        {failed.some((j) => j.payload && !j.interrupted) && (
          <Button size="sm" tone="soft" onClick={retryAll} disabled={!!busy}>{busy === 'all' ? <Loader2 size={13} className="animate-spin" /> : <RotateCcw size={13} />} Retry failed</Button>
        )}
      </div>
      {list.length === 0 ? (
        <p className="rounded-xl bg-ink-50 p-3 text-sm text-ink-500">{tab === 'failed' ? 'No failed prints.' : 'Bills, KOTs and test pages printed on this device show up here.'}</p>
      ) : (
        <div className="max-h-[420px] space-y-1.5 overflow-auto pr-1">
          <AnimatePresence initial={false}>
            {list.map((j) => {
              const L = look[j.status]
              return (
                <motion.div key={j.id} layout initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className={cn('flex items-start gap-3 rounded-xl p-2.5 ring-1', j.status === 'failed' ? 'bg-rose-50/40 ring-rose-100' : 'ring-ink-100')}>
                  <span className={cn('mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg', j.status === 'failed' ? 'bg-rose-50 text-rose-500' : j.status === 'printed' ? 'bg-brand-50 text-brand-600' : 'bg-ink-50 text-ink-500')}>
                    <L.icon size={14} className={j.status === 'printing' ? 'animate-spin' : ''} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-bold">{j.title}</span>
                      <Badge tone={L.tone}>{L.label}</Badge>
                      {j.copies > 1 && <Badge tone="gray">{j.copies} copies</Badge>}
                    </div>
                    <div className="truncate text-xs text-ink-400">
                      {j.printerName} · {when(j.printedAt ?? j.createdAt)}{j.attempts > 1 ? ` · ${j.attempts} tries` : ''}
                    </div>
                    {j.status === 'failed' && j.error && <div className="mt-1 text-xs text-rose-700">{j.error}</div>}
                  </div>
                  {j.status === 'failed' && j.payload && (
                    <Button size="sm" onClick={() => again(j)} disabled={!!busy}>{busy === j.id ? <Loader2 size={13} className="animate-spin" /> : <RotateCcw size={13} />} Retry</Button>
                  )}
                </motion.div>
              )
            })}
          </AnimatePresence>
        </div>
      )}
    </div>
  )
}

/** A one-line print status for an order: printed, failed (with why), or nothing yet. Reads the print log, not the bill. */
export function OrderPrintStatus({ orderId }: { orderId: string }) {
  const jobs = useJobs((s) => s.jobs)
  const mine = jobs.filter((j) => j.orderId === orderId && j.kind !== 'test' && j.kind !== 'drawer')
  if (!mine.length) return null
  const bill = [...mine].reverse().find((j) => j.kind === 'bill' || j.kind === 'refund')
  const kots = mine.filter((j) => j.kind === 'kot')
  const kotFailed = kots.filter((j) => j.status === 'failed' && !kots.some((k) => k.status === 'printed' && k.printerId === j.printerId && k.createdAt > j.createdAt))
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
      {bill && (
        <Badge tone={look[bill.status].tone} dot>
          {bill.kind === 'refund' ? 'Refund slip' : 'Bill'} {look[bill.status].label.toLowerCase()}
          {bill.status === 'printed' && bill.printedAt ? ` ${when(bill.printedAt)}` : ''}
        </Badge>
      )}
      {kots.length > 0 && (
        <Badge tone={kotFailed.length ? 'red' : kots.some((k) => k.status === 'printed') ? 'green' : 'gray'} dot>
          {kotFailed.length ? `KOT failed on ${[...new Set(kotFailed.map((k) => k.printerName))].join(', ')}` : 'KOT printed'}
        </Badge>
      )}
    </div>
  )
}
