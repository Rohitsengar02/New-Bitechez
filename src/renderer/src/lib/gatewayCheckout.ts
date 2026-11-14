import { api, apiBase, ApiError } from './api'

// Opens the restaurant's own Cashfree or Razorpay checkout and confirms the payment with our server.
// Kept free of POS stores so the guest QR page can use it on its own.

export type Provider = 'cashfree' | 'razorpay'
export type GatewayRow = { provider: Provider; keyId: string; env: 'production' | 'sandbox'; active: boolean; isDefault: boolean; updatedAt: string }

export type Checkout =
  | { provider: 'cashfree'; payId: string; mode: 'production' | 'sandbox'; paymentSessionId: string; orderId: string }
  | { provider: 'razorpay'; payId: string; keyId: string; orderId: string; amount: number; currency: string; name: string; label?: string; contact?: string }

export const providerName = (p: Provider) => (p === 'cashfree' ? 'Cashfree' : 'Razorpay')

// ---------------------------------------------------------------- loading the checkout scripts
const scripts = new Map<string, Promise<void>>()
function loadScript(src: string, name: string) {
  let p = scripts.get(src)
  if (!p) {
    p = new Promise<void>((res, rej) => {
      const s = document.createElement('script')
      s.src = src
      s.onload = () => res()
      s.onerror = () => (scripts.delete(src), s.remove(), rej(new Error(`Could not load ${name}. Check the internet connection.`)))
      document.head.appendChild(s)
    })
    scripts.set(src, p)
  }
  return p
}

type CashfreeSdk = { checkout(o: { paymentSessionId: string; redirectTarget: '_modal' }): Promise<{ error?: { message?: string }; paymentDetails?: unknown }> }
type RazorpayResp = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }
type RazorpayCtor = new (o: Record<string, unknown>) => { open(): void; on(ev: string, cb: (r: { error?: { description?: string } }) => void): void }

/** Opens the gateway's own checkout. Resolves with what the gateway handed back, or null if the payer closed it. */
async function openGateway(c: Checkout): Promise<Partial<RazorpayResp> | null> {
  if (c.provider === 'cashfree') {
    await loadScript('https://sdk.cashfree.com/js/v3/cashfree.js', 'Cashfree')
    const make = (window as unknown as { Cashfree: (o: { mode: 'sandbox' | 'production' }) => CashfreeSdk }).Cashfree
    const r = await make({ mode: c.mode === 'sandbox' ? 'sandbox' : 'production' }).checkout({ paymentSessionId: c.paymentSessionId, redirectTarget: '_modal' })
    return r.error && !r.paymentDetails ? null : {}
  }
  await loadScript('https://checkout.razorpay.com/v1/checkout.js', 'Razorpay')
  const Rzp = (window as unknown as { Razorpay: RazorpayCtor }).Razorpay
  return new Promise((resolve) => {
    let settled = false
    const done = (v: Partial<RazorpayResp> | null) => (settled ? undefined : ((settled = true), resolve(v)))
    const rzp = new Rzp({
      key: c.keyId,
      order_id: c.orderId,
      amount: c.amount,
      currency: c.currency,
      name: c.name,
      description: c.label ?? 'Bill',
      prefill: c.contact ? { contact: c.contact } : undefined,
      theme: { color: '#16a34a' },
      handler: (r: RazorpayResp) => done(r),
      modal: { ondismiss: () => done(null), confirm_close: true }
    })
    rzp.open()
  })
}

export type PayResult = { status: 'paid'; amount: number } | { status: 'cancelled' } | { status: 'pending'; message: string }

/**
 * Runs one online payment: create the order on our server, open the gateway, then ask our server
 * (which asks the gateway) whether the money arrived. Never trusts the browser alone.
 */
export async function runCheckout(start: () => Promise<Checkout>, verify: (c: Checkout, extra: Partial<RazorpayResp>) => Promise<{ status: string; amount: number }>): Promise<PayResult> {
  const c = await start()
  const back = await openGateway(c)
  // Closed without paying: still ask once, in case the money went through just before closing.
  const tries = back ? 6 : 1
  for (let i = 0; i < tries; i++) {
    const v = await verify(c, back ?? {}).catch((e) => {
      if (e instanceof ApiError && e.code === 'amount_mismatch') throw e
      return { status: 'pending', amount: 0 }
    })
    if (v.status === 'paid') return { status: 'paid', amount: v.amount }
    if (v.status === 'failed') return { status: 'cancelled' }
    if (i < tries - 1) await new Promise((r) => setTimeout(r, 2500))
  }
  return back ? { status: 'pending', message: 'The bank is still confirming this payment. The bill will mark itself paid as soon as it does.' } : { status: 'cancelled' }
}

/** Guest side: pay the table's bill from the QR page. The server works out the amount. */
export function payFromQr(outletId: string, table: string, guest: { phone?: string; name?: string }) {
  const post = <T>(path: string, body: unknown) => api<T>('POST', path, { body })
  return runCheckout(
    () => post<Checkout>(`/api/qr/${outletId}/pay`, { table, phone: guest.phone, name: guest.name }),
    (c, extra) => post(`/api/qr/${outletId}/pay/verify`, { payId: c.payId, ...extra })
  )
}

export type QrBill = {
  online: boolean
  provider?: Provider | null
  bill: { orderId: string; subtotal: number; discount: number; gst: number; total: number; items: { name: string; qty: number; amount: number }[] } | null
  paid: { amount: number; at: string } | null
}
export const fetchQrBill = (outletId: string, table: string) => fetch(`${apiBase()}/api/qr/${outletId}/bill?table=${encodeURIComponent(table)}`).then((r) => (r.ok ? (r.json() as Promise<QrBill>) : null)).catch(() => null)
