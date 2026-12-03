// Print queue and receipt tests. Run: npm run test:print
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { useJobs, enqueue, retry, retryable, recoverOnStart, setExecutor, BACKOFF, type JobPayload } from '../src/renderer/src/lib/printQueue'
import { refundDoc, billDoc, kotDoc, docLines, toEscpos, defaultTemplate, Doc } from '../src/renderer/src/lib/escpos'

// Fast backoff for tests.
BACKOFF.splice(0, BACKOFF.length, 5, 5, 5)

const P = (id: string) => ({ id, name: 'Printer ' + id, kind: 'lan' })
const payload: JobPayload = { type: 'bytes', b64: 'AAA=' }
let behaviour: (id: string, n: number) => void = () => {}
const calls: string[] = []
const outcomes: [string, boolean][] = []
setExecutor(
  async (printerId) => {
    calls.push(printerId)
    behaviour(printerId, calls.filter((c) => c === printerId).length)
  },
  (id, ok) => outcomes.push([id, ok])
)
const reset = () => {
  useJobs.setState({ jobs: [] })
  calls.length = 0
  outcomes.length = 0
  behaviour = () => {}
}

test('a job that prints is marked printed and its receipt data is dropped', async () => {
  reset()
  const ok = await enqueue({ printer: P('a'), kind: 'bill', title: 'Bill B-1', payload, key: 'bill:1', orderId: 'o1' })
  assert.equal(ok, true)
  const j = useJobs.getState().jobs[0]
  assert.equal(j.status, 'printed')
  assert.equal(j.payload, undefined)
  assert.ok(j.printedAt)
  assert.deepEqual(outcomes, [['a', true]])
})

test('the same key on the same printer prints once a day', async () => {
  reset()
  await enqueue({ printer: P('a'), kind: 'kot', title: 'KOT 1', payload, key: 'kot:1' })
  const again = await enqueue({ printer: P('a'), kind: 'kot', title: 'KOT 1', payload, key: 'kot:1' })
  assert.equal(again, true)
  assert.equal(calls.length, 1)
  // Another printer with the same key still prints.
  await enqueue({ printer: P('b'), kind: 'kot', title: 'KOT 1', payload, key: 'kot:1' })
  assert.equal(calls.length, 2)
})

test('two taps at once print once', async () => {
  reset()
  const [x, y] = await Promise.all([
    enqueue({ printer: P('a'), kind: 'bill', title: 'B', payload, key: 'k' }),
    enqueue({ printer: P('a'), kind: 'bill', title: 'B', payload, key: 'k' })
  ])
  assert.equal(x && y, true)
  assert.equal(calls.length, 1)
})

test('a failing printer is retried, then the job is failed with the error and never marked printed', async () => {
  reset()
  behaviour = () => { throw new Error('Printer did not answer') }
  const ok = await enqueue({ printer: P('a'), kind: 'bill', title: 'Bill', payload, key: 'b2' })
  assert.equal(ok, false)
  const j = useJobs.getState().jobs[0]
  assert.equal(j.status, 'failed')
  assert.equal(j.attempts, 4)
  assert.equal(j.error, 'Printer did not answer')
  assert.ok(j.payload, 'kept for retry')
  assert.equal(calls.length, 4)
  assert.deepEqual(outcomes, [['a', false]])
})

test('a printer that recovers on the second try prints', async () => {
  reset()
  behaviour = (_id, n) => { if (n < 2) throw new Error('busy') }
  assert.equal(await enqueue({ printer: P('a'), kind: 'kot', title: 'K', payload }), true)
  assert.equal(useJobs.getState().jobs[0].attempts, 2)
})

test('a failed key can be printed again, and retry() prints a failed job', async () => {
  reset()
  behaviour = () => { throw new Error('off') }
  await enqueue({ printer: P('a'), kind: 'bill', title: 'B', payload, key: 'b3', maxAttempts: 1 })
  assert.equal(retryable('a').length, 1)
  behaviour = () => {}
  const id = useJobs.getState().jobs[0].id
  assert.equal(await retry(id), true)
  assert.equal(useJobs.getState().jobs[0].status, 'printed')
  assert.equal(retryable('a').length, 0)
})

