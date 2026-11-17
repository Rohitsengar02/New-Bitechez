import type { ScreenId } from '@/store/pos'
import type { Staff } from '@/data/seed'

export type Role = Staff['role']

export type Perm =
  | 'bill' // add items, send KOT
  | 'pay' // settle bills
  | 'discount.small' // up to 10%
  | 'discount.large' // above 10%
  | 'void' // remove items already sent to the kitchen
  | 'cancel' // cancel a whole order
  | 'reprint'
  | 'menu.edit'
  | 'tables.edit' // add, change or delete floors and tables
  | 'staff.manage' // add team members, set PINs and permissions
  | 'shift.close'
  | 'cash.move'
  | 'settings'

const all: Perm[] = ['bill', 'pay', 'discount.small', 'discount.large', 'void', 'cancel', 'reprint', 'menu.edit', 'tables.edit', 'staff.manage', 'shift.close', 'cash.move', 'settings']

export const rolePerms: Record<Role, Perm[]> = {
  Owner: all,
  Manager: all.filter((p) => p !== 'settings'),
  Cashier: ['bill', 'pay', 'discount.small', 'reprint', 'cash.move'],
  Captain: ['bill'],
  Chef: []
}

export const roleScreens: Record<Role, ScreenId[] | 'all'> = {
  Owner: 'all',
  Manager: 'all',
  Cashier: ['dashboard', 'pos', 'tables', 'kitchen', 'orders', 'requests', 'customers', 'printers', 'shifts', 'tools', 'attendance', 'drawer'],
  Captain: ['pos', 'tables', 'kitchen', 'orders', 'requests', 'customers'],
  Chef: ['kitchen', 'menu', 'inventory', 'attendance']
}

export const permLabel: Record<Perm, string> = {
  bill: 'Take orders & send KOT',
  pay: 'Settle bills',
  'discount.small': 'Discount up to 10%',
  'discount.large': 'Discount above 10%',
  void: 'Void items sent to kitchen',
  cancel: 'Cancel orders',
  reprint: 'Reprint bills',
  'menu.edit': 'Edit menu & prices',
  'tables.edit': 'Edit floors & tables',
  'staff.manage': 'Manage team & PINs',
  'shift.close': 'Close shift / day close',
  'cash.move': 'Cash in / out',
  settings: 'Outlet settings'
}

/** A role, or a person whose own permissions (set in Staff & roles) override the role's defaults. */
export type Who = Role | Pick<Staff, 'role' | 'perms' | 'screens'>

export const allPerms = all
// `who` can briefly be missing (staff reloading after an outlet switch): that person can do nothing.
export const permsOf = (who: Who | undefined): Perm[] => (!who ? [] : typeof who === 'string' ? (rolePerms[who] ?? []) : ((who.perms as Perm[] | undefined) ?? rolePerms[who.role] ?? []))
export const screensOf = (who: Who | undefined): ScreenId[] | 'all' => (!who ? [] : typeof who === 'string' ? (roleScreens[who] ?? []) : ((who.screens as ScreenId[] | 'all' | undefined) ?? roleScreens[who.role] ?? []))

export const can = (who: Who | undefined, p: Perm) => (!!who && typeof who !== 'string' && who.role === 'Owner') || permsOf(who).includes(p)
export const canSee = (who: Who | undefined, s: ScreenId) => {
  if (who && typeof who !== 'string' && who.role === 'Owner') return true
  if (who && (s === 'keyboard' || s === 'contact')) return true // per-device setting, open to everyone signed in
  const r = screensOf(who)
  return r === 'all' || r.includes(s)
}
