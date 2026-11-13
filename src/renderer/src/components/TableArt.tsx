import { memo } from 'react'
import type { TableStatus } from '@/data/seed'

// Top-down drawing of a table with its chairs. Round for up to 4 seats, long table for more.
// Occupied chairs and plates fill in with the guest count; reserved tables get a tent card.

const palette: Record<TableStatus, { top: string; edge: string; chair: string; chairOn: string; text: string }> = {
  available: { top: '#ecfdf3', edge: '#a7f3c9', chair: '#d1fae0', chairOn: '#34d399', text: '#047a43' },
  occupied: { top: '#fff7e6', edge: '#fcd58a', chair: '#fde8bd', chairOn: '#f59e0b', text: '#9a5b00' },
  reserved: { top: '#f5f3ff', edge: '#c4b5fd', chair: '#e4defe', chairOn: '#8b5cf6', text: '#5b21b6' },
  cleaning: { top: '#eff8ff', edge: '#a5d8fb', chair: '#d9eefd', chairOn: '#38bdf8', text: '#0369a1' }
}

type Seat = { x: number; y: number; r: number }

function seatsFor(n: number): { round: boolean; seats: Seat[] } {
  if (n <= 4) {
    const seats = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2 - Math.PI / 2 + (n === 2 ? 0 : Math.PI / n)
      return { x: 60 + Math.cos(a) * 33, y: 45 + Math.sin(a) * 33, r: (a * 180) / Math.PI + 90 }
    })
    return { round: true, seats }
  }
  const side = Math.ceil(n / 2)
  const span = 76
  const seats: Seat[] = []
  for (let i = 0; i < side; i++) seats.push({ x: 60 - span / 2 + (span / side) * (i + 0.5), y: 14, r: 0 })
  for (let i = 0; i < n - side; i++) seats.push({ x: 60 - span / 2 + (span / (n - side)) * (i + 0.5), y: 76, r: 180 })
  return { round: false, seats }
}

export const TableArt = memo(function TableArt({ seats, status, guests = 0, name }: { seats: number; status: TableStatus; guests?: number; name: string }) {
  const p = palette[status]
  const { round, seats: pos } = seatsFor(seats)
  const filled = status === 'occupied' ? Math.min(guests || 1, seats) : 0
  const plate = (s: Seat) => ({ x: 60 + (s.x - 60) * (round ? 0.48 : 0.86), y: 45 + (s.y - 45) * (round ? 0.48 : 0.42) })
  return (
    <svg viewBox="0 0 120 90" className="h-full w-full" aria-hidden>
      <defs>
        <filter id="ta-shadow" x="-20%" y="-20%" width="140%" height="160%">
          <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor="#0b1f17" floodOpacity="0.12" />
        </filter>
      </defs>
      {pos.map((s, i) => (
        <g key={i} transform={`translate(${s.x} ${s.y}) rotate(${s.r})`}>
          <rect x={-8} y={-5} width={16} height={10} rx={4} fill={i < filled ? p.chairOn : p.chair} />
          <rect x={-6} y={-7.5} width={12} height={3} rx={1.5} fill={i < filled ? p.chairOn : p.edge} opacity={0.9} />
        </g>
      ))}
      {round ? (
        <circle cx={60} cy={45} r={23} fill={p.top} stroke={p.edge} strokeWidth={2} filter="url(#ta-shadow)" />
      ) : (
        <rect x={20} y={24} width={80} height={42} rx={12} fill={p.top} stroke={p.edge} strokeWidth={2} filter="url(#ta-shadow)" />
      )}
      {pos.slice(0, filled).map((s, i) => {
        const c = plate(s)
        return (
          <g key={i}>
            <circle cx={c.x} cy={c.y} r={4.6} fill="#fff" stroke={p.edge} strokeWidth={1} />
            <circle cx={c.x} cy={c.y} r={2.2} fill={p.chairOn} opacity={0.55} />
          </g>
        )
      })}
      {status === 'reserved' && (
        <g transform="translate(60 45)">
          <rect x={-13} y={-6} width={26} height={12} rx={3} fill="#fff" stroke={p.edge} />
          <text y={2.6} textAnchor="middle" fontSize={6.5} fontWeight={800} fill={p.text}>RSVD</text>
        </g>
      )}
      {status === 'cleaning' && (
        <g transform="translate(60 45)" fill={p.chairOn}>
          <path d="M0 -9 L2 -2 L9 0 L2 2 L0 9 L-2 2 L-9 0 L-2 -2 Z" />
          <path d="M10 -9 L11 -6 L14 -5 L11 -4 L10 -1 L9 -4 L6 -5 L9 -6 Z" opacity={0.7} />
        </g>
      )}
      {(status === 'available' || (status === 'occupied' && filled === 0)) && (
        <text x={60} y={49} textAnchor="middle" fontSize={12} fontWeight={800} fill={p.text} opacity={0.85}>{name}</text>
      )}
    </svg>
  )
})
