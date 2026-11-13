import {
  LayoutDashboard,
  MonitorSmartphone,
  Armchair,
  ChefHat,
  BellRing,
  Users,
  UtensilsCrossed,
  Printer,
  ShieldCheck,
  UserCog,
  LayoutGrid,
  Clock4,
  ShoppingBag,
  type LucideIcon
} from 'lucide-react'
import type { ScreenId } from '@/store/pos'

export interface NavItem {
  id: ScreenId
  label: string
  short: string
  icon: LucideIcon
  key?: string // keyboard shortcut
  desc: string
  hidden?: boolean // reachable from More / palette, not the top tabs
}

export const nav: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', short: 'Home', icon: LayoutDashboard, key: 'F1', desc: 'Live sales, orders and channels' },
  { id: 'pos', label: 'POS', short: 'POS', icon: MonitorSmartphone, key: 'F2', desc: 'Billing counter' },
  { id: 'tables', label: 'Tables', short: 'Tables', icon: Armchair, key: 'F3', desc: 'Floors, occupancy and settle' },
  { id: 'kitchen', label: 'Kitchen KOT', short: 'Kitchen', icon: ChefHat, key: 'F4', desc: 'Kitchen OS: New, Preparing, Ready' },
  { id: 'orders', label: 'Orders', short: 'Orders', icon: ShoppingBag, key: 'F5', desc: 'Unified queue: dine-in, Swiggy, Zomato, QR' },
  { id: 'requests', label: 'Requests', short: 'Requests', icon: BellRing, key: 'F6', desc: 'Table service requests' },
  { id: 'customers', label: 'Customers', short: 'Guests', icon: Users, key: 'F7', desc: 'Profiles, segments and loyalty' },
  { id: 'menu', label: 'Item Menu', short: 'Menu', icon: UtensilsCrossed, key: 'F8', desc: 'Items, prices, stock and variants' },
  { id: 'printers', label: 'Printers', short: 'Printers', icon: Printer, desc: 'KOT and bill printer routing' },
  { id: 'shifts', label: 'Shifts', short: 'Shifts', icon: Clock4, desc: 'Shift, cash drawer and day close' },
  { id: 'tools', label: 'More Tools', short: 'More', icon: LayoutGrid, desc: 'Operations, inventory, reports, settings' },
  { id: 'staff', label: 'Staff & Roles', short: 'Staff', icon: UserCog, desc: 'PINs, permissions and bill series', hidden: true },
  { id: 'audit', label: 'Audit Log', short: 'Audit', icon: ShieldCheck, desc: 'Who changed what, hash-chained', hidden: true }
]

// Phone bottom bar: four most-used screens plus "More".
export const bottomBar: ScreenId[] = ['dashboard', 'pos', 'tables', 'kitchen']
