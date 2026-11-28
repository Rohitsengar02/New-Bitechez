import { motion } from 'motion/react'
import { Crown, ArrowRight } from 'lucide-react'
import { usePos, type ScreenId } from '@/store/pos'
import { moduleInfo, screenModule } from '@/lib/modules'

/** Shown instead of a screen whose feature is not in the restaurant's plan. */
export function PlanLocked({ screen }: { screen: ScreenId }) {
  const go = usePos((s) => s.go)
  const m = screenModule[screen]
  const info = m ? moduleInfo[m] : null
  return (
    <div className="grid h-full place-items-center p-6">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md rounded-3xl bg-white p-7 text-center shadow-(--shadow-lift) ring-1 ring-ink-100">
        <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-saffron-50 text-saffron-600"><Crown size={26} /></span>
        <div className="mt-4 text-xl font-extrabold">{info?.label ?? 'This feature'} is not in your plan</div>
        <p className="mt-1.5 text-sm text-ink-500">{info?.desc ? `${info.desc}. ` : ''}Upgrade your plan to turn it on for every counter.</p>
        <div className="mt-5 flex justify-center gap-2">
          <button onClick={() => go('pos')} className="h-11 rounded-xl px-4 text-sm font-bold text-ink-700 ring-1 ring-ink-200 hover:bg-ink-50">Back to billing</button>
          <button onClick={() => go('subscription')} className="flex h-11 items-center gap-1.5 rounded-xl bg-brand-600 px-4 text-sm font-bold text-white hover:bg-brand-700">See plans <ArrowRight size={16} /></button>
        </div>
      </motion.div>
    </div>
  )
}
