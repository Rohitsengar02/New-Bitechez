import { api, ApiError } from './api'
import { chainHash } from './platform'
import { setCloudStatusHook, type QrEvent, type QrStage } from './qr'
import { usePos, newId } from '@/store/pos'
import { useOps } from '@/store/ops'
import { useDirectory, hashPin, initialsOf, type StaffMember } from '@/store/directory'
import { useAccount, applyAccount, type Account } from '@/store/account'
import type { DiningTable } from '@/data/seed'
import { useGateways } from './onlinePay'

// Cloud side of the POS for a signed-in restaurant:
// - a new restaurant starts with an empty outlet (no sample data)
// - every change is pushed to the server and other counters pull it (offline-first sync)
// - guest QR orders arrive through the server
// - WhatsApp messages from automations go to the server's send queue

type Store = { getState: () => any; setState: (p: any) => void; subscribe: (cb: (s: any, p: any) => void) => () => void }
type Spec = { name: string; store: Store; lists: { key: string; id?: (x: any) => string }[]; singles: { coll: string; keys: string[]; max?: string[] }[] }

const SPECS: Spec[] = [
  {
    name: 'pos',
    store: usePos as unknown as Store,
    lists: [{ key: 'menu' }, { key: 'categories' }, { key: 'floors' }, { key: 'tables' }, { key: 'orders' }, { key: 'kots' }, { key: 'customers' }, { key: 'requests' }, { key: 'printers' }, { key: 'shifts' }, { key: 'held' }, { key: 'incoming' }, { key: 'audit', id: (x) => String(x.hash) }],
    singles: [{ coll: 'meta', keys: ['nextNo', 'nextKot', 'billSeq', 'favourites'], max: ['nextNo', 'nextKot', 'billSeq'] }]
  },
  {
    name: 'ops',
    store: useOps as unknown as Store,
    lists: [{ key: 'rawMaterials' }, { key: 'moves' }, { key: 'suppliers' }, { key: 'pos' }, { key: 'attendance' }, { key: 'dayMarks' }, { key: 'ledger' }, { key: 'payslips' }, { key: 'holidays' }, { key: 'drawer' }, { key: 'integrations' }, { key: 'automations' }, { key: 'messages' }, { key: 'campaigns' }, { key: 'giftCards' }, { key: 'coupons' }],
    singles: [{ coll: 'outlet', keys: ['outlet'] }, { coll: 'prefs', keys: ['prefs'] }, { coll: 'hr', keys: ['hrPolicy'] }, { coll: 'recipes', keys: ['recipes'] }, { coll: 'recipeMeta', keys: ['recipeMeta'] }, { coll: 'preps', keys: ['preps'] }, { coll: 'meta', keys: ['nextPo'], max: ['nextPo'] }]
  },
  { name: 'dir', store: useDirectory as unknown as Store, lists: [{ key: 'staff' }], singles: [] }
]

// Lists where new items go to the front.
const NEWEST_FIRST = new Set(['ops/messages', 'ops/campaigns', 'ops/moves', 'ops/drawer', 'ops/giftCards', 'ops/coupons', 'ops/pos'])

const posInitial = usePos.getInitialState()
const opsInitial = useOps.getInitialState()

const DEVICE_KEY = 'bitechez-device'
const OWNER_KEY = 'bitechez-data-owner'
const metaKey = (outletId: string) => `bitechez-sync:${outletId}`

const ls = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k)
    } catch {
      return null
    }
  },
  set: (k: string, v: string) => {
    try {
      localStorage.setItem(k, v)
    } catch {
      /* ignore */
    }
  },
  del: (k: string) => {
    try {
      localStorage.removeItem(k)
    } catch {
      /* ignore */
    }
  }
}

export const deviceId = () => {
  let d = ls.get(DEVICE_KEY)
  if (!d) ls.set(DEVICE_KEY, (d = `dev_${crypto.getRandomValues(new Uint32Array(2)).join('')}`))
  return d
}

// ------------------------------------------------------------------ hashes of what the server has

