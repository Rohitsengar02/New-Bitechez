import { apiBase } from '@/lib/api'
import { cloudOutlet } from '@/lib/qr'

// Talks to the BiteChez server's Game Zone. Without an internet QR (the demo) games run in practice mode.

export type Wallet = { points: number; lifetime: number; best: Record<string, number> }
export type Session = {
  token: string
  wallet: Wallet
  settings: { pointsPerRupee: number; minRedeem: number; maxRedeemPerBill: number; maxEarnPerOrder: number }
  order: { ref: string; stage: string | null; canPlay: boolean; earned: number; redeemed: number }
  games: Record<string, { cap: number }>
}

export class GzError extends Error {
  constructor(message: string, public code = '') {
    super(message)
  }
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  const o = cloudOutlet()
  const r = await fetch(`${apiBase()}/api/qr/${o}/games/${path}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined).catch(() => null)
  if (!r) throw new GzError('No internet. Your game still works, but points need a connection.', 'offline')
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new GzError(j.message ?? 'Something went wrong', j.error)
  return j as T
}

export const live = () => !!cloudOutlet()

export const gz = {
  session: (phone: string, name: string, orderRef: string) => call<Session>('session', { phone, name, orderRef }),
  start: (s: { phone: string; token: string; orderRef: string; game: string }) => call<{ playId: string }>('start', s),
  finish: (s: { phone: string; token: string; playId: string; score: number }) => call<{ points: number; note: string; wallet: Wallet; earned: number }>('finish', s),
  redeem: (s: { phone: string; token: string; orderRef: string; points: number }) => call<{ amount: number; points: number; wallet: number }>('redeem', s),
  board: (game: string) => call<{ name: string; score: number }[]>(`board?game=${encodeURIComponent(game)}`)
}
