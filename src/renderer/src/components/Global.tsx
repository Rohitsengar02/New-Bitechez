import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { ShieldCheck, Delete } from 'lucide-react'
import { createPortal } from 'react-dom'
import { usePos, totals, type Order, type Kot } from '@/store/pos'
import { staff } from '@/data/seed'
import { permLabel } from '@/lib/roles'
import { printNow } from '@/lib/platform'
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
    <Modal open={!!approval} onClose={() => resolveApproval(null)} title={<span className="flex items-center gap-2"><ShieldCheck size={20} className="text-saffron-600" /> Manager approval</span>}>
      {approval && (
        <>
          <div className="mb-4 rounded-2xl bg-saffron-50 p-3 text-sm ring-1 ring-saffron-100">
            <div className="font-medium text-saffron-600">{permLabel[approval.perm]}</div>
            <div className="text-ink-600">{approval.reason}</div>
          </div>
          <div className="mb-4 flex gap-2">
            {approvers.map((a) => (
              <button key={a.id} onClick={() => (setWho(a.id), setPin(''))} className={cn('flex flex-1 items-center gap-2 rounded-2xl p-2.5 text-left ring-1 transition', who === a.id ? 'bg-brand-50 ring-2 ring-brand-400' : 'ring-ink-200')}>
                <Avatar name={a.name} />
                <span className="leading-tight"><span className="block text-[13px] font-medium">{a.name}</span><span className="text-[11px] text-ink-500">{a.role}</span></span>
              </button>
            ))}
          </div>
          <motion.div key={shake} animate={shake ? { x: [0, -10, 10, -6, 6, 0] } : {}} className="mb-4 flex justify-center gap-3">
            {[0, 1, 2, 3].map((i) => <motion.span key={i} animate={{ scale: pin.length > i ? 1.15 : 1 }} transition={spring} className={cn('size-3.5 rounded-full', pin.length > i ? 'bg-saffron-500' : 'bg-ink-200')} />)}
          </motion.div>
          <div className="grid grid-cols-3 gap-2">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((k) =>
              k === '' ? <span key="b" /> : (
                <motion.button key={k} whileTap={{ scale: 0.9 }} onClick={() => setPin((p) => (k === 'del' ? p.slice(0, -1) : p.length < 4 ? p + k : p))} className="grid h-12 place-items-center rounded-xl bg-ink-50 text-lg font-medium hover:bg-ink-100">
                  {k === 'del' ? <Delete size={18} /> : k}
                </motion.button>
              )
            )}
          </div>
          <p className="mt-3 text-center text-xs text-ink-500">Logged in the audit trail with the approver's name · demo PIN 1234</p>
        </>
      )}
    </Modal>
  )
}

function BillPrint({ o, terminal }: { o: Order; terminal: string }) {
  const t = totals(o.lines, o.discountPct)
  const row = (a: string, b: string, bold?: boolean) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: bold ? 700 : 400 }}><span>{a}</span><span>{b}</span></div>
  )
  const hr = <div style={{ borderTop: '1px dashed #000', margin: '4px 0' }} />
  return (
    <div>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 16, fontWeight: 800 }}>BiteChez</div>
        <div>Connaught Place, New Delhi</div>
        <div>GSTIN 07ABCDE1234F1Z5 · FSSAI 13324999000123</div>
        <div style={{ fontWeight: 700, marginTop: 2 }}>TAX INVOICE</div>
      </div>
      {hr}
      {row(`Bill: ${o.billNo ?? 'DRAFT'}`, o.tableId ? `Table ${o.tableId}` : o.channel)}
      {row(new Date(o.paidAt ?? Date.now()).toLocaleString('en-IN'), `Term ${terminal}`)}
      {o.customer && row('Customer', o.customer)}
      {hr}
      {o.lines.map((l) => (
        <div key={l.key}>
          {row(`${l.name}${l.variant ? ` (${l.variant})` : ''}`, '')}
          {row(`  ${l.qty} x ${l.unitPrice.toFixed(2)}`, (l.qty * l.unitPrice).toFixed(2))}
        </div>
      ))}
      {hr}
      {row('Subtotal', t.subtotal.toFixed(2))}
      {t.discount > 0 && row(`Discount ${o.discountPct}%`, `-${t.discount.toFixed(2)}`)}
      {row('CGST @2.5%', (t.gst / 2).toFixed(2))}
      {row('SGST @2.5%', (t.gst / 2).toFixed(2))}
      {hr}
      {row('GRAND TOTAL', `Rs ${t.total.toFixed(2)}`, true)}
      {o.payMode && row('Paid by', o.payMode)}
      {hr}
      <div style={{ textAlign: 'center' }}>Thank you, visit again<br />Powered by BiteChez POS</div>
    </div>
  )
}

function KotPrint({ k }: { k: Kot }) {
  return (
    <div>
      <div style={{ textAlign: 'center', fontSize: 15, fontWeight: 800 }}>KOT #{k.no} · {k.station}</div>
      <div style={{ textAlign: 'center', fontSize: 14, fontWeight: 700 }}>{k.label}</div>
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
  useEffect(() => {
    if (!printJob) return
    const t = setTimeout(async () => {
      await printNow()
      log(printJob.kind === 'bill' ? 'Print bill' : 'Print KOT', printJob.kind === 'bill' ? orders.find((o) => o.id === printJob.orderId)?.billNo ?? 'draft' : `KOT #${kots.find((k) => k.id === printJob.kotId)?.no}`)
      print(null)
    }, 60)
    return () => clearTimeout(t)
  }, [printJob, print, log, orders, kots])
  if (!printJob) return null
  const o = printJob.kind === 'bill' ? printJob.order ?? orders.find((x) => x.id === printJob.orderId) : undefined
  const k = printJob.kind === 'kot' ? kots.find((x) => x.id === printJob.kotId) : undefined
  return createPortal(<div id="print-area">{o ? <BillPrint o={o} terminal={terminalId} /> : k ? <KotPrint k={k} /> : null}</div>, document.body)
}
