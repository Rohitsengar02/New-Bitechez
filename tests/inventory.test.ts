// Weight billing, coupons and inventory maths. Run: npm run test:inventory
import './setup-dom'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fmtWeight, parseWeight, priceFor, withWeightSizes } from '../src/renderer/src/lib/weight'
import { couponPct, totals, discountLabel, usePos } from '../src/renderer/src/store/pos'
import { useOps, couponCheck, couponOff, plateCost, matCost, portionsLeft, stockAlerts, reorderQty, localDay, type Coupon } from '../src/renderer/src/store/ops'
import { menu } from '../src/renderer/src/data/seed'

test('weights format, parse and price', () => {
  assert.equal(fmtWeight(0.25, 'kg'), '250 g')
  assert.equal(fmtWeight(1, 'kg'), '1 kg')
  assert.equal(fmtWeight(1.5, 'kg'), '1.5 kg')
  assert.equal(fmtWeight(0.5, 'L'), '500 ml')
  assert.equal(parseWeight('250 g'), 0.25)
  assert.equal(parseWeight('1.5 kg'), 1.5)
  assert.equal(parseWeight('500ml'), 0.5)
  assert.equal(parseWeight('Half'), undefined)
  assert.equal(priceFor(640, 0.333), 213.12)
  const sizes = withWeightSizes({ price: 600, soldBy: 'kg' as const, variants: undefined }).variants!
  assert.deepEqual(sizes.map((v) => v.name), ['100 g', '250 g', '500 g', '750 g', '1 kg'])
  assert.deepEqual(sizes.map((v) => v.price), [60, 150, 300, 450, 600])
  for (const v of sizes) assert.ok(parseWeight(v.name))
})

test('a weighed item bills for its weight and shows it on the line', () => {
  const laddu = { ...menu[0], id: 'laddu', name: 'Besan Laddu', price: 640, soldBy: 'kg' as const, variants: undefined, addOns: undefined }
  usePos.setState({ menu: [...usePos.getState().menu, laddu], draft: { ...usePos.getState().draft, lines: [], tableId: undefined, orderId: undefined } })
  usePos.getState().addItem(laddu, { weight: 0.25 })
  usePos.getState().addItem(laddu, { weight: 0.25 })
  usePos.getState().addItem(laddu, { weight: 0.333 })
  const lines = usePos.getState().draft.lines
  assert.equal(lines.length, 2)
  assert.equal(lines[0].variant, '250 g')
  assert.equal(lines[0].qty, 2)
  assert.equal(lines[0].unitPrice, 160)
  assert.equal(lines[0].weight, 0.25)
  assert.equal(lines[1].variant, '333 g')
  assert.equal(lines[1].unitPrice, 213.12)
  assert.equal(totals(lines).subtotal, 533.12)
})

const cp = (p: Partial<Coupon>): Coupon => ({ id: 'c', code: 'TEST', kind: 'percent', value: 10, minBill: 0, validTill: '2999-01-01', uses: 0, active: true, ...p })

test('coupons check their rules and give the right rupees off', () => {
  assert.equal(couponCheck(cp({}), 100).ok, true)
  assert.equal(couponCheck(cp({ active: false }), 100).ok, false)
  assert.match(couponCheck(cp({ minBill: 500 }), 400).why!, /500/)
  assert.equal(couponCheck(cp({ validTill: '2000-01-01' }), 100).why, 'Expired')
  assert.equal(couponCheck(cp({ maxUses: 3, uses: 3 }), 100).why, 'Used up')
  const at = new Date(2026, 0, 5, 17, 30)
  assert.equal(couponCheck(cp({ happyHour: '16:00-19:00' }), 100, at).ok, true)
  assert.equal(couponCheck(cp({ happyHour: '16:00-19:00' }), 100, new Date(2026, 0, 5, 20, 0)).ok, false)
  assert.equal(couponCheck(cp({ happyHour: '22:00-02:00' }), 100, new Date(2026, 0, 5, 1, 0)).ok, true)
  assert.equal(couponOff(cp({ value: 20, maxOff: 150 }), 1000), 150)
  assert.equal(couponOff(cp({ kind: 'flat', value: 100 }), 80), 80)
  // A flat ₹100 coupon becomes the exact % for the bill, so the totals take off exactly ₹100.
  const lines = [{ key: 'a', itemId: 'x', name: 'X', addOns: [], unitPrice: 349, qty: 3, veg: true, sentQty: 0, gst: 5 }]
  const pct = couponPct({ id: 'c', code: 'FLAT100', kind: 'flat', value: 100 }, 1047)
  assert.equal(totals(lines, pct).discount, 100)
  const capped = couponPct({ id: 'c', code: 'BIG', kind: 'percent', value: 50, maxOff: 200 }, 1047)
  assert.equal(totals(lines, capped).discount, 200)
  assert.equal(discountLabel({ discountPct: pct, coupon: { id: 'c', code: 'FLAT100', kind: 'flat', value: 100 } }), 'Coupon FLAT100')
  assert.equal(discountLabel({ discountPct: 10 }), 'Discount 10%')
})