test('jobs on one printer run one at a time, in order', async () => {
  reset()
  const order: string[] = []
  let running = 0
  setExecutor(
    async (_p, pl) => {
      running++
      assert.equal(running, 1)
      await new Promise((r) => setTimeout(r, 5))
      order.push((pl as { b64: string }).b64)
      running--
    },
    () => {}
  )
  await Promise.all(['1', '2', '3'].map((b64) => enqueue({ printer: P('a'), kind: 'kot', title: b64, payload: { type: 'bytes', b64 } })))
  assert.deepEqual(order, ['1', '2', '3'])
  setExecutor(async (printerId) => { calls.push(printerId); behaviour(printerId, 0) }, (id, ok) => outcomes.push([id, ok]))
})

test('after a restart: a job cut off mid-print is never reprinted by itself; stale queued jobs wait; fresh ones print', async () => {
  reset()
  const now = Date.now()
  const base = { printerId: 'a', printerName: 'A', kind: 'kot' as const, title: 'K', copies: 1, attempts: 0, maxAttempts: 4, updatedAt: now, payload }
  useJobs.setState({
    jobs: [
      { ...base, id: 'j1', status: 'printing', createdAt: now - 1000 },
      { ...base, id: 'j2', status: 'queued', createdAt: now - 10 * 60_000 },
      { ...base, id: 'j3', status: 'queued', createdAt: now - 1000 }
    ]
  })
  recoverOnStart(now)
  await new Promise((r) => setTimeout(r, 50))
  const by = Object.fromEntries(useJobs.getState().jobs.map((j) => [j.id, j]))
  assert.equal(by.j1.status, 'failed')
  assert.equal(by.j1.interrupted, true)
  assert.equal(by.j2.status, 'failed')
  assert.equal(by.j3.status, 'printed')
  assert.equal(retryable('a', now).map((j) => j.id).join(), '', 'interrupted and stale jobs are not auto-retried')
})

// ---------- receipts ----------

const outlet = { name: 'Aao Ji Cafe', address: 'MG Road', phone: '9800000000', gstin: '09ABCDE1234F1Z5', gstRate: 5 }
const bill = { billNo: 'B-1042', label: 'Table 4', at: Date.now(), lines: [{ name: 'Paneer Tikka', qty: 1, price: 280 }, { name: 'Masala Chai', qty: 2, price: 30 }], subtotal: 340, discount: 0, gst: 17, total: 357, payMode: 'Cash' }

for (const cols of [32, 48]) {
  test(`refund slip lays out on ${cols} columns`, () => {
    const d = refundDoc({ ...bill, reason: 'Guest complaint', refundAt: Date.now() }, outlet, defaultTemplate, cols, false)
    const lines = docLines(d)
    const text = lines.join('\n')
    assert.match(text, /REFUND RECEIPT/)
    assert.match(text, /Against bill\s+B-1042/)
    assert.match(text, /REFUNDED\s+Rs 357\.00/)
    assert.match(text, /Reason: Guest complaint/)
    for (const l of lines) assert.ok([...l].length <= cols, `line too wide: "${l}"`)
  })
}

test('a packed doc rebuilds to the same ESC/POS bytes (what the queue stores)', () => {
  const d = billDoc(bill, outlet, defaultTemplate, 48, false)
  const packed = JSON.parse(JSON.stringify({ cols: d.cols, pad: d.pad, rows: d.rows }))
  const back = Object.assign(new Doc(packed.cols), { pad: packed.pad, rows: packed.rows })
  assert.deepEqual(toEscpos(back, { paper: 80, cut: true }), toEscpos(d, { paper: 80, cut: true }))
})

