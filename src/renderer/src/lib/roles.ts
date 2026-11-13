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
  | 'shift.close'
  | 'cash.move'
  | 'settings'

const all: Perm[] = ['bill', 'pay', 'discount.small', 'discount.large', 'void', 'cancel', 'reprint', 'menu.edit', 'shift.close', 'cash.move', 'settings']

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
  'shift.close': 'Close shift / day close',
  'cash.move': 'Cash in / out',
  settings: 'Outlet settings'
}

export const can = (role: Role, p: Perm) => rolePerms[role].includes(p)
export const canSee = (role: Role, s: ScreenId) => {
  const r = roleScreens[role]
  return r === 'all' || r.includes(s)
}
