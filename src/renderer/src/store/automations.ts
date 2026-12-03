import { usePos, totals, type Order } from './pos'
import { useOps, fillTemplate, usesPerSale } from './ops'
import { staff } from '@/data/seed'
import { useAccount } from './account'

// Background rules that react to what happens at the counter. They run on the terminal itself,
// so they keep working offline; WhatsApp messages wait in the queue until the API is connected.

/** The owner's own number (from sign-up) gets the daily report and low-stock alerts. */
const ownerPhone = () => useAccount.getState().account?.owner.mobile ?? ''

function automation(name: string) {
  return useOps.getState().automations.find((a) => a.name === name && a.enabled)
}

function onBillSettled(o: Order) {
  const ops = useOps.getState()
  const pos = usePos.getState()
  const who = staff.find((s) => s.id === pos.staffId)?.name ?? 'System'

  // 1. recipe-based raw material deduction (stock ledger, so two counters offline both deduct correctly).
  // Recipes include their prep wastage; an item sold by weight has its recipe for 1 kg, so it is scaled by the weight.
  for (const l of o.lines)
    for (const r of usesPerSale(l.itemId, ops)) {
      const q = Math.round(r.qty * l.qty * (l.weight ?? 1) * 1000) / 1000
      if (q) ops.move(r.rmId, -q, 'sale', who, `${l.qty}× ${l.name}${l.variant ? ` (${l.variant})` : ''}`, o.billNo)
    }
  // (2. low-stock alerts: watchStock below, for every kind of stock change.)

  // Coupon on the bill: one more use.
  if (o.coupon) ops.useCoupon(o.coupon.id)

  // 3. cash sale into the drawer log
  if (o.payMode === 'Cash') ops.drawerEvent({ kind: 'cash sale', amount: totals(o.lines, o.discountPct).total, by: who, note: o.billNo })

  // 4. digital bill + feedback request to the guest, when we know their number.
  // Signed in to BiteChez cloud, the server sends these (with the bill PDF), once per order.
  const c = o.customer ? pos.customers.find((x) => x.name === o.customer) : undefined
  if (c && !useAccount.getState().account) {
    const a1 = automation('Digital bill (PDF)')
    if (a1) ops.queueMessage({ to: c.phone, name: c.name, automation: a1.name, text: fillTemplate(a1.template, { name: c.name.split(' ')[0], bill: o.billNo ?? '', amount: totals(o.lines, o.discountPct).total }) })
    const a3 = automation('Feedback request')
    if (a3) ops.queueMessage({ to: c.phone, name: c.name, automation: a3.name, text: fillTemplate(a3.template, { name: c.name.split(' ')[0] }), status: 'scheduled', sendAt: Date.now() + 3600000 })
  }
}

/** Owner WhatsApp alert when a material drops below its minimum, from a sale, prep, wastage or a count. The on-screen card is in LiveAlerts. */
function watchStock() {
  return useOps.subscribe((s, prev) => {
    if (s.rawMaterials === prev.rawMaterials) return
    const a5 = automation('Low-stock alert')
    if (!a5) return
    const was = new Map(prev.rawMaterials.map((r) => [r.id, r.stock]))
    for (const r of s.rawMaterials) {
      const w = was.get(r.id)
      if (w !== undefined && w >= r.min && r.stock < r.min)
        useOps.getState().queueMessage({ to: ownerPhone(), name: 'Owner', automation: a5.name, text: fillTemplate(a5.template, { item: r.name, stock: `${r.stock} ${r.unit}`, min: `${r.min} ${r.unit}` }) })
    }
  })
}

export function startAutomations() {
  const unStock = watchStock()
  const unsub = usePos.subscribe((s, prev) => {
    if (s.orders !== prev.orders) {
      const prevStatus = new Map(prev.orders.map((o) => [o.id, o.status]))
      for (const o of s.orders) if (o.status === 'paid' && prevStatus.get(o.id) === 'open') onBillSettled(o)
    }
    if (s.shifts !== prev.shifts) {
      const closed = s.shifts.find((x) => x.end && !prev.shifts.find((p) => p.id === x.id)?.end)
      const a4 = automation('Daily sales report to owner')
      if (closed && a4) useOps.getState().queueMessage({ to: ownerPhone(), name: 'Owner', automation: a4.name, text: fillTemplate(a4.template, { amount: closed.sales.toLocaleString('en-IN'), orders: closed.orders }) })
    }
    if (s.tables !== prev.tables) {
      const a8 = automation('Table booking confirmation')
      for (const t of s.tables) {
        const p = prev.tables.find((x) => x.id === t.id)
        if (a8 && t.status === 'reserved' && p?.status !== 'reserved') useOps.getState().queueMessage({ to: 'Guest on booking', name: t.reservedFor ?? 'Guest', automation: a8.name, text: fillTemplate(a8.template, { table: t.name, time: t.reservedFor ?? 'tonight' }) })
      }
    }
  })
  // scheduled messages become due
  const t = setInterval(() => {
    const due = useOps.getState().messages.some((m) => m.status === 'scheduled' && (m.sendAt ?? 0) <= Date.now())
    if (due) useOps.setState((s) => ({ messages: s.messages.map((m) => (m.status === 'scheduled' && (m.sendAt ?? 0) <= Date.now() ? { ...m, status: 'queued' } : m)) }))
  }, 60000)
  return () => (unsub(), unStock(), clearInterval(t))
}
