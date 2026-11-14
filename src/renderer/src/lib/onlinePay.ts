import { create } from 'zustand'
import { api } from './api'
import { useAccount } from '@/store/account'
import { usePos, totals, type Order } from '@/store/pos'
import { cloudOutletId, deviceId } from './cloud'

// Online bill payments through the restaurant's own Cashfree or Razorpay account.
// The counter (POS, tables, orders) and the guest's phone (QR page) both use runCheckout.

export { providerName, runCheckout, payFromQr, fetchQrBill, type Provider, type GatewayRow, type Checkout, type PayResult, type QrBill } from './gatewayCheckout'
import { runCheckout, type GatewayRow, type Checkout, type PayResult } from './gatewayCheckout'

// ---------------------------------------------------------------- which gateways this restaurant has
type GwState = { list: GatewayRow[] | null; loading: boolean; load: (force?: boolean) => Promise<void> }
let lastLoad = 0
export const useGateways = create<GwState>()((set, get) => ({
  list: null,
  loading: false,
  load: async (force) => {
    const a = useAccount.getState().account
    if (!a) return set({ list: [] })
    if (!force && (get().loading || Date.now() - lastLoad < 30_000)) return
    lastLoad = Date.now()
    set({ loading: true })
    try {
      const r = await api<{ gateways: GatewayRow[] }>('GET', '/api/pay/gateways', { token: a.token })
      set({ list: r.gateways })
    } catch {
      /* keep what we had; offline counters simply do not offer online payment */
    } finally {
      set({ loading: false })
    }
  }
}))

/** The gateway the counter will use, or null when none is connected (or we are offline/demo). */
export function useOnlineGateway(): GatewayRow | null {
  const list = useGateways((s) => s.list)
  const active = (list ?? []).filter((g) => g.active)
  return active.find((g) => g.isDefault) ?? active[0] ?? null
}

/**
 * Counter side: collect an open order online on this screen, and settle it when the money is confirmed.
 * Used by the POS pay screen, the table settle sheet and the orders board.
 */
export async function payOrderOnline(order: Order): Promise<PayResult> {
  const token = useAccount.getState().account?.token
  const outletId = cloudOutletId()
  if (!token || !outletId) throw new Error('Online payment needs this counter to be signed in and connected to the internet.')
  const amount = totals(order.lines, order.discountPct).total
  const customer = usePos.getState().customers.find((c) => c.name === order.customer)
  const r = await runCheckout(
    () => api<Checkout>('POST', '/api/pay/order', { token, body: { outletId, orderRef: order.id, amount, table: order.tableId, label: order.tableId ? `Table ${order.tableId} · #${order.no}` : `Order #${order.no}`, phone: customer?.phone, deviceId: deviceId() } }),
    (c, extra) => api('POST', '/api/pay/verify', { token, body: { payId: c.payId, ...extra } })
  )
  if (r.status === 'paid') {
    const now = usePos.getState().orders.find((o) => o.id === order.id)
    if (now?.status === 'open') usePos.getState().settleOrder(order.id, 'Online')
  }
  return r
}

