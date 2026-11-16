import { create } from 'zustand'
import { api } from './api'
import { useAccount, fromBootstrap, applyAccount, type Bootstrap, type CloudOutlet } from '@/store/account'

// The owner's outlets: add, edit, and how each one is doing today.

export type OutletStat = { id: string; sales: number; bills: number; openOrders: number; openValue: number; menuItems: number; tables: number; staff: number; lastSync: number | null; counters: number }
export type CopyPart = 'menu' | 'tables' | 'team' | 'printers' | 'settings'
export type OutletForm = { name: string; area: string; address: string; phone: string; gstin: string }

type State = { stats: Record<string, OutletStat> | null; loadedAt: number; load: (force?: boolean) => Promise<void> }

export const useOutletStats = create<State>()((set, get) => ({
  stats: null,
  loadedAt: 0,
  load: async (force) => {
    const a = useAccount.getState().account
    if (!a) return
    if (!force && Date.now() - get().loadedAt < 20_000) return
    set({ loadedAt: Date.now() })
    try {
      const r = await api<{ outlets: OutletStat[] }>('GET', '/api/me/outlets/stats', { token: a.token })
      set({ stats: Object.fromEntries(r.outlets.map((o) => [o.id, o])) })
    } catch {
      /* offline: keep the last numbers */
    }
  }
}))

function take(b: Bootstrap) {
  const a = useAccount.getState().account
  if (!a) return
  const next = fromBootstrap(b, a.token)
  useAccount.setState({ account: next })
  applyAccount(next)
}

export async function addOutlet(f: OutletForm & { copyFrom?: string; copy: CopyPart[] }): Promise<CloudOutlet | undefined> {
  const a = useAccount.getState().account
  const r = await api<Bootstrap & { created: string }>('POST', '/api/me/outlets', { token: a?.token, body: f })
  take(r)
  void useOutletStats.getState().load(true)
  return r.outlets.find((o) => o.id === r.created)
}

export async function updateOutlet(id: string, f: Partial<OutletForm>) {
  const a = useAccount.getState().account
  take(await api<Bootstrap>('PATCH', `/api/me/outlets/${id}`, { token: a?.token, body: f }))
}

/** The navbar's "Add outlet" opens the add form on the Outlets page. */
let addPending = false
export const requestAddOutlet = () => void (addPending = true)
export const takeAddRequest = () => (addPending ? ((addPending = false), true) : false)
