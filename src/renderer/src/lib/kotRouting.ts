import type { Kot } from '@/store/pos'

// Department printing: which part of a KOT goes to which printer. Kept apart from printing.ts so it can be tested on its own.

type KotItem = Kot['items'][number]
/** A KOT item's department: its own station, or the KOT's station for older tickets. */
const stationOfItem = (k: Kot, it: KotItem) => it.station ?? k.station

/**
 * What each KOT printer gets from the KOTs sent together: only the items of the departments (stations) it takes,
 * all on ONE slip per printer. Items of a department no printer takes print on every KOT printer, so nothing is lost.
 */
export function kotSlips(ks: Kot[], printers: { id: string; stations: string[] }[]) {
  const takes = (p: { stations: string[] }, st: string) => !p.stations.length || p.stations.includes(st)
  const homeless = (st: string) => !printers.some((x) => takes(x, st))
  return printers
    .map((p) => {
      const parts = ks
        .map((k) => ({ k, items: k.items.filter((it) => takes(p, stationOfItem(k, it)) || homeless(stationOfItem(k, it))) }))
        .filter((x) => x.items.length)
      const groups = new Map<string, KotItem[]>()
      for (const { k, items } of parts) for (const it of items) groups.set(stationOfItem(k, it), [...(groups.get(stationOfItem(k, it)) ?? []), it])
      return { printerId: p.id, parts, groups: [...groups].map(([station, items]) => ({ station, items })) }
    })
    .filter((x) => x.parts.length)
}

