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
  Boxes,
  BarChart3,
  Megaphone,
  CalendarCheck,
  Wallet,
  Settings,
  Sparkles,
  Crown,
  Globe,
  Building2,
  Gamepad2,
  PackageOpen,
  Bike,
  Images,
  Keyboard,
  Headset,
  FolderDown,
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
  { id: 'audit', label: 'Audit Log', short: 'Audit', icon: ShieldCheck, desc: 'Who changed what, hash-chained', hidden: true },
  { id: 'inventory', label: 'Inventory', short: 'Stock', icon: Boxes, desc: 'Raw materials, purchases, suppliers, recipes', hidden: true },
  { id: 'reports', label: 'Reports', short: 'Reports', icon: BarChart3, desc: 'Sales, items, GST, voids, staff, outlets', hidden: true },
  { id: 'marketing', label: 'Marketing', short: 'Marketing', icon: Megaphone, desc: 'WhatsApp automations, campaigns, gift cards, coupons', hidden: true },
  { id: 'attendance', label: 'Attendance', short: 'Attendance', icon: CalendarCheck, desc: 'Clock-in and hours', hidden: true },
  { id: 'drawer', label: 'Cash Drawer', short: 'Drawer', icon: Wallet, desc: 'Drawer opens, payouts and float', hidden: true },
  { id: 'settings', label: 'Settings', short: 'Settings', icon: Settings, desc: 'Outlet, bill format, preferences, integrations', hidden: true },
  { id: 'subscription', label: 'Subscription', short: 'Plan', icon: Crown, desc: 'Your plan, upgrade, renew and payments', hidden: true },
  { id: 'games', label: 'Game Zone', short: 'Games', icon: Gamepad2, desc: 'Games for guests on the QR page, points and discounts', hidden: true },
  { id: 'supplies', label: 'Order supplies', short: 'Supplies', icon: PackageOpen, desc: 'Buy packaging, paper rolls and kitchen supplies from BiteChez', hidden: true },
  { id: 'media', label: 'Media library', short: 'Media', icon: Images, desc: 'Photos, videos, PDFs and files for your menu and offers', hidden: true },
  { id: 'channels', label: 'Online orders', short: 'Online', icon: Bike, desc: 'Swiggy, Zomato and other apps: setup and live orders', hidden: true },
  { id: 'outlets', label: 'Outlets', short: 'Outlets', icon: Building2, desc: 'Add outlets, see each one today, switch in one click', hidden: true },
  { id: 'payments', label: 'Online payments', short: 'Payments', icon: Globe, desc: 'Connect Cashfree or Razorpay to take bills online', hidden: true },
  { id: 'contact', label: 'Contact & help', short: 'Help', icon: Headset, desc: 'Help chat, your queries, BiteChez contact and app downloads', hidden: true },
  { id: 'downloads', label: 'Download resources', short: 'Downloads', icon: FolderDown, desc: 'Desktop app, Android app, user guide and other files from BiteChez', hidden: true },
  { id: 'keyboard', label: 'Keyboard', short: 'Keyboard', icon: Keyboard, desc: 'On-screen keyboard: on or off, layout, theme, shortcuts', hidden: true },
  { id: 'ai', label: 'AI Insights', short: 'AI', icon: Sparkles, desc: 'Menu engineering, forecasts, anomalies', hidden: true }
]

// Phone bottom bar: four most-used screens plus "More".
export const bottomBar: ScreenId[] = ['dashboard', 'pos', 'tables', 'kitchen']
