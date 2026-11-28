import type { Plan } from './platform.js'

// POS features a plan can include. The admin ticks them per plan (Admin › Plans); the POS shows only
// the ticked ones, and the server refuses the matching cloud features for plans without them.
// The ids must match src/renderer/src/lib/modules.ts.

export const MODULES = [
  'tables', 'qr', 'online', 'inventory', 'crm', 'marketing', 'reports', 'gst', 'access', 'attendance', 'payroll',
  'shifts', 'website', 'games', 'payments', 'ai', 'outlets', 'audit', 'media', 'supplies', 'whatsapp'
] as const
export type Module = (typeof MODULES)[number]

/** Plans saved before modules existed: everything, minus what their on/off switches turned off. */
export function modulesOf(plan: Pick<Plan, 'limits'> | null | undefined): Module[] {
  const l = (plan?.limits ?? {}) as Plan['limits'] & { modules?: string[] }
  if (Array.isArray(l.modules)) return MODULES.filter((m) => l.modules!.includes(m))
  const off = new Set<Module>()
  if (!l.qrOrdering) off.add('qr')
  if (!l.aggregators) off.add('online')
  if (!l.inventory) (off.add('inventory'), off.add('supplies'))
  if (!l.crm) (off.add('crm'), off.add('marketing'))
  if (!l.ai) off.add('ai')
  if (!l.waMessages) off.add('whatsapp')
  if ((l.outlets ?? 2) < 2) off.add('outlets')
  return MODULES.filter((m) => !off.has(m))
}

/** The plan as the apps see it: limits always carry the module list. */
export const withModules = <T extends Pick<Plan, 'limits'>>(p: T): T => ({ ...p, limits: { ...p.limits, modules: modulesOf(p) } })
