import { useSyncExternalStore } from 'react'
import type { ScreenId } from '@/store/pos'

// POS features a plan can include. The BiteChez admin ticks them per plan (Admin › Plans); a restaurant
// sees only the screens and buttons of the features its plan has. The ids must match
// server/src/lib/modules.ts, where the cloud side of the same features is refused for other plans.
// No store imports here (account.ts sets the list), so roles.ts and access.ts can use it without cycles.

export const MODULES = [
  'tables', 'qr', 'online', 'inventory', 'crm', 'marketing', 'reports', 'gst', 'access', 'attendance', 'payroll',
  'shifts', 'website', 'games', 'payments', 'ai', 'outlets', 'audit', 'media', 'supplies', 'whatsapp'
] as const
export type Module = (typeof MODULES)[number]

export const moduleInfo: Record<Module, { label: string; desc: string }> = {
  tables: { label: 'Tables & floor plan', desc: 'Dine-in tables, move, merge and reserve' },
  qr: { label: 'QR table ordering', desc: 'Guests order and call the waiter from a table QR' },
  online: { label: 'Swiggy & Zomato orders', desc: 'Aggregator orders straight into the POS' },
  inventory: { label: 'Inventory & recipes', desc: 'Stock, recipes, food cost and low-stock alerts' },
  crm: { label: 'Customers & loyalty', desc: 'Customer list, points, stamps and rewards' },
  marketing: { label: 'Marketing & campaigns', desc: 'Offers, WhatsApp campaigns and automations' },
  reports: { label: 'Sales reports', desc: 'Item, category, staff and day-wise reports' },
  gst: { label: 'GST reports & returns', desc: 'GSTR-1, GSTR-3B, HSN and B2B with PDF and Excel' },
  access: { label: 'Advanced team access', desc: 'Per-person permissions, screens and hidden buttons' },
  attendance: { label: 'Staff attendance', desc: 'Clock in/out, monthly register and holidays' },
  payroll: { label: 'Salary & payslips', desc: 'Salaries, advances, bonuses and payslip PDFs' },
  shifts: { label: 'Shifts & cash drawer', desc: 'Open and close shifts, cash in and out, Z-report' },
  website: { label: 'Restaurant website', desc: 'Own website with online orders and custom domain' },
  games: { label: 'Game zone', desc: 'Games for guests on the QR page that win rewards' },
  payments: { label: 'Online payments', desc: 'Payment links and the restaurant’s own gateway' },
  ai: { label: 'AI insights', desc: 'AI menu, sales and stock insights' },
  outlets: { label: 'Multiple outlets', desc: 'Run more than one outlet from one account' },
  audit: { label: 'Audit log', desc: 'Every change, void and approval on record' },
  media: { label: 'Media library', desc: 'Photos for menu, website and campaigns' },
  supplies: { label: 'Supplies store', desc: 'Buy rolls, printers and packaging in the app' },
  whatsapp: { label: 'WhatsApp bills & messages', desc: 'Bills, KOT updates and messages on WhatsApp' }
}

/** Screens that belong to one feature. Screens not listed (POS, menu, settings, subscription…) are always there. */
export const screenModule: Partial<Record<ScreenId, Module>> = {
  tables: 'tables', inventory: 'inventory', supplies: 'supplies', marketing: 'marketing', customers: 'crm', reports: 'reports',
  attendance: 'attendance', shifts: 'shifts', drawer: 'shifts', audit: 'audit', ai: 'ai', payments: 'payments', outlets: 'outlets',
  games: 'games', channels: 'online', media: 'media', website: 'website', requests: 'qr'
}

/** Buttons that belong to one feature (ids from lib/access.ts). */
export const buttonModule: Record<string, Module> = {
  'tables.qr': 'qr', 'pos.online': 'payments', 'reports.gst': 'gst',
  'shifts.open': 'shifts', 'staff.salary': 'payroll', 'staff.attendance': 'attendance'
}

// null = every feature (the live demo, or an account saved before plans had features).
let enabled: Set<Module> | null = null
let version = 0
const subs = new Set<() => void>()

export function setPlanModules(list: readonly string[] | null | undefined) {
  const next = Array.isArray(list) ? new Set(MODULES.filter((m) => list.includes(m))) : null
  const same = next === enabled || (!!next && !!enabled && next.size === enabled.size && [...next].every((m) => enabled!.has(m)))
  if (same) return
  enabled = next
  version++
  subs.forEach((f) => f())
}

export const hasModule = (m: Module) => !enabled || enabled.has(m)
export const screenAllowed = (s: ScreenId) => {
  const m = screenModule[s]
  return !m || hasModule(m)
}
export const buttonAllowed = (id: string) => {
  const m = buttonModule[id]
  return !m || hasModule(m)
}

const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f))
/** Re-renders when the plan's features change; returns a counter that changes with them. */
export const useModulesVersion = () => useSyncExternalStore(subscribe, () => version, () => version)
export function useModule(m: Module) {
  useModulesVersion()
  return hasModule(m)
}
