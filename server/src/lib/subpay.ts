import { config } from '../config.js'
import { settings } from './platform.js'
import { decrypt } from './gateways.js'

// BiteChez's own Cashfree account, which collects plan subscriptions from restaurants.
// The super admin can save it in Admin › Payments (secret stored encrypted); otherwise the server env is used.

export type CfAccount = { appId: string; secretKey: string; env: 'production' | 'sandbox'; apiUrl: string; source: 'admin' | 'env' | 'none' }
export type SavedCf = { appId: string; secretEnc: string; env: 'production' | 'sandbox'; savedAt?: string; savedBy?: string }

export async function cashfreeAccount(): Promise<CfAccount> {
  const saved = (await settings()).subscriptionCashfree as SavedCf | undefined
  if (saved?.appId && saved.secretEnc) {
    try {
      return { appId: saved.appId, secretKey: decrypt(saved.secretEnc), env: saved.env, apiUrl: config.cashfree.apiUrl, source: 'admin' }
    } catch {
      /* fall back to env if the app secret changed */
    }
  }
  const c = config.cashfree
  return { appId: c.appId, secretKey: c.secretKey, env: c.env, apiUrl: c.apiUrl, source: c.appId && c.secretKey ? 'env' : 'none' }
}

export const cfBaseFor = (a: Pick<CfAccount, 'env' | 'apiUrl'>) => a.apiUrl || (a.env === 'sandbox' ? 'https://sandbox.cashfree.com/pg' : 'https://api.cashfree.com/pg')