type Meta = { rev: number; hashes: Record<string, string>; qrDone: string[]; waSent: Record<string, string> }
let meta: Meta = { rev: 0, hashes: {}, qrDone: [], waSent: {} }
let metaOutlet = ''
let saveTimer: ReturnType<typeof setTimeout> | undefined

function loadMeta(outletId: string) {
  metaOutlet = outletId
  try {
    meta = { rev: 0, hashes: {}, qrDone: [], waSent: {}, ...JSON.parse(ls.get(metaKey(outletId)) ?? '{}') }
  } catch {
    meta = { rev: 0, hashes: {}, qrDone: [], waSent: {} }
  }
}
function saveMeta() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => metaOutlet && ls.set(metaKey(metaOutlet), JSON.stringify({ ...meta, qrDone: meta.qrDone.slice(-500) })), 300)
}

const hashCache = new WeakMap<object, string>()
function hashOf(v: unknown): string {
  if (v && typeof v === 'object') {
    const hit = hashCache.get(v as object)
    if (hit) return hit
    const h = chainHash(JSON.stringify(v))
    hashCache.set(v as object, h)
    return h
  }
  return chainHash(JSON.stringify(v ?? null))
}

type Change = { store: string; coll: string; id: string; data?: unknown; deleted?: boolean }

/** Everything that differs from the last state the server confirmed. */
function collectChanges(): { changes: Change[]; hashes: Record<string, string> } {
  const changes: Change[] = []
  const hashes: Record<string, string> = {}
  for (const sp of SPECS) {
    const st = sp.store.getState()
    for (const l of sp.lists) {
      const prefix = `${sp.name}/${l.key}/`
      const seen = new Set<string>()
      for (const item of (st[l.key] ?? []) as any[]) {
        const id = l.id ? l.id(item) : String(item?.id ?? '')
        if (!id || seen.has(id)) continue
        seen.add(id)
        const k = prefix + id
        const h = hashOf(item)
        if (meta.hashes[k] !== h) {
          changes.push({ store: sp.name, coll: l.key, id, data: item })
          hashes[k] = h
        }
      }
      for (const k of Object.keys(meta.hashes))
        if (k.startsWith(prefix) && !seen.has(k.slice(prefix.length))) {
          changes.push({ store: sp.name, coll: l.key, id: k.slice(prefix.length), deleted: true })
          hashes[k] = ''
        }
    }
    for (const s of sp.singles) {
      const data = s.keys.length === 1 ? st[s.keys[0]] : Object.fromEntries(s.keys.map((k) => [k, st[k]]))
      const k = `${sp.name}/${s.coll}/main`
      const h = hashOf(data)
      if (meta.hashes[k] !== h) {
        changes.push({ store: sp.name, coll: s.coll, id: 'main', data })
        hashes[k] = h
      }
    }
  }
  return { changes, hashes }
}

// ------------------------------------------------------------------ engine

let token = ''
let outletId = ''
let timer: ReturnType<typeof setInterval> | undefined
let meTimer: ReturnType<typeof setInterval> | undefined
let unsubs: (() => void)[] = []
let busy = false
let dirty = false
let pushTimer: ReturnType<typeof setTimeout> | undefined
let applying = false
let blocked: string | null = null

/** The cloud outlet this counter syncs with ('' in demo or before sign-in). */
export const cloudOutletId = () => outletId

export const syncState = { lastOk: 0, error: '' as string, pending: 0 }

async function push() {
  if (!token || !outletId || blocked) return
  const { changes, hashes } = collectChanges()
  syncState.pending = changes.length
  if (!changes.length) return
  for (let i = 0; i < changes.length; i += 300) {
    const chunk = changes.slice(i, i + 300)
    await api('POST', `/api/sync/${outletId}/push`, { token, body: { deviceId: deviceId(), changes: chunk }, timeoutMs: 30_000 })
    for (const c of chunk) {
      const k = `${c.store}/${c.coll}/${c.id}`
      if (hashes[k] === '') delete meta.hashes[k]
      else meta.hashes[k] = hashes[k]
    }
    saveMeta()
  }
  syncState.pending = 0
}