test('coupon on the cart reaches the bill and counts a use when paid', () => {
  const s = usePos.getState()
  const item = s.menu.find((m) => !m.soldBy && !m.variants)!
  usePos.setState({ draft: { ...s.draft, lines: [], tableId: undefined, orderId: undefined, channel: 'Takeaway', discountPct: 0, coupon: undefined } })
  usePos.getState().addItem(item, { qty: 4 })
  const sub = usePos.getState().draft.lines.reduce((a, l) => a + l.unitPrice * l.qty, 0)
  useOps.setState({ coupons: [cp({ id: 'cpx', code: 'FLAT50', kind: 'flat', value: 50, uses: 0 })] })
  usePos.getState().setDiscount(couponPct({ id: 'cpx', code: 'FLAT50', kind: 'flat', value: 50 }, sub), { id: 'cpx', code: 'FLAT50', kind: 'flat', value: 50 })
  const o = usePos.getState().pay('Cash')!
  assert.equal(o.coupon?.code, 'FLAT50')
  assert.equal(o.bill?.discount, 50)
})

test('recipes cost prep items, wastage and weight; alerts and reorders', () => {
  useOps.setState({
    rawMaterials: [
      { id: 'besan', name: 'Besan', unit: 'kg', stock: 2, min: 5, cost: 100 },
      { id: 'ghee', name: 'Ghee', unit: 'kg', stock: 10, min: 2, cost: 600, par: 20 },
      { id: 'sugar', name: 'Sugar', unit: 'kg', stock: 0, min: 5, cost: 45 },
      { id: 'syrup', name: 'Sugar syrup', unit: 'L', stock: 4, min: 1, cost: 0, kind: 'prep', expiry: localDay() }
    ],
    preps: { syrup: { yield: 2, lines: [{ rmId: 'sugar', qty: 1 }] } },
    recipes: { laddu: [{ rmId: 'besan', qty: 0.4 }, { rmId: 'ghee', qty: 0.3 }, { rmId: 'syrup', qty: 0.5 }] },
    recipeMeta: { laddu: { wastePct: 10 } },
    moves: []
  })
  assert.equal(matCost('syrup'), 22.5)
  // (0.4×100 + 0.3×600 + 0.5×22.5) × 1.1
  assert.equal(Math.round(plateCost('laddu') * 100) / 100, 254.38)
  // besan 2 / (0.4 × 1.1) = 4.54 kg of laddu
  assert.equal(Math.floor(portionsLeft('laddu') * 100) / 100, 4.54)
  const kinds = stockAlerts().map((a) => `${a.rm.id}:${a.kind}`)
  assert.ok(kinds.includes('sugar:out'))
  assert.ok(kinds.includes('besan:low'))
  assert.ok(kinds.includes('syrup:expiring'))
  assert.equal(reorderQty(useOps.getState().rawMaterials[0]), 8)
  assert.equal(reorderQty(useOps.getState().rawMaterials[1]), 10)
})

test('making a prep batch and a stock count go through the ledger', () => {
  useOps.setState({ rawMaterials: useOps.getState().rawMaterials.map((r) => (r.id === 'sugar' ? { ...r, stock: 3 } : r)) })
  assert.equal(useOps.getState().produce('syrup', 2, 'Test'), true)
  const st = useOps.getState()
  assert.equal(st.rawMaterials.find((r) => r.id === 'sugar')!.stock, 1)
  assert.equal(st.rawMaterials.find((r) => r.id === 'syrup')!.stock, 8)
  assert.equal(st.rawMaterials.find((r) => r.id === 'syrup')!.cost, 22.5)
  const v = useOps.getState().saveCount({ besan: 1.5, ghee: 10 }, 'Test', 'Night count')
  assert.equal(v, -50)
  assert.equal(useOps.getState().moves.filter((m) => m.reason === 'count').length, 1)
})
