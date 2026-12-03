// Demo data for a fresh install. On Day 4 this moves into the local SQLite database
// and is only used to seed an empty outlet.

/** Category ids: the sample menu uses fixed ids, a restaurant's own categories get generated ones. */
export type CategoryId = string

export type Station = 'Tandoor' | 'Main' | 'Bar' | 'Beverage' | 'Dessert'

export interface Category {
  id: CategoryId
  name: string
  emoji: string
  /** Kitchen station its KOTs go to. */
  station?: Station
  sort?: number
}

export interface Variant {
  id: string
  name: string
  price: number
}

export interface AddOn {
  id: string
  name: string
  price: number
}

export interface MenuItem {
  id: string
  code: string // short code for keyboard billing
  name: string
  category: CategoryId
  price: number
  veg: boolean
  emoji: string
  /** Photo of the dish (an uploaded image URL, or a data: URL in the offline demo). Shown instead of the emoji. */
  image?: string
  description?: string
  hue: number // tile background hue
  tag?: 'Bestseller' | 'Popular' | 'New' | 'Chef special'
  variants?: Variant[]
  addOns?: AddOn[]
  stock: number
  available: boolean
  prepMins: number
  /** GST rate in % for this item. Without it the outlet's default rate applies. */
  gstRate?: number
  /** HSN or SAC code for the GST return. Default: 996331 (restaurant service). */
  hsn?: string
  /** Sold by weight: the price is for 1 kg (or 1 L) and the cashier enters grams (or ml) when billing. */
  soldBy?: 'kg' | 'L'
}

export const categories: Category[] = [
  { id: 'starters', name: 'Starters', emoji: '🍢', station: 'Tandoor', sort: 1 },
  { id: 'mains', name: 'Main Course', emoji: '🍛', station: 'Main', sort: 2 },
  { id: 'breads', name: 'Tandoori Breads', emoji: '🫓', station: 'Tandoor', sort: 3 },
  { id: 'rice', name: 'Rice & Biryani', emoji: '🍚', station: 'Main', sort: 4 },
  { id: 'beverages', name: 'Beverages', emoji: '🥤', station: 'Bar', sort: 5 },
  { id: 'desserts', name: 'Desserts', emoji: '🍨', station: 'Dessert', sort: 6 }
]

const half = (full: number): Variant[] => [
  { id: 'half', name: 'Half', price: Math.round(full * 0.6) },
  { id: 'full', name: 'Full', price: full }
]

const curryAddOns: AddOn[] = [
  { id: 'butter', name: 'Extra butter', price: 30 },
  { id: 'cream', name: 'Extra cream', price: 25 },
  { id: 'spicy', name: 'Make it spicy', price: 0 }
]

