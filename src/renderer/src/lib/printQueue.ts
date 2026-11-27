import { create } from 'zustand'
import { persist } from 'zustand/middleware'

// The print queue: every bill, KOT, refund slip and test page becomes a job for one printer.
//
// - Jobs are saved on the device, so a failed job is still there after a reload, with its error and a Retry button.
// - One job at a time per printer, so two bills never mix on the paper.
// - A job is only marked printed when the printer path reports success. Bills and orders are never touched here:
//   billing saves the bill first, printing is a separate job that can fail and be retried.
// - Duplicate protection: a job with the same key on the same printer is not printed twice in a day (a reprint is a
//   deliberate new job with no key, and the slip says DUPLICATE or REPRINT).
// - Failed jobs retry with backoff, and again by themselves when the printer comes back (see watchPrinters in printing.ts).

export type JobKind = 'bill' | 'kot' | 'refund' | 'test' | 'drawer'
export type JobStatus = 'queued' | 'printing' | 'printed' | 'failed'

/** What gets sent. A laid-out receipt (rows of the Doc) or raw bytes. Dropped once the job is printed. */
export type JobPayload =
  | { type: 'doc'; doc: { cols: number; pad: number; rows: unknown[] }; extra?: { cut?: boolean; drawer?: boolean; beep?: boolean } }
  | { type: 'bytes'; b64: string }

export interface PrintJobRec {
  id: string
  /** Same key + same printer = the same print. Empty for deliberate reprints. */
  key?: string
  printerId: string
  printerName: string
  kind: JobKind
  /** Shown in the print log, e.g. "Bill B-1042" or "KOT #57 Main". */
  title: string
  /** The order this print belongs to, so the order screen can show its print status. */
  orderId?: string
  copies: number
  status: JobStatus
  attempts: number
  maxAttempts: number
  error?: string
  /** Set when the app closed in the middle of sending: it may or may not have printed, so it is never retried by itself. */
  interrupted?: boolean
  createdAt: number
  updatedAt: number
  printedAt?: number
  payload?: JobPayload
}

const DAY = 86_400_000
const KEEP = 400
/** Waits between attempts. */
export const BACKOFF = [1500, 4000, 10000]
/** A queued job older than this when the app starts is not printed by itself (a KOT from yesterday is no use). */
const STALE_ON_START = 2 * 60_000

const newId = () => 'job_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString()

interface QueueState {
  jobs: PrintJobRec[]
  put: (j: PrintJobRec) => void
  patch: (id: string, p: Partial<PrintJobRec>) => void
  clearDone: () => void
}

/** Old jobs are dropped, and printed jobs keep only what the log shows. */
export function prune(jobs: PrintJobRec[], now = Date.now()) {
  const keep = jobs.filter((j) => now - j.createdAt < 3 * DAY)
  return keep.slice(-KEEP)
}

export const useJobs = create<QueueState>()(
  persist(
    (set) => ({
      jobs: [],
      put: (j) => set((s) => ({ jobs: prune([...s.jobs, j]) })),
      patch: (id, p) => set((s) => ({ jobs: s.jobs.map((j) => (j.id === id ? { ...j, ...p, updatedAt: Date.now() } : j)) })),
      clearDone: () => set((s) => ({ jobs: s.jobs.filter((j) => j.status !== 'printed') }))
    }),
    { name: 'bitechez-print-jobs', version: 1 }
  )
)

// ---------- the worker ----------

export interface PrinterRef {
  id: string
  name: string
  kind: string
}
type Executor = (printerId: string, payload: JobPayload, copies: number) => Promise<void>
type Outcome = (printerId: string, ok: boolean, error?: string) => void

let exec: Executor | null = null
let onOutcome: Outcome = () => {}
/** printing.ts plugs in how a payload reaches a printer and what happens to the printer's status after a job. */
export function setExecutor(e: Executor, o: Outcome) {
  exec = e
  onOutcome = o
}

const chains = new Map<string, Promise<unknown>>()
const waiters = new Map<string, ((ok: boolean) => void)[]>()
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function settle(id: string, ok: boolean) {
  const w = waiters.get(id)
  waiters.delete(id)
  w?.forEach((f) => f(ok))
}

function waitFor(id: string) {
  return new Promise<boolean>((resolve) => waiters.set(id, [...(waiters.get(id) ?? []), resolve]))
}