type Doc = { store: string; coll: string; id: string; data: any; deleted: boolean; rev: number; device: string | null }

async function pull() {
  if (!token || !outletId) return
  for (let guard = 0; guard < 50; guard++) {
    const r = await api<{ docs: Doc[]; rev: number; more: boolean; access?: { ok: boolean; code: string | null } }>('GET', `/api/sync/${outletId}/pull?since=${meta.rev}&limit=1000`, { token, timeoutMs: 30_000 })
    if (r.docs.length) applyDocs(r.docs)
    // An admin ended the trial, suspended or renewed the restaurant: reload the account so the lock screen follows at once.
    const acc = useAccount.getState().account
    if (r.access && acc && (r.access.ok !== acc.access.ok || (r.access.code ?? null) !== (acc.access.code ?? null))) void useAccount.getState().refresh()
    meta.rev = r.rev
    saveMeta()
    if (!r.more) break
  }
}

function applyDocs(docs: Doc[]) {
  const qrInbox: Doc[] = []
  const patches = new Map<string, Record<string, any>>()
  const stateOf = (sp: Spec) => {
    let p = patches.get(sp.name)
    if (!p) patches.set(sp.name, (p = {}))
    return p
  }
  for (const d of docs) {
    if (d.store === 'qr') {
      if (d.coll === 'inbox') qrInbox.push(d)
      continue
    }
    const sp = SPECS.find((s) => s.name === d.store)
    if (!sp) continue
    const k = `${d.store}/${d.coll}/${d.id}`
    const list = sp.lists.find((l) => l.key === d.coll)
    if (list) {
      if (!d.deleted && meta.hashes[k] === hashOf(d.data)) continue
      const p = stateOf(sp)
      const cur: any[] = p[d.coll] ?? sp.store.getState()[d.coll] ?? []
      const idOf = list.id ?? ((x: any) => String(x?.id ?? ''))
      const idx = cur.findIndex((x) => idOf(x) === d.id)
      let next = cur
      if (d.deleted) {
        if (idx >= 0) next = cur.filter((_, i) => i !== idx)
        delete meta.hashes[k]
      } else {
        next = idx >= 0 ? cur.map((x, i) => (i === idx ? d.data : x)) : NEWEST_FIRST.has(`${d.store}/${d.coll}`) ? [d.data, ...cur] : [...cur, d.data]
        meta.hashes[k] = hashOf(d.data)
      }
      p[d.coll] = next
      continue
    }
    const single = sp.singles.find((s) => s.coll === d.coll)
    if (single && !d.deleted && d.data != null) {
      const p = stateOf(sp)
      const st = sp.store.getState()
      if (single.keys.length === 1) p[single.keys[0]] = d.data
      else for (const key of single.keys) if (key in d.data) p[key] = single.max?.includes(key) ? Math.max(Number(st[key]) || 0, Number(d.data[key]) || 0) : d.data[key]
      // If a counter was higher here, the next push sends the merged value back.
      meta.hashes[k] = hashOf(d.data)
    }
  }
  applying = true
  try {
    for (const [name, p] of patches) SPECS.find((s) => s.name === name)!.store.setState(p)
  } finally {
    applying = false
  }
  for (const d of qrInbox) handleQr(d)
}

/** A guest's order or waiter call from the internet. One counter takes it; the others see it marked done. */
function handleQr(d: Doc) {
  if (d.deleted || !d.data || d.data.processed || meta.qrDone.includes(d.id)) return
  // A counter's own online payment is settled by that counter (it already did, or will once the bank confirms).
  if (d.data.type === 'payment' && d.data.source === 'pos' && d.data.device && d.data.device !== deviceId()) return
  meta.qrDone.push(d.id)
  saveMeta()
  const e = d.data as QrEvent & { lines?: unknown[] }
  try {
    usePos.getState().receiveQr({ ...e, ref: (e as { ref?: string }).ref ?? d.id } as QrEvent)
  } catch (err) {
    console.warn('QR event failed', err)
  }
  void api('POST', `/api/sync/${outletId}/push`, { token, body: { deviceId: deviceId(), changes: [{ store: 'qr', coll: 'inbox', id: d.id, data: { ...d.data, processed: true, by: deviceId() } }] } }).catch(() => {})
}