export const menu: MenuItem[] = [
  { id: 'm1', code: 'PT', name: 'Paneer Tikka', category: 'starters', price: 280, veg: true, emoji: '🍢', hue: 28, tag: 'Bestseller', stock: 40, available: true, prepMins: 12, addOns: [{ id: 'mint', name: 'Extra mint chutney', price: 20 }] },
  { id: 'm2', code: 'CSK', name: 'Chicken Seekh Kebab', category: 'starters', price: 340, veg: false, emoji: '🍖', hue: 14, tag: 'Bestseller', stock: 32, available: true, prepMins: 14 },
  { id: 'm3', code: 'CC', name: 'Crispy Corn', category: 'starters', price: 240, veg: true, emoji: '🌽', hue: 46, tag: 'Popular', stock: 50, available: true, prepMins: 8 },
  { id: 'm4', code: 'HM', name: 'Hara Bhara Kebab', category: 'starters', price: 220, veg: true, emoji: '🥬', hue: 110, stock: 6, available: true, prepMins: 10 },
  { id: 'm5', code: 'AT', name: 'Amritsari Fish Tikka', category: 'starters', price: 420, veg: false, emoji: '🐟', hue: 196, tag: 'Chef special', stock: 18, available: true, prepMins: 15 },

  { id: 'm6', code: 'BC', name: 'Butter Chicken', category: 'mains', price: 390, veg: false, emoji: '🍗', hue: 20, tag: 'Bestseller', stock: 45, available: true, prepMins: 15, variants: half(390), addOns: curryAddOns },
  { id: 'm7', code: 'PBM', name: 'Paneer Butter Masala', category: 'mains', price: 320, veg: true, emoji: '🧈', hue: 36, tag: 'Popular', stock: 38, available: true, prepMins: 12, variants: half(320), addOns: curryAddOns },
  { id: 'm8', code: 'DM', name: 'Dal Makhani', category: 'mains', price: 290, veg: true, emoji: '🫘', hue: 18, stock: 60, available: true, prepMins: 10, variants: half(290), addOns: curryAddOns },
  { id: 'm9', code: 'KP', name: 'Kadhai Paneer', category: 'mains', price: 310, veg: true, emoji: '🫑', hue: 96, stock: 4, available: true, prepMins: 13, variants: half(310) },
  { id: 'm10', code: 'MR', name: 'Mutton Rogan Josh', category: 'mains', price: 480, veg: false, emoji: '🥘', hue: 4, tag: 'Chef special', stock: 14, available: true, prepMins: 20, variants: half(480) },

  { id: 'm11', code: 'BN', name: 'Butter Naan', category: 'breads', price: 60, veg: true, emoji: '🫓', hue: 40, tag: 'Popular', stock: 200, available: true, prepMins: 5 },
  { id: 'm12', code: 'GN', name: 'Garlic Naan', category: 'breads', price: 90, veg: true, emoji: '🧄', hue: 52, stock: 180, available: true, prepMins: 5 },
  { id: 'm13', code: 'LP', name: 'Laccha Paratha', category: 'breads', price: 70, veg: true, emoji: '🥐', hue: 32, stock: 150, available: true, prepMins: 6 },
  { id: 'm14', code: 'AK', name: 'Amritsari Kulcha', category: 'breads', price: 120, veg: true, emoji: '🥙', hue: 26, stock: 80, available: true, prepMins: 8 },

  { id: 'm15', code: 'HB', name: 'Hyderabadi Dum Biryani', category: 'rice', price: 360, veg: false, emoji: '🍛', hue: 34, tag: 'Bestseller', stock: 30, available: true, prepMins: 18, variants: [{ id: 'chicken', name: 'Chicken', price: 360 }, { id: 'mutton', name: 'Mutton', price: 440 }], addOns: [{ id: 'raita', name: 'Boondi raita', price: 40 }, { id: 'egg', name: 'Boiled egg', price: 25 }] },
  { id: 'm16', code: 'VB', name: 'Veg Dum Biryani', category: 'rice', price: 290, veg: true, emoji: '🍚', hue: 60, stock: 30, available: true, prepMins: 16, addOns: [{ id: 'raita', name: 'Boondi raita', price: 40 }] },
  { id: 'm17', code: 'JR', name: 'Jeera Rice', category: 'rice', price: 160, veg: true, emoji: '🍙', hue: 48, stock: 90, available: true, prepMins: 6 },

  { id: 'm18', code: 'FLS', name: 'Fresh Lime Soda', category: 'beverages', price: 110, veg: true, emoji: '🍋', hue: 70, stock: 120, available: true, prepMins: 3, variants: [{ id: 'sweet', name: 'Sweet', price: 110 }, { id: 'salted', name: 'Salted', price: 110 }, { id: 'mixed', name: 'Mixed', price: 120 }] },
  { id: 'm19', code: 'MCB', name: 'Masala Cold Brew', category: 'beverages', price: 160, veg: true, emoji: '🧋', hue: 24, tag: 'New', stock: 60, available: true, prepMins: 4 },
  { id: 'm20', code: 'ML', name: 'Mango Lassi', category: 'beverages', price: 140, veg: true, emoji: '🥭', hue: 42, tag: 'Popular', stock: 70, available: true, prepMins: 4 },
  { id: 'm21', code: 'MC', name: 'Masala Chai', category: 'beverages', price: 60, veg: true, emoji: '☕', hue: 22, stock: 300, available: true, prepMins: 4 },

  { id: 'm22', code: 'GJ', name: 'Gulab Jamun with Rabri', category: 'desserts', price: 150, veg: true, emoji: '🍡', hue: 350, tag: 'Bestseller', stock: 40, available: true, prepMins: 3 },
  { id: 'm23', code: 'KK', name: 'Kesar Kulfi', category: 'desserts', price: 130, veg: true, emoji: '🍨', hue: 40, stock: 3, available: true, prepMins: 2 },
  { id: 'm24', code: 'BRW', name: 'Sizzling Brownie', category: 'desserts', price: 220, veg: true, emoji: '🍫', hue: 16, tag: 'New', stock: 25, available: true, prepMins: 6 }
]