test('KOT for the Beverage station', () => {
  const d = kotDoc({ no: 12, station: 'Beverage', label: 'Table 2', channel: 'Dine In', at: Date.now(), items: [{ name: 'Cold Coffee', qty: 2 }] }, defaultTemplate, 32)
  assert.match(docLines(d).join('\n'), /BEVERAGE/)
})

test('KOT for items added to a takeaway order shows the KOT number, added-items mark and customer', () => {
  const d = kotDoc({ no: 58, station: 'Main', label: 'Takeaway #1050', channel: 'Takeaway', at: Date.now(), items: [{ name: 'Butter Naan', qty: 2 }], customer: 'Rahul', phone: '9876543210', addOn: true }, defaultTemplate, 32)
  const text = docLines(d).join('\n')
  assert.match(text, /KOT #58/)
  assert.match(text, /ADDED ITEMS/)
  assert.match(text, /Rahul - 9876543210/)
})

test('bill shows the customer name and mobile number', () => {
  const text = docLines(billDoc({ ...bill, label: 'Takeaway #1050', customer: 'Rahul', phone: '9876543210' }, outlet, defaultTemplate, 48, false)).join('\n')
  assert.match(text, /Customer\s+Rahul 9876543210/)
})

// ---------- department printing ----------
import { kotSlips } from '../src/renderer/src/lib/kotRouting'

const kot = (items: { name: string; station?: string }[], station = 'Main') =>
  ({ id: 'k1', no: 7, orderId: 'o1', label: 'Table 1', channel: 'Dine In', station, status: 'new', createdAt: Date.now(), items: items.map((i) => ({ qty: 1, veg: true, ...i })) }) as never

test('a mixed KOT splits: kitchen items to the kitchen printer, drinks to the beverage printer', () => {
  const k = kot([{ name: 'Crispy Corn', station: 'Tandoor' }, { name: 'Masala Chai', station: 'Beverage' }, { name: 'Dal', station: 'Main' }], 'Tandoor')
  const slips = kotSlips([k], [{ id: 'kitchen', stations: ['Main', 'Tandoor'] }, { id: 'drinks', stations: ['Beverage', 'Bar'] }])
  const by = Object.fromEntries(slips.map((s) => [s.printerId, s.groups.flatMap((g) => g.items.map((i) => i.name))]))
  assert.deepEqual(by.kitchen, ['Crispy Corn', 'Dal'])
  assert.deepEqual(by.drinks, ['Masala Chai'])
})

test('a printer with no stations picked gets the whole order; a department nobody takes prints everywhere', () => {
  const k = kot([{ name: 'Brownie', station: 'Dessert' }, { name: 'Lassi', station: 'Beverage' }])
  const slips = kotSlips([k], [{ id: 'all', stations: [] }, { id: 'drinks', stations: ['Beverage'] }])
  const by = Object.fromEntries(slips.map((s) => [s.printerId, s.groups.flatMap((g) => g.items.map((i) => i.name))]))
  assert.deepEqual(by.all, ['Brownie', 'Lassi'])
  assert.deepEqual(by.drinks, ['Lassi'])
  const only = kotSlips([k], [{ id: 'drinks', stations: ['Beverage'] }])
  assert.deepEqual(only[0].groups.flatMap((g) => g.items.map((i) => i.name)), ['Brownie', 'Lassi'], 'Dessert has no printer, so it is not lost')
})

test('older KOTs without item stations route by the KOT station', () => {
  const k = kot([{ name: 'Beer' }], 'Bar')
  const slips = kotSlips([k], [{ id: 'kitchen', stations: ['Main'] }, { id: 'bar', stations: ['Bar'] }])
  assert.deepEqual(slips.map((s) => s.printerId), ['bar'])
})

test('a print from a button is only a duplicate within the double-tap window', async () => {
  reset()
  await enqueue({ printer: P('a'), kind: 'bill', title: 'B', payload, key: 'tap', dedupeWithinMs: 4000 })
  await enqueue({ printer: P('a'), kind: 'bill', title: 'B', payload, key: 'tap', dedupeWithinMs: 4000 })
  assert.equal(calls.length, 1)
  // Pretend the first one was 5 seconds ago: a deliberate reprint prints again.
  useJobs.setState({ jobs: useJobs.getState().jobs.map((j) => ({ ...j, createdAt: j.createdAt - 5000 })) })
  await enqueue({ printer: P('a'), kind: 'bill', title: 'B', payload, key: 'tap', dedupeWithinMs: 4000 })
  assert.equal(calls.length, 2)
})

// ---------- print bridge (desktop side) ----------
import { createBridge, bitechezOrigin, BRIDGE_PORT } from '../src/main/printBridge'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('print bridge: origins, pairing, auth and printing', async () => {
  const sent: { t: unknown; data: Buffer }[] = []
  const b = createBridge({
    version: '9.9.9',
    statePath: join(tmpdir(), `bz-bridge-${Date.now()}.json`),
    allowOrigin: bitechezOrigin,
    send: async (t, data) => void sent.push({ t, data }),
    discover: async () => ({ lan: [], serial: [], system: [], raw: true })
  })
  await b.setEnabled(true)
  const base = `http://127.0.0.1:${BRIDGE_PORT}/bz-print/v1`
  try {
    const site = { Origin: 'https://bitechez.com' }
    const hello = await (await fetch(base + '/hello', { headers: site })).json()
    assert.deepEqual(hello, { app: 'BiteChez', version: '9.9.9', paired: false })

    // Other websites are refused, BiteChez subdomains allowed.
    assert.equal((await fetch(base + '/hello', { headers: { Origin: 'https://evil.example' } })).status, 403)
    assert.equal(bitechezOrigin('https://cafe.bitechez.com'), true)
    assert.equal(bitechezOrigin('https://bitechez.com.evil.io'), false)

    // Chrome's private network preflight.
    const pre = await fetch(base + '/print', { method: 'OPTIONS', headers: { ...site, 'Access-Control-Request-Private-Network': 'true' } })
    assert.equal(pre.headers.get('access-control-allow-private-network'), 'true')

    // Not paired: printing is refused.
    const job = { target: { kind: 'lan', host: '192.168.1.50', port: 9100 }, b64: Buffer.from('hello').toString('base64') }
    assert.equal((await fetch(base + '/print', { method: 'POST', headers: site, body: JSON.stringify(job) })).status, 401)

    // Pairing needs the code shown on the desktop.
    assert.equal((await fetch(base + '/pair', { method: 'POST', headers: site, body: JSON.stringify({ code: '000000' }) })).status, 400, 'no code open')
    const { code } = b.newCode()
    const wrong = code === '123456' ? '654321' : '123456'
    assert.equal((await fetch(base + '/pair', { method: 'POST', headers: site, body: JSON.stringify({ code: wrong }) })).status, 401)
    const ok = await fetch(base + '/pair', { method: 'POST', headers: site, body: JSON.stringify({ code, name: 'Chrome' }) })
    const { token } = await ok.json()
    assert.ok(token && token.length > 30)
    // The code works once.
    assert.equal((await fetch(base + '/pair', { method: 'POST', headers: site, body: JSON.stringify({ code }) })).status, 400)

    const auth = { ...site, 'X-BiteChez-Token': token }
    const r = await fetch(base + '/print', { method: 'POST', headers: auth, body: JSON.stringify(job) })
    assert.equal(r.status, 200)
    assert.equal(sent.length, 1)
    assert.equal(sent[0].data.toString(), 'hello')
    assert.deepEqual(sent[0].t, { kind: 'lan', host: '192.168.1.50', port: 9100 })

    // Bad targets are rejected.
    assert.equal((await fetch(base + '/print', { method: 'POST', headers: auth, body: JSON.stringify({ ...job, target: { kind: 'lan', host: 'a b' } }) })).status, 400)

    // Revoked browsers can't print.
    b.forget()
    assert.equal((await fetch(base + '/print', { method: 'POST', headers: auth, body: JSON.stringify(job) })).status, 401)
  } finally {
    b.stop()
  }
})