let lastStatus = ''
function pushQrStatus(map: Record<string, QrStage>) {
  if (!token || !outletId) return
  const json = JSON.stringify(map)
  if (json === lastStatus) return
  lastStatus = json
  void api('POST', `/api/sync/${outletId}/push`, { token, body: { deviceId: deviceId(), changes: [{ store: 'qr', coll: 'status', id: 'map', data: map }] } }).catch(() => (lastStatus = ''))
}

async function cycle() {
  if (busy) {
    dirty = true
    return
  }
  busy = true
  try {
    do {
      dirty = false
      await push()
      await pull()
      await sendWhatsApp()
    } while (dirty)
    syncState.lastOk = Date.now()
    syncState.error = ''
    blocked = null
    if (!usePos.getState().online || usePos.getState().syncPending) usePos.setState({ online: true, syncPending: 0 })
  } catch (e) {
    syncState.error = e instanceof ApiError ? e.message : 'Sync failed'
    // The chip in the top bar shows the real connection: offline when the server cannot be reached.
    if (e instanceof ApiError && e.status === 0) usePos.setState({ online: false, syncPending: syncState.pending })
    if (e instanceof ApiError && e.status === 401) void useAccount.getState().logout()
    else if (e instanceof ApiError && e.status === 403) {
      blocked = e.code
      void useAccount.getState().refresh()
    }
  } finally {
    busy = false
  }
}

const schedulePush = () => {
  if (applying) return
  clearTimeout(pushTimer)
  pushTimer = setTimeout(() => void cycle(), 1500)
}

// ------------------------------------------------------------------ WhatsApp outbox

async function sendWhatsApp() {
  const a = useAccount.getState().account
  if (!a || !token || (a.wa.limit ?? 0) <= 0 || a.wa.status !== 'ready') return
  const due = useOps.getState().messages.filter((m) => m.status === 'queued' && !meta.waSent[m.id] && /\d{10}/.test(m.to.replace(/\D/g, '')))
  if (!due.length) return
  const r = await api<{ results: { ref: string; ok: boolean; error?: string; message?: string }[]; used: number; limit: number }>('POST', '/api/wa/send', {
    token,
    body: { outletId, messages: due.slice(0, 50).map((m) => ({ to: m.to, body: m.text, kind: m.automation === 'Campaign' ? 'campaign' : 'automation', ref: m.id })) }
  })
  const sent = new Set<string>()
  for (const x of r.results) {
    if (x.ok) sent.add(x.ref)
    meta.waSent[x.ref] = x.ok ? 'ok' : x.error ?? 'error'
    if (!x.ok && x.error === 'wa_quota') usePos.getState().toast({ title: 'WhatsApp limit reached', body: x.message ?? 'Upgrade your plan to send more messages this month.', tone: 'warn' })
  }
  saveMeta()
  if (sent.size) useOps.setState((s) => ({ messages: s.messages.map((m) => (sent.has(m.id) ? { ...m, status: 'sent' as const } : m)) }))
  useAccount.setState((s) => (s.account ? { account: { ...s.account, wa: { ...s.account.wa, used: r.used, limit: r.limit } } } : {}))
}

// ------------------------------------------------------------------ device setup

