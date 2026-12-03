import { billTaxLines } from '@/lib/gst'
import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { ShieldCheck, Delete } from 'lucide-react'
import { createPortal } from 'react-dom'
import { usePos, totals, discountLabel, type Order, type Kot } from '@/store/pos'
import { staff } from '@/data/seed'
import { permLabel } from '@/lib/roles'
import { printNow } from '@/lib/platform'
import { printBill, printKot, printKots, startPrintService, usePrinters } from '@/lib/printing'
import { useOps } from '@/store/ops'
import { Modal, Avatar, spring } from './ui'
import { cn } from '@/lib/format'

/** Manager PIN prompt shown whenever a cashier or captain tries something above their role. */
export function ApprovalModal() {
  const { approval, resolveApproval } = usePos()
  const approvers = staff.filter((s) => s.role === 'Owner' || s.role === 'Manager')
  const [who, setWho] = useState(approvers[1]?.id ?? approvers[0].id)
  const [pin, setPin] = useState('')
  const [shake, setShake] = useState(0)

  useEffect(() => setPin(''), [approval])
  useEffect(() => {
    if (pin.length < 4) return
    if (pin === '1234') resolveApproval(staff.find((s) => s.id === who)!.name)
    else {
      setShake((x) => x + 1)
      setTimeout(() => setPin(''), 300)
    }
  }, [pin, who, resolveApproval])

  return (
    <Modal open={!!approval} onClose={() => resolveApproval(null)} title={<span className="flex items-center gap-2"><ShieldCheck size={20} className="text-saffron-500" /> Manager approval</span>}>
      {approval && (
        <>
          <div className="mb-4 rounded-2xl bg-saffron-50 p-3 text-sm ring-1 ring-saffron-100">
            <div className="font-bold text-saffron-600">{permLabel[approval.perm]}</div>
            <div className="text-ink-600">{approval.reason}</div>
          </div>
          <div className="mb-4 flex gap-2">
            {approvers.map((a) => (
              <button key={a.id} onClick={() => (setWho(a.id), setPin(''))} className={cn('flex flex-1 items-center gap-2 rounded-2xl p-2.5 text-left ring-1 transition', who === a.id ? 'bg-brand-50 ring-2 ring-brand-400' : 'ring-ink-200')}>
                <Avatar name={a.name} />
                <span className="leading-tight"><span className="block text-[13px] font-bold">{a.name}</span><span className="text-[11px] text-ink-400">{a.role}</span></span>
              </button>
            ))}
          </div>
          <motion.div key={shake} animate={shake ? { x: [0, -10, 10, -6, 6, 0] } : {}} className="mb-4 flex justify-center gap-3">
            {[0, 1, 2, 3].map((i) => <motion.span key={i} animate={{ scale: pin.length > i ? 1.15 : 1 }} transition={spring} className={cn('size-3.5 rounded-full', pin.length > i ? 'bg-saffron-500' : 'bg-ink-200')} />)}
          </motion.div>
          <div className="grid grid-cols-3 gap-2">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((k) =>
              k === '' ? <span key="b" /> : (
                <motion.button key={k} whileTap={{ scale: 0.9 }} onClick={() => setPin((p) => (k === 'del' ? p.slice(0, -1) : p.length < 4 ? p + k : p))} className="grid h-12 place-items-center rounded-xl bg-ink-50 text-lg font-bold hover:bg-ink-100">
                  {k === 'del' ? <Delete size={18} /> : k}
                </motion.button>
              )
            )}
          </div>
          <p className="mt-3 text-center text-xs text-ink-400">Logged in the audit trail with the approver's name · demo PIN 1234</p>
        </>
      )}
    </Modal>
  )
}

function BillPrint({ o, terminal, outlet }: { o: Order; terminal: string; outlet: { name: string; address: string; gstin: string; fssai: string; billFooter: string; gstRate: number } }) {
  const t = o.bill ?? totals(o.lines, o.discountPct)
  const row = (a: string, b: string, bold?: boolean) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: bold ? 700 : 400 }}><span>{a}</span><span>{b}</span></div>
  )
  const hr = <div style={{ borderTop: '1px dashed #000', margin: '4px 0' }} />
  return (
    <div>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 16, fontWeight: 800 }}>{outlet.name || 'BiteChez'}</div>
        {outlet.address && <div>{outlet.address}</div>}
        {(outlet.gstin || outlet.fssai) && <div>{[outlet.gstin && `GSTIN ${outlet.gstin}`, outlet.fssai && `FSSAI ${outlet.fssai}`].filter(Boolean).join(' · ')}</div>}
        <div style={{ fontWeight: 700, marginTop: 2 }}>{o.status === 'paid' ? 'TAX INVOICE' : 'PRE-BILL'}</div>
      </div>
      {hr}
      {row(`Bill: ${o.billNo ?? 'DRAFT'}`, o.tableId ? `Table ${o.tableId}` : `${o.channel} #${o.no}`)}
      {row(new Date(o.paidAt ?? Date.now()).toLocaleString('en-IN'), `Term ${terminal}`)}
      {(o.customer || o.phone) && row('Customer', [o.customer, o.phone].filter(Boolean).join(' '))}
      {o.buyer && row('Buyer', o.buyer.name)}
      {o.buyer && row('Buyer GSTIN', o.buyer.gstin)}
      {hr}
      {o.lines.map((l) => (
        <div key={l.key}>
          {row(`${l.name}${l.variant ? ` (${l.variant})` : ''}`, '')}
          {row(`  ${l.qty} x ${l.unitPrice.toFixed(2)}`, (l.qty * l.unitPrice).toFixed(2))}
        </div>
      ))}
      {hr}
      {row('Subtotal', t.subtotal.toFixed(2))}
      {t.discount > 0 && row(discountLabel(o), `-${t.discount.toFixed(2)}`)}
      {t.gst > 0 && billTaxLines(o, outlet.gstin).lines.map((x) => <div key={x.label}>{row(x.label, x.amount.toFixed(2))}</div>)}
      {hr}
      {row('GRAND TOTAL', `Rs ${t.total.toFixed(2)}`, true)}
      {o.payMode && row('Paid by', o.payMode)}
      {hr}
      <div style={{ textAlign: 'center' }}>{outlet.billFooter || 'Thank you, visit again!'}<br />Powered by BiteChez POS</div>
    </div>
  )
}