async function attempt(id: string) {
  const st = useJobs.getState()
  const j = st.jobs.find((x) => x.id === id)
  if (!j || j.status === 'printed') return settle(id, !!j)
  if (!j.payload) {
    st.patch(id, { status: 'failed', error: 'Nothing left to print. Reprint it from the order.' })
    return settle(id, false)
  }
  if (!exec) {
    st.patch(id, { status: 'failed', error: 'Printing is not ready yet' })
    return settle(id, false)
  }
  let tries = j.attempts
  let lastErr = ''
  while (tries < j.maxAttempts) {
    if (tries > j.attempts) await sleep(BACKOFF[Math.min(tries - j.attempts - 1, BACKOFF.length - 1)])
    tries++
    useJobs.getState().patch(id, { status: 'printing', attempts: tries, error: undefined, interrupted: undefined })
    try {
      await exec(j.printerId, j.payload, j.copies)
      // Printed: drop the receipt data, keep the log line.
      useJobs.getState().patch(id, { status: 'printed', printedAt: Date.now(), payload: undefined, error: undefined })
      onOutcome(j.printerId, true)
      return settle(id, true)
    } catch (e) {
      lastErr = e instanceof Error ? e.message : String(e)
      useJobs.getState().patch(id, { status: tries < j.maxAttempts ? 'queued' : 'failed', error: lastErr })
    }
  }
  onOutcome(j.printerId, false, lastErr)
  settle(id, false)
}

function schedule(j: PrintJobRec) {
  const prev = chains.get(j.printerId) ?? Promise.resolve()
  const next = prev.catch(() => {}).then(() => attempt(j.id))
  chains.set(j.printerId, next)
}

export interface EnqueueOpts {
  printer: PrinterRef
  kind: JobKind
  title: string
  payload: JobPayload
  key?: string
  orderId?: string
  copies?: number
  maxAttempts?: number
  /** Only treat it as a duplicate if the same key was queued this recently (a double tap). Unset: once a day. */
  dedupeWithinMs?: number
}

/**
 * Adds a job and resolves when it is finally printed (true) or has failed every attempt (false).
 * A job whose key already printed (or is printing) on this printer today resolves true without printing again.
 */
export function enqueue(o: EnqueueOpts): Promise<boolean> {
  const now = Date.now()
  const st = useJobs.getState()
  if (o.key) {
    const dup = st.jobs.find(
      (j) => j.key === o.key && j.printerId === o.printer.id && j.status !== 'failed' && (o.dedupeWithinMs ? now - j.createdAt < o.dedupeWithinMs : sameDay(j.createdAt, now))
    )
    if (dup) return dup.status === 'printed' ? Promise.resolve(true) : waitFor(dup.id)
  }
  const j: PrintJobRec = {
    id: newId(),
    key: o.key,
    printerId: o.printer.id,
    printerName: o.printer.name,
    kind: o.kind,
    title: o.title,
    orderId: o.orderId,
    copies: Math.max(1, Math.min(5, o.copies ?? 1)),
    status: 'queued',
    attempts: 0,
    maxAttempts: o.maxAttempts ?? BACKOFF.length + 1,
    createdAt: now,
    updatedAt: now,
    payload: o.payload
  }
  st.put(j)
  const done = waitFor(j.id)
  schedule(j)
  return done
}

/** Tries a failed job again (from the print log, or by itself when its printer comes back). */
export function retry(id: string, opts: { attempts?: number } = {}) {
  const j = useJobs.getState().jobs.find((x) => x.id === id)
  if (!j || j.status === 'printed' || j.status === 'printing') return Promise.resolve(j?.status === 'printed')
  if (chains.has(j.printerId) && j.status === 'queued') return waitFor(id)
  useJobs.getState().patch(id, { status: 'queued', attempts: 0, maxAttempts: opts.attempts ?? 2, error: undefined, interrupted: undefined })
  const done = waitFor(id)
  schedule({ ...j })
  return done
}

/** Failed jobs worth retrying by themselves once the printer is back: recent, not interrupted mid-print. */
export function retryable(printerId: string, now = Date.now()) {
  return useJobs.getState().jobs.filter((j) => j.printerId === printerId && j.status === 'failed' && !j.interrupted && !!j.payload && now - j.createdAt < 10 * 60_000)
}

/**
 * Runs once at start. A job that was being sent when the app closed may have printed, so it is marked failed
 * (never reprinted by itself). Fresh queued jobs carry on; old ones wait for a manual retry.
 */
export function recoverOnStart(now = Date.now()) {
  const st = useJobs.getState()
  for (const j of st.jobs) {
    if (j.status === 'printing') st.patch(j.id, { status: 'failed', interrupted: true, error: 'The app closed while this was printing. Check the paper before you retry.' })
    else if (j.status === 'queued') {
      if (now - j.createdAt > STALE_ON_START) st.patch(j.id, { status: 'failed', error: 'The app closed before this printed.' })
      else schedule(j)
    }
  }
}
