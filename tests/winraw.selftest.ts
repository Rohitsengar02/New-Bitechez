// Runs on a real Windows machine (the printer-selftest workflow): sends receipts through the raw print helper
// to a "Generic / Text Only" printer whose port is a file, then checks every byte arrived unchanged.
import { readFileSync, existsSync, statSync } from 'node:fs'
import { rawPrint, rawStatus, stopRawHelper } from '../src/main/winraw'

const PRINTER = process.env.BZ_PRINTER ?? 'BiteChez Test'
const FILE = process.env.BZ_FILE ?? 'C:\\bz\\out.prn'
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
let failed = 0
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`)
  if (!ok) failed++
}

async function waitFile(min: number) {
  for (let i = 0; i < 60; i++) {
    if (existsSync(FILE) && statSync(FILE).size >= min) return readFileSync(FILE)
    await sleep(500)
  }
  return existsSync(FILE) ? readFileSync(FILE) : Buffer.alloc(0)
}

;(async () => {
  // Every byte value, plus a real-looking ESC/POS receipt with cut and drawer kick.
  const receipt = Buffer.concat([
    Buffer.from([0x1b, 0x40, 0x1b, 0x61, 0x01, 0x1b, 0x45, 0x01]),
    Buffer.from('BiteChez raw self test\n'),
    Buffer.from(Array.from({ length: 256 }, (_, i) => i)),
    Buffer.from([0x1d, 0x56, 0x42, 0x00, 0x1b, 0x70, 0x00, 0x19, 0xfa])
  ])
  const t0 = Date.now()
  await rawPrint(PRINTER, receipt, 'BiteChez self test')
  console.log(`first job (includes starting the helper): ${Date.now() - t0} ms`)
  const got = await waitFile(receipt.length)
  check(got.equals(receipt), `bytes arrive unchanged (${got.length}/${receipt.length})`)

  // A second job reuses the running helper and should be quick.
  const t1 = Date.now()
  const big = Buffer.alloc(60_000, 0x41)
  await rawPrint(PRINTER, big, 'BiteChez big')
  const ms = Date.now() - t1
  console.log(`second job, 60 KB: ${ms} ms`)
  check(ms < 5000, 'second job under 5 s')

  const st = await rawStatus(PRINTER)
  console.log('status', JSON.stringify(st))
  check(st.found === true, 'status finds the printer')

  const missing = await rawStatus('No Such Printer 123')
  check(missing.found === false, 'status reports a missing printer')

  try {
    await rawPrint('No Such Printer 123', Buffer.from('x'))
    check(false, 'printing to a missing printer fails')
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e)
    console.log('missing printer error:', m)
    check(/no printer with this name|1801/i.test(m), 'missing printer gives a plain error')
  }

  stopRawHelper()
  console.log(failed ? `${failed} FAILED` : 'ALL PASSED')
  process.exit(failed ? 1 : 0)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
