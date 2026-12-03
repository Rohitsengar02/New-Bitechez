import type { MenuItem } from '@/data/seed'

// Items sold by weight (sweets by the kg, juice by the litre). The menu price is for 1 kg or 1 L;
// the cashier enters grams (or ml) and the line is priced for that weight. The weight is the line's
// "variant" (e.g. "250 g"), so the KOT, the bill and every printer show it with no extra work.

export type WeightUnit = 'kg' | 'L'

/** Small unit the cashier types in: grams for kg, ml for L. */
export const smallUnit = (u: WeightUnit) => (u === 'L' ? 'ml' : 'g')

/** 0.25 kg → "250 g", 1.5 kg → "1.5 kg", 0.5 L → "500 ml". */
export function fmtWeight(qty: number, u: WeightUnit) {
  const small = Math.round(qty * 1000)
  if (small < 1000) return `${small} ${smallUnit(u)}`
  return `${Math.round(qty * 1000) / 1000} ${u}`
}

/** Reads "250 g", "1.5 kg", "500ml", "1 L" back into kg / L. */
export function parseWeight(text: string | undefined): number | undefined {
  const m = /^\s*(\d+(?:\.\d+)?)\s*(g|gm|gms|grams?|kg|kgs|ml|l|ltr|litres?|liters?)\s*$/i.exec(text ?? '')
  if (!m) return undefined
  const n = Number(m[1])
  const u = m[2].toLowerCase()
  const v = u === 'kg' || u === 'kgs' || u.startsWith('l') ? n : n / 1000
  return v > 0 ? v : undefined
}

/** Price for a weight, to the paisa. */
export const priceFor = (perUnit: number, qty: number) => Math.round(perUnit * qty * 100) / 100

/** Quick weights on the POS and the guest menu. */
export const WEIGHT_PRESETS = [0.1, 0.25, 0.5, 0.75, 1]

/** "₹600/kg" style label. */
export const perLabel = (u: WeightUnit) => `/${u}`

/**
 * Guests (QR menu, website) pick from fixed weights: they show up as ordinary sizes.
 * The POS still lets the cashier type any weight.
 */
export function withWeightSizes<T extends Pick<MenuItem, 'price' | 'variants'> & { soldBy?: WeightUnit }>(m: T): T {
  if (!m.soldBy || m.variants?.length) return m
  return { ...m, variants: WEIGHT_PRESETS.map((w) => ({ id: fmtWeight(w, m.soldBy!), name: fmtWeight(w, m.soldBy!), price: Math.round(m.price * w) })) }
}
