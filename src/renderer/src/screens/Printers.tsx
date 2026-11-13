import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Printer as PrinterIcon, Wifi, Usb, Bluetooth, CheckCircle2, XCircle, AlertTriangle, Radar, FileText, Route, ShieldCheck } from 'lucide-react'
import { usePos } from '@/store/pos'
import type { Printer } from '@/data/seed2'
import { Page, StatCard, Badge, Button, Toggle, SectionTitle } from '@/components/ui'
import { cn } from '@/lib/format'

const connIcon = { LAN: Wifi, USB: Usb, Bluetooth: Bluetooth }
const statusMeta = {
  online: { tone: 'green' as const, label: 'Online', ring: 'ring-ink-100' },
  offline: { tone: 'gray' as const, label: 'Offline', ring: 'ring-ink-100' },
  error: { tone: 'red' as const, label: 'Paper jam', ring: 'ring-2 ring-rose-300' }
}

function PrinterCard({ p, index }: { p: Printer; index: number }) {
  const { updatePrinter, toast } = usePos()
  const [printing, setPrinting] = useState(false)
  const C = connIcon[p.connection]
  const test = () => {
    if (p.status !== 'online') return toast({ title: `${p.name} is ${p.status}`, body: 'Job routed to the backup printer', tone: 'warn' })
    setPrinting(true)
    setTimeout(() => {
      setPrinting(false)
      updatePrinter(p.id, { printedToday: p.printedToday + 1 })
      toast({ title: 'Test page printed', body: `${p.name} · ${p.address}`, tone: 'success' })
    }, 1300)
  }
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.05 }} className={cn('card relative overflow-hidden p-4', statusMeta[p.status].ring)}>
      <div className="flex items-start gap-3">
        <div className="relative">
          <span className={cn('grid size-12 place-items-center rounded-2xl', p.status === 'online' ? 'bg-brand-50 text-brand-600' : p.status === 'error' ? 'bg-rose-50 text-rose-500' : 'bg-ink-100 text-ink-500')}>
            <PrinterIcon size={22} />
          </span>
          <AnimatePresence>
            {printing && (
              <motion.span initial={{ height: 0 }} animate={{ height: 26 }} exit={{ opacity: 0 }} transition={{ duration: 1.1, ease: 'linear' }} className="absolute top-9 left-1/2 w-6 -translate-x-1/2 overflow-hidden rounded-b-sm bg-white shadow ring-1 ring-ink-200">
                <span className="mx-1 mt-1 block h-0.5 bg-ink-200" />
                <span className="mx-1 mt-1 block h-0.5 bg-ink-200" />
                <span className="mx-1 mt-1 block h-0.5 w-3 bg-ink-200" />
              </motion.span>
            )}
          </AnimatePresence>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate font-medium">{p.name}</span>
            <Badge tone={statusMeta[p.status].tone} dot>{statusMeta[p.status].label}</Badge>
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-500"><C size={12} /> {p.connection} · {p.address} · {p.type}</div>
          <div className="mt-2 flex flex-wrap gap-1">
            {p.assignedTo.map((a) => <Badge key={a} tone="gray">{a}</Badge>)}
          </div>
        </div>
      </div>
      <div className="mt-4 flex items-center justify-between border-t border-ink-100 pt-3">
        <span className="text-xs text-ink-500"><b className="text-ink-800 tabular">{p.printedToday}</b> prints today</span>
        <div className="flex gap-2">
          {p.status === 'error' && <Button size="sm" tone="soft" onClick={() => updatePrinter(p.id, { status: 'online' })}>Mark fixed</Button>}
          <Button size="sm" onClick={test} disabled={printing}><FileText size={13} /> {printing ? 'Printing…' : 'Test print'}</Button>
        </div>
      </div>
    </motion.div>
  )
}

export default function Printers() {
  const { printers, toast } = usePos()
  const [scanning, setScanning] = useState(false)
  const [failover, setFailover] = useState(true)
  const routes = [
    { what: 'Bills & invoices', to: 'Counter Billing' },
    { what: 'KOT: Starters & breads', to: 'Tandoor Station' },
    { what: 'KOT: Main course & rice', to: 'Main Kitchen' },
    { what: 'KOT: Beverages', to: 'Bar' },
    { what: 'KOT: Desserts', to: 'Main Kitchen' }
  ]
  const scan = () => {
    setScanning(true)
    setTimeout(() => (setScanning(false), toast({ title: 'Scan complete', body: 'No new printers found on 192.168.1.x', tone: 'info' })), 2200)
  }
  return (
    <Page
      title="Printers"
      subtitle="Direct ESC/POS printing over LAN, USB and Bluetooth. No print dialog, under a second."
      actions={<Button tone="primary" onClick={scan} disabled={scanning}><motion.span animate={scanning ? { rotate: 360 } : {}} transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}><Radar size={16} /></motion.span>{scanning ? 'Scanning LAN…' : 'Auto-discover'}</Button>}
    >
      <div className="mb-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard index={0} label="Printers" value={printers.length} icon={<PrinterIcon size={20} />} tone="gray" />
        <StatCard index={1} label="Online" value={printers.filter((p) => p.status === 'online').length} icon={<CheckCircle2 size={20} />} />
        <StatCard index={2} label="Offline" value={printers.filter((p) => p.status === 'offline').length} icon={<XCircle size={20} />} tone="blue" />
        <StatCard index={3} label="Errors" value={printers.filter((p) => p.status === 'error').length} icon={<AlertTriangle size={20} />} tone="red" />
      </div>
      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <div className="grid gap-3 md:grid-cols-2">
          {printers.map((p, i) => <PrinterCard key={p.id} p={p} index={i} />)}
        </div>
        <div className="space-y-3">
          <div className="card p-4">
            <SectionTitle icon={<Route size={18} />}>Printer routing</SectionTitle>
            <div className="space-y-2">
              {routes.map((r, i) => (
                <motion.div key={r.what} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.05 }} className="flex items-center gap-2 rounded-xl bg-ink-50 p-2.5 text-[13px]">
                  <span className="flex-1 font-medium">{r.what}</span>
                  <svg width="28" height="8" className="text-brand-400"><motion.path d="M0 4 H24 M20 1 L24 4 L20 7" stroke="currentColor" strokeWidth="2" fill="none" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.3 + i * 0.08, duration: 0.5 }} /></svg>
                  <Badge tone="green">{r.to}</Badge>
                </motion.div>
              ))}
            </div>
          </div>
          <div className="card flex items-start gap-3 p-4">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600"><ShieldCheck size={20} /></span>
            <div className="flex-1">
              <div className="flex items-center justify-between font-medium">Automatic failover <Toggle on={failover} onChange={setFailover} /></div>
              <p className="mt-1 text-xs text-ink-500">If a printer errors, KOTs go to the backup printer and the kitchen screen. Nothing is silently dropped.</p>
            </div>
          </div>
        </div>
      </div>
    </Page>
  )
}
