// Demo operational data: customers, table requests, printers, shifts.

export type Segment = 'Loyal' | 'New' | 'Regular' | 'Inactive'

export interface Customer {
  id: string
  name: string
  phone: string
  segment: Segment
  orders: number
  spend: number
  points: number
  lastVisit: string // ISO date
  birthday?: string
  favourite: string
}

const names = [
  'Aarav Sharma', 'Ananya Iyer', 'Vihaan Gupta', 'Diya Patel', 'Kabir Malhotra', 'Isha Reddy',
  'Arjun Mehta', 'Saanvi Joshi', 'Reyansh Kapoor', 'Myra Singh', 'Advait Rao', 'Kiara Bose',
  'Ishaan Chopra', 'Aadhya Menon', 'Vivaan Desai', 'Pari Saxena', 'Ayaan Khanna', 'Navya Pillai'
]
const favs = ['Butter Chicken', 'Paneer Tikka', 'Hyderabadi Dum Biryani', 'Dal Makhani', 'Mango Lassi', 'Gulab Jamun with Rabri']

export const customers: Customer[] = names.map((name, i) => {
  const orders = [42, 18, 2, 31, 7, 12, 55, 3, 9, 26, 1, 14, 38, 5, 11, 4, 22, 16][i]
  const daysAgo = [1, 3, 0, 2, 47, 6, 0, 1, 12, 4, 0, 9, 2, 38, 5, 1, 3, 61][i]
  return {
    id: `c${i + 1}`,
    name,
    phone: `+91 98${String(10000000 + i * 7345913).slice(0, 8)}`,
    segment: daysAgo > 30 ? 'Inactive' : orders <= 3 ? 'New' : orders > 25 ? 'Loyal' : 'Regular',
    orders,
    spend: orders * (620 + ((i * 137) % 400)),
    points: orders * 18,
    lastVisit: new Date(Date.now() - daysAgo * 86400000).toISOString(),
    birthday: i % 4 === 0 ? `1990-${String((i % 12) + 1).padStart(2, '0')}-14` : undefined,
    favourite: favs[i % favs.length]
  }
})

export type RequestType = 'Service' | 'Refill' | 'Bill' | 'Assistance' | 'Special'
export type RequestStatus = 'pending' | 'in-progress' | 'done'

export interface TableRequest {
  id: string
  table: string
  type: RequestType
  note: string
  status: RequestStatus
  createdAt: number
  assignedTo?: string
  /** When it was marked done, for response times. */
  doneAt?: number
  source: 'Captain' | 'QR'
}

const now = Date.now()
export const requests: TableRequest[] = [
  { id: 'r1', table: 'T3', type: 'Refill', note: 'Water bottles x2', status: 'pending', createdAt: now - 2 * 60000, source: 'QR' },
  { id: 'r2', table: 'T7', type: 'Bill', note: 'Wants to pay by UPI', status: 'pending', createdAt: now - 4 * 60000, source: 'QR' },
  { id: 'r3', table: 'F2', type: 'Assistance', note: 'High chair for a toddler', status: 'in-progress', createdAt: now - 7 * 60000, assignedTo: 'Imran Khan', source: 'Captain' },
  { id: 'r4', table: 'R1', type: 'Special', note: 'Birthday candle on dessert', status: 'pending', createdAt: now - 1 * 60000, source: 'QR' },
  { id: 'r5', table: 'T5', type: 'Service', note: 'Extra plates and spoons', status: 'done', createdAt: now - 16 * 60000, assignedTo: 'Imran Khan', source: 'Captain' },
  { id: 'r6', table: 'F5', type: 'Refill', note: 'More mint chutney', status: 'in-progress', createdAt: now - 3 * 60000, assignedTo: 'Priya Nair', source: 'QR' }
]

export type PrinterStatus = 'online' | 'offline' | 'error'

export interface Printer {
  id: string
  name: string
  type: 'Thermal 80mm' | 'Thermal 58mm' | 'Label'
  connection: 'LAN' | 'USB' | 'Bluetooth'
  address: string
  assignedTo: string[]
  status: PrinterStatus
  printedToday: number
}

export const printers: Printer[] = [
  { id: 'p1', name: 'Counter Billing', type: 'Thermal 80mm', connection: 'USB', address: 'USB001', assignedTo: ['Bills', 'Invoices'], status: 'online', printedToday: 128 },
  { id: 'p2', name: 'Main Kitchen', type: 'Thermal 80mm', connection: 'LAN', address: '192.168.1.41', assignedTo: ['KOT: Mains', 'KOT: Breads'], status: 'online', printedToday: 214 },
  { id: 'p3', name: 'Tandoor Station', type: 'Thermal 58mm', connection: 'LAN', address: '192.168.1.42', assignedTo: ['KOT: Starters'], status: 'error', printedToday: 96 },
  { id: 'p4', name: 'Bar', type: 'Thermal 58mm', connection: 'Bluetooth', address: 'BT:5C:A1', assignedTo: ['KOT: Beverages'], status: 'online', printedToday: 74 },
  { id: 'p5', name: 'Rooftop Backup', type: 'Thermal 80mm', connection: 'LAN', address: '192.168.1.48', assignedTo: ['Failover'], status: 'offline', printedToday: 0 }
]

export interface Shift {
  id: string
  staff: string
  role: string
  start: number
  end?: number
  openingCash: number
  cashIn: number
  cashOut: number
  sales: number
  orders: number
}

export const shifts: Shift[] = [
  { id: 'sh1', staff: 'Aman Verma', role: 'Cashier', start: now - 5.5 * 3600000, openingCash: 5000, cashIn: 12450, cashOut: 800, sales: 28640, orders: 64 },
  { id: 'sh2', staff: 'Priya Nair', role: 'Manager', start: now - 3 * 3600000, openingCash: 2000, cashIn: 6200, cashOut: 0, sales: 9870, orders: 21 },
  { id: 'sh3', staff: 'Neha Arora', role: 'Cashier', start: now - 26 * 3600000, end: now - 18 * 3600000, openingCash: 5000, cashIn: 18900, cashOut: 1500, sales: 41230, orders: 92 },
  { id: 'sh4', staff: 'Aman Verma', role: 'Cashier', start: now - 50 * 3600000, end: now - 42 * 3600000, openingCash: 5000, cashIn: 16420, cashOut: 650, sales: 36110, orders: 81 },
  { id: 'sh5', staff: 'Priya Nair', role: 'Manager', start: now - 74 * 3600000, end: now - 66 * 3600000, openingCash: 3000, cashIn: 11200, cashOut: 400, sales: 24990, orders: 57 }
]