/** Real outlet, no sample data: tables from sign-up, settings from the restaurant profile, the owner as the only staff. */
function emptyOutlet(a: Account, oid: string) {
  const outlet = a.outlets.find((o) => o.id === oid)
  // Tables from sign-up belong to the first outlet. Later outlets start empty, or as a copy of another outlet.
  const first = a.outlets[0]?.id === oid
  const n = first ? Math.max(0, Math.min(200, a.setup.tables || 0)) : 0
  const tables: DiningTable[] = Array.from({ length: n }, (_, i) => ({ id: `T${i + 1}`, name: `T${i + 1}`, floor: 'Main hall', seats: 4, status: 'available' }))
  usePos.setState({
    ...posInitial,
    outletId: oid,
    staffId: 'owner',
    locked: true,
    screen: 'dashboard',
    menu: [],
    categories: [],
    // No floor entry yet: the tables' 'Main hall' shows as a floor, and every counter would otherwise
    // create its own copy with a different id.
    floors: [],
    favourites: [],
    tables,
    orders: [],
    kots: [],
    draft: { ...posInitial.draft, id: newId('d'), lines: [], createdAt: Date.now() },
    held: [],
    customers: [],
    requests: [],
    printers: [],
    shifts: [],
    toasts: [],
    nextNo: 1,
    nextKot: 1,
    billSeq: 1,
    audit: []
  })
  const b = a.business
  useOps.setState({
    ...opsInitial,
    rawMaterials: [],
    recipes: {},
    recipeMeta: {},
    preps: {},
    moves: [],
    suppliers: [],
    pos: [],
    attendance: [],
    drawer: [],
    messages: [],
    campaigns: [],
    giftCards: [],
    coupons: [],
    nextPo: 1,
    automations: opsInitial.automations.map((x) => ({ ...x, sent: 0 })),
    outlet: {
      ...opsInitial.outlet,
      name: outlet?.name || a.restaurant.name,
      address: outlet?.address || [first ? a.restaurant.address : outlet?.area, a.restaurant.city, `${a.restaurant.state} ${a.restaurant.pincode}`.trim()].filter(Boolean).join(', '),
      phone: outlet?.phone || `+91 ${a.owner.mobile.slice(0, 5)} ${a.owner.mobile.slice(5)}`,
      gstin: outlet?.gstin || (b.gstRegistered ? b.gstin : ''),
      fssai: b.fssai,
      gstRate: b.gstRegistered && b.gstScheme === 'Regular' ? 5 : 0,
      autoAcceptOnline: a.setup.aggregators.length > 0,
      qrOrdering: a.setup.services.includes('QR ordering') || !!a.plan?.limits.qrOrdering,
      googleReviewUrl: ''
    }
  })
}

async function ownerMember(a: Account, pin?: string): Promise<StaffMember> {
  return { id: 'owner', name: a.owner.name, role: 'Owner', initials: initialsOf(a.owner.name), pinHash: pin ? await hashPin(a.id, 'owner', pin) : '', phone: a.owner.mobile, active: true, createdAt: Date.now() }
}

/**
 * After sign-up or login. A fresh restaurant (or another restaurant's data on this device) is replaced
 * by an empty outlet, then the server copy is pulled down. `ownerPin` comes from the sign-up form.
 */
export async function prepareDevice(a: Account, opts: { ownerPin?: string } = {}) {
  stopCloud()
  const oid = (a.outlets.find((o) => o.id === usePos.getState().outletId) ?? a.outlets[0])?.id
  if (!oid) return
  const owner = ls.get(OWNER_KEY)
  if (owner !== oid) {
    emptyOutlet(a, oid)
    useDirectory.setState({ staff: [], salt: a.id })
    ls.del(metaKey(oid))
  }
  ls.set(OWNER_KEY, oid)
  token = a.token
  outletId = oid
  loadMeta(oid)
  useDirectory.setState({ salt: a.id })
  try {
    await pull()
  } catch {
    /* offline: keep what is on this device */
  }
  const dir = useDirectory.getState()
  if (opts.ownerPin) dir.upsert(await ownerMember(a, opts.ownerPin))
  else if (!dir.staff.some((m) => m.role === 'Owner' && m.active)) dir.upsert(await ownerMember(a))
  // The owner is picked on the PIN screen.
  const ownerId = useDirectory.getState().staff.find((m) => m.role === 'Owner' && m.active)?.id ?? 'owner'
  usePos.setState({ locked: true, staffId: ownerId, outletId: oid })
  startCloud()
}