function KotPrint({ k }: { k: Kot }) {
  return (
    <div>
      <div style={{ textAlign: 'center', fontSize: 15, fontWeight: 800 }}>KOT #{k.no} · {k.station}</div>
      <div style={{ textAlign: 'center', fontSize: 14, fontWeight: 700 }}>{k.label}</div>
      {k.addOn && <div style={{ textAlign: 'center', fontWeight: 800 }}>++ ADDED ITEMS ++</div>}
      {(k.customer || k.phone) && <div style={{ textAlign: 'center', fontWeight: 700 }}>{[k.customer, k.phone].filter(Boolean).join(' · ')}</div>}
      <div style={{ textAlign: 'center' }}>{new Date(k.createdAt).toLocaleTimeString('en-IN')} · {k.channel}</div>
      <div style={{ borderTop: '1px dashed #000', margin: '4px 0' }} />
      {k.items.map((it, i) => (
        <div key={i} style={{ fontSize: 13, fontWeight: 700 }}>
          {it.qty} x {it.name}
          {it.note && <div style={{ fontWeight: 400, fontSize: 11 }}>  &gt;&gt; {it.note}</div>}
        </div>
      ))}
      {k.note && <><div style={{ borderTop: '1px dashed #000', margin: '4px 0' }} /><div>NOTE: {k.note}</div></>}
    </div>
  )
}

/** Renders the queued bill/KOT into the print-only area, prints it, then clears the job. */
export function PrintArea() {
  const { printJob, orders, kots, terminalId, print, log } = usePos()
  const outlet = useOps((s) => s.outlet)
  useEffect(() => {
    if (!printJob) return
    const t = setTimeout(async () => {
      // Printers set up on this device print directly (ESC/POS). With none set up, the print dialog is used.
      let done = false
      if (printJob.kind === 'bill') {
        const o = printJob.order ?? orders.find((x) => x.id === printJob.orderId)
        if (o) done = await printBill(o, { draft: o.status !== 'paid', reprint: true })
      } else {
        const k = kots.find((x) => x.id === printJob.kotId)
        if (k) done = await printKot(k, { reprint: true })
      }
      if (!done) await printNow()
      log(printJob.kind === 'bill' ? 'Print bill' : 'Print KOT', printJob.kind === 'bill' ? orders.find((o) => o.id === printJob.orderId)?.billNo ?? 'draft' : `KOT #${kots.find((k) => k.id === printJob.kotId)?.no}`)
      print(null)
    }, 60)
    return () => clearTimeout(t)
  }, [printJob, print, log, orders, kots])
  if (!printJob) return null
  const o = printJob.kind === 'bill' ? printJob.order ?? orders.find((x) => x.id === printJob.orderId) : undefined
  const k = printJob.kind === 'kot' ? kots.find((x) => x.id === printJob.kotId) : undefined
  return createPortal(<div id="print-area">{o ? <BillPrint o={o} terminal={terminalId} outlet={outlet} /> : k ? <KotPrint k={k} /> : null}</div>, document.body)
}

/** Prints new KOTs, and bills when they are paid, on printers set to do that automatically on this device. */
export function AutoPrint() {
  useEffect(() => {
    startPrintService()
    const started = Date.now()
    const seenKots = new Set(usePos.getState().kots.map((k) => k.id))
    const paid = new Set(usePos.getState().orders.filter((o) => o.status === 'paid').map((o) => o.id))
    return usePos.subscribe((s, prev) => {
      const printers = usePrinters.getState().printers
      if (!printers.length) return
      if (s.kots !== prev.kots && useOps.getState().outlet.autoPrintKot) {
        // KOTs sent together (one per kitchen station) print as one ticket per printer.
        const batch = new Map<string, Kot[]>()
        for (const k of s.kots) {
          if (seenKots.has(k.id)) continue
          seenKots.add(k.id)
          // Only fresh tickets: older ones arriving from storage or another counter's sync never print again.
          if (k.createdAt < started - 5000 || Date.now() - k.createdAt > 120_000) continue
          batch.set(k.orderId, [...(batch.get(k.orderId) ?? []), k])
        }
        for (const ks of batch.values()) if (printers.some((p) => p.kots && p.autoKot)) void printKots(ks, { auto: true })
      }
      if (s.orders !== prev.orders) {
        for (const o of s.orders) {
          if (o.status !== 'paid' || paid.has(o.id)) continue
          paid.add(o.id)
          if ((o.paidAt ?? 0) < started) continue
          if (printers.some((p) => p.bills && p.autoBill)) void printBill(o)
        }
      }
    })
  }, [])
  return null
}
