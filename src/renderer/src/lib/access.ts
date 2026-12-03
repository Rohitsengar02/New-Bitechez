import type { ReactNode } from 'react'
import { usePos, type ScreenId } from '@/store/pos'
import { staff } from '@/data/seed'
import { useDirectory } from '@/store/directory'
import type { Perm } from './roles'
import { buttonAllowed, useModulesVersion } from './modules'

// Buttons the owner can hide for each team member (Staff › Access). A hidden button is not shown
// at all on that person's screens. Buttons that are shown still follow the permissions: anything
// above the person's permissions asks for a manager's PIN.

export interface BtnDef { id: string; label: string; perm?: Perm }
export interface BtnGroup { screen: ScreenId; label: string; buttons: BtnDef[] }

export const buttonGroups: BtnGroup[] = [
  {
    screen: 'pos',
    label: 'POS billing',
    buttons: [
      { id: 'pos.kot', label: 'KOT (send to kitchen)', perm: 'bill' },
      { id: 'pos.pay', label: 'Pay / settle bill', perm: 'pay' },
      { id: 'pos.offer', label: 'Offer / discount', perm: 'discount.small' },
      { id: 'pos.split', label: 'Split bill' },
      { id: 'pos.hold', label: 'Hold order' },
      { id: 'pos.prebill', label: 'Pre-bill print' },
      { id: 'pos.customer', label: 'Customer details' },
      { id: 'pos.note', label: 'Kitchen note' },
      { id: 'pos.clear', label: 'Clear cart' },
      { id: 'pos.held', label: 'Held orders list' },
      { id: 'pos.lastbill', label: 'Re-order last bill' },
      { id: 'pos.cash', label: 'Cash payment' },
      { id: 'pos.upi', label: 'UPI payment' },
      { id: 'pos.card', label: 'Card payment' },
      { id: 'pos.online', label: 'Online payment link' }
    ]
  },
  {
    screen: 'tables',
    label: 'Tables',
    buttons: [
      { id: 'tables.settle', label: 'Settle bill', perm: 'pay' },
      { id: 'tables.move', label: 'Move table' },
      { id: 'tables.merge', label: 'Merge tables' },
      { id: 'tables.prebill', label: 'Pre-bill print' },
      { id: 'tables.cancel', label: 'Cancel order', perm: 'cancel' },
      { id: 'tables.reserve', label: 'Reserve table' },
      { id: 'tables.qr', label: 'Table QR codes' },
      { id: 'tables.layout', label: 'Edit layout', perm: 'tables.edit' }
    ]
  },
  {
    screen: 'orders',
    label: 'Orders',
    buttons: [
      { id: 'orders.pay', label: 'Settle & pay', perm: 'pay' },
      { id: 'orders.addItems', label: 'Add items to takeaway / delivery' },
      { id: 'orders.reprint', label: 'Reprint bill', perm: 'reprint' },
      { id: 'orders.reprintKot', label: 'Reprint KOT', perm: 'reprint' },
      { id: 'orders.share', label: 'WhatsApp / copy bill' },
      { id: 'orders.refund', label: 'Refund', perm: 'refund' },
      { id: 'orders.cancel', label: 'Cancel order', perm: 'cancel' }
    ]
  },
  {
    screen: 'kitchen',
    label: 'Kitchen',
    buttons: [
      { id: 'kitchen.advance', label: 'Start / ready / served' },
      { id: 'kitchen.print', label: 'Print KOT' }
    ]
  },
  {
    screen: 'menu',
    label: 'Item menu',
    buttons: [
      { id: 'menu.add', label: 'Add item & category', perm: 'menu.edit' },
      { id: 'menu.import', label: 'Import menu', perm: 'menu.edit' }
    ]
  },
  {
    screen: 'dashboard',
    label: 'Dashboard',
    buttons: [{ id: 'dash.sales', label: 'Sales figures (₹)' }]
  },
  {
    screen: 'customers',
    label: 'Customers',
    buttons: [
      { id: 'customers.add', label: 'Add customer' },
      { id: 'customers.rules', label: 'Loyalty rules' }
    ]
  },
  {
    screen: 'shifts',
    label: 'Shifts',
    buttons: [
      { id: 'shifts.open', label: 'Open shift' },
      { id: 'shifts.dayclose', label: 'Day close', perm: 'shift.close' },
      { id: 'shifts.cash', label: 'Cash in / out', perm: 'cash.move' }
    ]
  },
  {
    screen: 'reports',
    label: 'Reports',
    buttons: [
      { id: 'reports.gst', label: 'GST tab' },
      { id: 'reports.export', label: 'Download (CSV / Excel / PDF)', perm: 'reports.export' }
    ]
  },
  {
    screen: 'staff',
    label: 'Staff',
    buttons: [
      { id: 'staff.salary', label: 'Salary tab', perm: 'staff.salary' },
      { id: 'staff.attendance', label: 'Attendance of others', perm: 'attendance.edit' }
    ]
  }
]

export const allButtons = buttonGroups.flatMap((g) => g.buttons.map((b) => ({ ...b, screen: g.screen, group: g.label })))

/** Suggested hidden buttons per role, used as a starting point when a role is picked. */
export const roleHidden: Record<string, string[]> = {
  Owner: [],
  Manager: [],
  Cashier: ['tables.layout', 'menu.add', 'menu.import', 'customers.rules', 'staff.salary', 'orders.refund'],
  Captain: ['pos.pay', 'pos.offer', 'pos.split', 'tables.settle', 'tables.cancel', 'tables.layout', 'orders.pay', 'orders.refund', 'orders.cancel', 'dash.sales', 'pos.cash', 'pos.upi', 'pos.card', 'pos.online'],
  Chef: ['dash.sales', 'menu.add', 'menu.import']
}

type HideWho = { role: string; hide?: string[] } | undefined

export const shows = (who: HideWho, id: string) => buttonAllowed(id) && (!who || who.role === 'Owner' || !(who.hide ?? []).includes(id))

/** True when the signed-in person should see this button. */
export function useShow(id: string) {
  useDirectory((d) => d.staff) // re-render when someone's access changes
  useModulesVersion() // and when the plan's features change
  const staffId = usePos((s) => s.staffId)
  return shows(staff.find((x) => x.id === staffId), id)
}

/** Same check outside React (event handlers, lists). */
export const showNow = (id: string) => shows(staff.find((x) => x.id === usePos.getState().staffId), id)

export function Show({ id, children }: { id: string; children: ReactNode }) {
  return useShow(id) ? children : null
}
