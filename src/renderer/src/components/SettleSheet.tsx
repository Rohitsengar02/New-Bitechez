import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { Banknote, CreditCard, Smartphone, Globe, Loader2, ChefHat, AlertCircle } from 'lucide-react'
import { usePos, totals, type Order, type PayMode } from '@/store/pos'
import { useOnlineGateway, payOrderOnline, providerName } from '@/lib/onlinePay'
import { errMsg } from '@/store/account'
import { Modal, spring } from './ui'
import { inr, cn } from '@/lib/format'

/** One place to settle an open order: tables, orders board. Online opens the restaurant's own gateway. */
export function SettleSheet({ order, open, onClose, title }: { order: Order | null | undefined; open: boolean; onClose: () => void; title: string }) {
  const settleOrder = usePos((s) => s.settleOrder)
  const gw = useOnlineGateway()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => {
    if (open) (setErr(''), setBusy(false))
  }, [open])
  if (!order) return null
  const total = totals(order.lines, order.discountPct).total
  const online = async () => {
    setBusy(true)
    setErr('')
    try {
      const r = await payOrderOnline(order)
      if (r.status === 'paid') return onClose()
      if (r.status === 'pending') setErr(r.message)
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  const modes: [PayMode, typeof Smartphone][] = [['UPI', Smartphone], ['Cash', Banknote], ['Card', CreditCard]]
  return (
    <Modal open={open} onClose={() => !busy && onClose()} title={title}>
      <div className="mb-4 rounded-2xl bg-ink-900 p-4 text-white">
        <div className="text-xs text-ink-300">Amount due</div>
        <div className="text-3xl font-extrabold tabular">{inr(total)}</div>
      </div>
      {gw && (
        <motion.button whileTap={{ scale: 0.97 }} transition={spring} disabled={busy} onClick={online} className="mb-2 flex w-full items-center gap-3 rounded-2xl bg-brand-500 p-4 text-left text-white shadow-(--shadow-glow) transition hover:bg-brand-600 disabled:opacity-70">
          <span className="grid size-11 place-items-center rounded-xl bg-white/15">{busy ? <Loader2 size={22} className="animate-spin" /> : <Globe size={22} />}</span>
          <span className="flex-1">
            <span className="block text-base font-extrabold">{busy ? 'Waiting for payment…' : `Pay online ${inr(total)}`}</span>
            <span className="block text-xs text-white/80">UPI, cards, wallets and netbanking through {providerName(gw.provider)}</span>
          </span>
        </motion.button>
      )}
      <div className="grid grid-cols-3 gap-2">
        {modes.map(([m, Icon]) => (
          <motion.button key={m} whileTap={{ scale: 0.94 }} transition={spring} disabled={busy} onClick={() => (settleOrder(order.id, m), onClose())} className={cn('flex flex-col items-center gap-2 rounded-2xl p-4 ring-1 ring-ink-200 hover:bg-brand-50 hover:ring-brand-300 disabled:opacity-50')}>
            <Icon size={24} className="text-brand-600" />
            <span className="text-sm font-bold">{m}</span>
          </motion.button>
        ))}
      </div>
      {err && <div className="mt-3 flex items-start gap-2 rounded-xl bg-saffron-50 p-3 text-sm text-ink-700 ring-1 ring-saffron-200"><AlertCircle size={16} className="mt-0.5 shrink-0 text-saffron-600" />{err}</div>}
      <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-400"><ChefHat size={13} /> Ready KOTs for this order are marked served automatically.</p>
    </Modal>
  )
}