export function startCloud() {
  const a = useAccount.getState().account
  if (!a || timer) return
  token = a.token
  outletId = usePos.getState().outletId
  if (!a.outlets.some((o) => o.id === outletId)) outletId = a.outlets[0]?.id ?? ''
  if (!outletId) return
  if (metaOutlet !== outletId) loadMeta(outletId)
  applyAccount(a)
  setCloudStatusHook(pushQrStatus)
  unsubs = SPECS.map((sp) => sp.store.subscribe(() => schedulePush()))
  const onOnline = () => void cycle()
  window.addEventListener('online', onOnline)
  document.addEventListener('visibilitychange', onOnline)
  unsubs.push(() => (window.removeEventListener('online', onOnline), document.removeEventListener('visibilitychange', onOnline)))
  timer = setInterval(() => document.visibilityState === 'visible' && void cycle(), 5000)
  meTimer = setInterval(() => void useAccount.getState().refresh(), 120_000)
  void cycle()
  void useAccount.getState().refresh()
  void useGateways.getState().load(true)
}

export const switchingOutlet = { busy: false }

/**
 * One-click outlet change for the owner. This outlet's last changes go up first (nothing is lost),
 * then the other outlet's data comes down. The owner stays signed in when they exist in both outlets.
 */
export async function changeOutlet(next: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const a = useAccount.getState().account
  const pos = usePos.getState()
  if (next === pos.outletId) return { ok: true }
  if (!a) {
    usePos.setState({ outletId: next })
    return { ok: true }
  }
  if (!a.outlets.some((o) => o.id === next)) return { ok: false, error: 'That outlet is not part of this restaurant.' }
  if (switchingOutlet.busy) return { ok: false, error: 'Already switching. One moment.' }
  if (navigator.onLine === false) return { ok: false, error: 'You are offline. Connect to the internet to switch outlets, so nothing from this outlet is left behind.' }
  switchingOutlet.busy = true
  const me = useDirectory.getState().staff.find((m) => m.id === pos.staffId)
  try {
    try {
      if (token && outletId) await push()
    } catch {
      return { ok: false, error: 'Could not upload this outlet’s latest bills. Check the internet and try again.' }
    }
    stopCloud()
    ls.set(OWNER_KEY, '')
    // While the new outlet's team loads, keep the owner in it so the open screens never lose the signed-in person.
    const keepOwner = me?.role === 'Owner' ? useDirectory.subscribe((d) => { if (!d.staff.some((m) => m.id === me.id)) d.upsert({ ...me, active: true }) }) : () => {}
    usePos.setState({ outletId: next })
    try {
      await prepareDevice(a)
    } finally {
      keepOwner()
    }
    const dir = useDirectory.getState()
    if (me?.role === 'Owner') {
      // The owner belongs to every outlet. A new or copied outlet may not list them yet,
      // or may list them without a PIN: bring the owner and their PIN along.
      const same = dir.staff.find((m) => m.id === me.id && m.role === 'Owner') ?? dir.staff.find((m) => m.role === 'Owner' && m.active && m.name === me.name)
      if (!same) dir.upsert({ ...me, active: true })
      else if (!same.active || (!same.pinHash && me.pinHash)) dir.upsert({ ...same, active: true, pinHash: same.pinHash || me.pinHash })
      usePos.setState({ locked: false, staffId: same?.id ?? me.id, screen: pos.screen })
    } else {
      usePos.setState({ locked: true, staffId: '' })
    }
    return { ok: true }
  } finally {
    switchingOutlet.busy = false
  }
}

export function stopCloud() {
  clearInterval(timer)
  clearInterval(meTimer)
  clearTimeout(pushTimer)
  timer = undefined
  meTimer = undefined
  unsubs.forEach((u) => u())
  unsubs = []
  setCloudStatusHook(null)
}

/** Sign-out: nothing of this restaurant stays on the device. */
export async function wipeDevice() {
  try {
    await push()
  } catch {
    /* best effort */
  }
  const oid = ls.get(OWNER_KEY)
  if (oid) ls.del(metaKey(oid))
  ls.del(OWNER_KEY)
  token = ''
  outletId = ''
  loadDemo()
}

/** The live demo: the sample restaurant from data/seed. */
export function loadDemo() {
  if (useAccount.getState().account) return
  usePos.setState({ ...posInitial, locked: true })
  useOps.setState({ ...opsInitial })
  useDirectory.setState({ staff: [], salt: '' })
}
