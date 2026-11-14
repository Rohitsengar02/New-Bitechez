import { memo } from 'react'
import type { TableStatus, TableShape } from '@/data/seed'

// Top-down drawing of a table with its chairs. Round for up to 4 seats, long table for more.
// Occupied chairs and plates fill in with the guest count; reserved tables get a tent card.

const palette: Record<TableStatus, { top: string; edge: string; chair: string; chairOn: string; text: string }> = {
  available: { top: '#ecfdf3', edge: '#a7f3c9', chair: '#d1fae0', chairOn: '#34d399', text: '#047a43' },
  occupied: { top: '#fff7e6', edge: '#fcd58a', chair: '#fde8bd', chairOn: '#f59e0b', text: '#9a5b00' },
  reserved: { top: '#eef5f1', edge: '#7fb59a', chair: '#cfe3d8', chairOn: '#0b4d31', text: '#0b4d31' },
  cleaning: { top: '#f4f6f5', edge: '#d7dedb', chair: '#e9edeb', chairOn: '#8a9893', text: '#4c5955' }
}

type Seat = { x: number; y: number; r: number }
type Kind = TableShape

function seatsFor(n: number, shape?: TableShape): { kind: Kind; seats: Seat[] } {
  const kind: Kind = shape ?? (n <= 4 ? 'round' : 'long')
  n = Math.max(1, Math.min(n, kind === 'round' ? 10 : 16))
  if (kind === 'round') {
    const rad = n > 6 ? 36 : 33
    const seats = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2 - Math.PI / 2 + (n === 2 ? 0 : Math.PI / n)
      return { x: 60 + Math.cos(a) * rad, y: 45 + Math.sin(a) * rad, r: (a * 180) / Math.PI + 90 }
    })
    return { kind, seats }
  }
  if (kind === 'square') {
    // Seats spread over the four sides, top and bottom first.
    const per = [0, 0, 0, 0]
    for (let i = 0; i < n; i++) per[[0, 2, 1, 3][i % 4]]++
    const seats: Seat[] = []
    const side = (count: number, f: (t: number) => Seat) => { for (let i = 0; i < count; i++) seats.push(f((i + 0.5) / count)) }
    side(per[0], (t) => ({ x: 42 + 36 * t, y: 14, r: 0 }))
    side(per[1], (t) => ({ x: 98, y: 27 + 36 * t, r: 90 }))
    side(per[2], (t) => ({ x: 42 + 36 * t, y: 76, r: 180 }))
    side(per[3], (t) => ({ x: 22, y: 27 + 36 * t, r: 270 }))
    return { kind, seats }
  }
  const top = Math.ceil(n / 2)
  const span = 76
  const seats: Seat[] = []
  for (let i = 0; i < top; i++) seats.push({ x: 60 - span / 2 + (span / top) * (i + 0.5), y: 14, r: 0 })
  for (let i = 0; i < n - top; i++) seats.push({ x: 60 - span / 2 + (span / (n - top)) * (i + 0.5), y: 76, r: 180 })
  return { kind, seats }
}

export const TableArt = memo(function TableArt({ seats, status, guests = 0, name, shape }: { seats: number; status: TableStatus; guests?: number; name: string; shape?: TableShape }) {
  const p = palette[status]
  const { kind, seats: pos } = seatsFor(seats, shape)
  const round = kind === 'round'
  const filled = status === 'occupied' ? Math.min(guests || 1, pos.length) : 0
  const plate = (s: Seat) =>
    kind === 'square' ? { x: 60 + (s.x - 60) * 0.5, y: 45 + (s.y - 45) * 0.5 } : { x: 60 + (s.x - 60) * (round ? 0.48 : 0.86), y: 45 + (s.y - 45) * (round ? 0.48 : 0.42) }
  return (
    <svg viewBox="0 0 120 90" className="h-full w-full" aria-hidden>
      <defs>
        <filter id="ta-shadow" x="-20%" y="-20%" width="140%" height="160%">
          <feDropShadow dx="0" dy="2" stdDeviation="2" floodColor="#0b1f17" floodOpacity="0.12" />
        </filter>
      </defs>
      {kind === 'booth' ? (
        <>
          <rect x={16} y={6} width={88} height={14} rx={6} fill={filled ? p.chairOn : p.chair} stroke={p.edge} strokeWidth={1} />
          <rect x={16} y={70} width={88} height={14} rx={6} fill={filled > Math.ceil(pos.length / 2) ? p.chairOn : p.chair} stroke={p.edge} strokeWidth={1} />
        </>
      ) : (
        pos.map((s, i) => (
          <g key={i} transform={`translate(${s.x} ${s.y}) rotate(${s.r})`}>
            <rect x={-8} y={-5} width={16} height={10} rx={4} fill={i < filled ? p.chairOn : p.chair} />
            <rect x={-6} y={-7.5} width={12} height={3} rx={1.5} fill={i < filled ? p.chairOn : p.edge} opacity={0.9} />
          </g>
        ))
      )}
      {round ? (
        <circle cx={60} cy={45} r={pos.length > 6 ? 25 : 23} fill={p.top} stroke={p.edge} strokeWidth={2} filter="url(#ta-shadow)" />
      ) : kind === 'square' ? (
        <rect x={34} y={21} width={52} height={48} rx={8} fill={p.top} stroke={p.edge} strokeWidth={2} filter="url(#ta-shadow)" />
      ) : (
        <rect x={20} y={24} width={80} height={42} rx={kind === 'booth' ? 6 : 12} fill={p.top} stroke={p.edge} strokeWidth={2} filter="url(#ta-shadow)" />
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
