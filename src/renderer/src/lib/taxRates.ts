// Live GST settings that bill totals read. Kept in a tiny module (no store imports) so the billing
// store, the settings store and the reports can all use it without import cycles.

export const RESTAURANT_SAC = '996331' // Restaurant service (SAC)

export const taxCfg = {
  /** Outlet default GST rate in % (Settings › Outlet & bill). 0 = not registered / composition. */
  defaultRate: 5,
  /** Per-item GST rate and HSN/SAC, from the menu. */
  items: new Map<string, { rate?: number; hsn?: string }>()
}

/** GST rate in % for a bill line: the rate saved on the line, else the item's, else the outlet default. */
export const rateOf = (l: { itemId: string; gst?: number }) => l.gst ?? taxCfg.items.get(l.itemId)?.rate ?? taxCfg.defaultRate
export const hsnOf = (itemId: string) => taxCfg.items.get(itemId)?.hsn || RESTAURANT_SAC

export const GST_RATES = [0, 5, 12, 18, 28] as const
