import { usePos, type PosState } from '@/store/pos'
import { useAccount } from '@/store/account'
import { api } from './api'

// Tells the BiteChez server how far each online order has got, so the restaurant's website shows the guest
// every step live (and UrbanPiper hears about Swiggy and Zomato orders): accepted when it goes to the kitchen,
// preparing when the kitchen starts it, ready when every KOT is ready, rejected when the team turns it down.
// "Out for delivery" and "Delivered" are set by hand on the Online orders screen.
// Every counter may report; the server only ever moves an order forward, so repeats are harmless.

const KEY = 'bitechez-online-pushed'
const RANK: Record<string, number> = { new: 0, accepted: 1, preparing: 2, ready: 3, rejected: 9 }
type Pushed = Record<string, { st: string; at: number }>

function load(): Pushed {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Pushed
  } catch {
    return {}
  }
}
function save(p: Pushed) {
  try {
    const now = Date.now()
    for (const [k, v] of Object.entries(p)) if (now - v.at > 3 * 86_400_000) delete p[k]
    localStorage.setItem(KEY, JSON.stringify(p))
  } catch {
    /* ignore */
  }
}

/** Where each recent online order is right now, by channel order id. */
export function onlineStages(s: Pick<PosState, 'orders' | 'kots' | 'incoming'>) {
  const out = new Map<string, string>()
  const since = Date.now() - 86_400_000
  for (const x of s.incoming) if (x.e.type === 'online' && x.status === 'rejected') out.set(x.e.channelOrderId, 'rejected')
  for (const o of s.orders) {
    const id = o.online?.channelOrderId
    if (!id || o.createdAt < since || o.status === 'cancelled') continue
    const ks = s.kots.filter((k) => k.orderId === o.id)
    out.set(id, ks.length && ks.every((k) => k.status === 'ready' || k.status === 'served') ? 'ready' : ks.some((k) => k.status !== 'new') ? 'preparing' : 'accepted')
  }
  return out
}

export function startOnlineStatusSync() {
  const pushed = load()
  const inFlight = new Set<string>()
  let timer: ReturnType<typeof setTimeout> | null = null
  const run = () => {
    timer = null
    const token = useAccount.getState().account?.token
    if (!token) return
    for (const [id, st] of onlineStages(usePos.getState())) {
      if ((RANK[st] ?? 0) <= (RANK[pushed[id]?.st ?? 'new'] ?? 0) || inFlight.has(id)) continue
      inFlight.add(id)
      api('POST', `/api/me/channels/orders/${id}/status`, { token, body: { status: st, auto: true } })
        .then(() => {
          pushed[id] = { st, at: Date.now() }
          save(pushed)
        })
        .catch((e: { status?: number }) => {
          // An order this account cannot see (deleted or another outlet's test): stop trying.
          if (e?.status === 404) {
            pushed[id] = { st: 'rejected', at: Date.now() }
            save(pushed)
          }
        })
        .finally(() => inFlight.delete(id))
    }
  }
  const schedule = () => {
    if (!timer) timer = setTimeout(run, 400)
  }
  schedule()
  const unsub = usePos.subscribe((s, prev) => {
    if (s.orders !== prev.orders || s.kots !== prev.kots || s.incoming !== prev.incoming) schedule()
  })
  // Retries anything that failed while offline.
  const every = setInterval(schedule, 30_000)
  return () => {
    unsub()
    clearInterval(every)
    if (timer) clearTimeout(timer)
  }
}