export type TableStatus = 'available' | 'occupied' | 'reserved' | 'cleaning'

export type TableShape = 'round' | 'square' | 'long' | 'booth'

export interface DiningTable {
  id: string
  name: string
  floor: string
  seats: number
  status: TableStatus
  /** Drawn shape. Without one: round up to 4 seats, long above. */
  shape?: TableShape
}

export interface Floor {
  id: string
  name: string
  sort: number
}

export const floors = ['Floor 1', 'Floor 2', 'Rooftop']
export const seedFloors: Floor[] = floors.map((name, i) => ({ id: `fl${i + 1}`, name, sort: i + 1 }))

export const tables: DiningTable[] = [
  ...Array.from({ length: 10 }, (_, i) => ({ id: `T${i + 1}`, name: `T${i + 1}`, floor: 'Floor 1', seats: [2, 4, 4, 6, 2, 4, 8, 4, 2, 6][i], status: 'available' as TableStatus })),
  ...Array.from({ length: 8 }, (_, i) => ({ id: `F${i + 1}`, name: `F${i + 1}`, floor: 'Floor 2', seats: [4, 4, 6, 2, 4, 8, 2, 4][i], status: 'available' as TableStatus })),
  ...Array.from({ length: 6 }, (_, i) => ({ id: `R${i + 1}`, name: `R${i + 1}`, floor: 'Rooftop', seats: [2, 2, 4, 4, 6, 6][i], status: 'available' as TableStatus }))
]

export interface Outlet {
  id: string
  name: string
  area: string
}

export const outlets: Outlet[] = [
  { id: 'o1', name: 'BiteChez', area: 'Connaught Place' },
  { id: 'o2', name: 'BiteChez', area: 'Cyber Hub, Gurugram' },
  { id: 'o3', name: 'BiteChez Express', area: 'Sector 18, Noida' }
]

export interface Staff {
  id: string
  name: string
  role: 'Owner' | 'Manager' | 'Cashier' | 'Captain' | 'Chef'
  initials: string
  /** Custom permissions for this person. Without them the role's defaults apply. */
  perms?: string[]
  /** Custom screens for this person ('all' or a list). Without them the role's defaults apply. */
  screens?: string[] | 'all'
  /** Buttons hidden for this person (ids from lib/access.ts). */
  hide?: string[]
}

export const staff: Staff[] = [
  { id: 's1', name: 'Rohit Sengar', role: 'Owner', initials: 'RS' },
  { id: 's2', name: 'Priya Nair', role: 'Manager', initials: 'PN' },
  { id: 's3', name: 'Aman Verma', role: 'Cashier', initials: 'AV' },
  { id: 's4', name: 'Imran Khan', role: 'Captain', initials: 'IK' },
  { id: 's5', name: 'Chef Rakesh', role: 'Chef', initials: 'CR' }
]

export const GST_RATE = 0.05
