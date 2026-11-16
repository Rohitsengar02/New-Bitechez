import { useEffect, useState } from 'react'
import { Gamepad2, Coins, Users, IndianRupee, Trophy, Save, ExternalLink } from 'lucide-react'
import { useAccount } from '@/store/account'
import { useOps, gameZoneDefaults, type GameZoneSettings } from '@/store/ops'
import { usePos } from '@/store/pos'
import { api } from '@/lib/api'
import { Page, Button, Field, StatCard, Toggle, inputCls } from '@/components/ui'
import { inr } from '@/lib/format'

// Owner's Game Zone: switch it on, set how points turn into a discount, and see how guests play.

type Stats = { plays: number; players: number; earned: number; redeemed: number; amount: number; games: { game: string; plays: number }[]; top: { name: string; phone: string; points: number; lifetime: number }[] }
const NAMES: Record<string, string> = { catch: 'Plate Catch', snake: 'Noodle Snake', samosa: 'Flying Momo', whack: 'Pest Patrol', memory: 'Memory Match', chai2048: 'Chai 2048', slide: 'Thali Slide', chef: 'Chef Says' }

export default function Games() {
  const account = useAccount((s) => s.account)
  const outlet = useOps((s) => s.outlet)
  const setOutlet = useOps((s) => s.setOutlet)
  const toast = usePos((s) => s.toast)
  const [g, setG] = useState<GameZoneSettings>({ ...gameZoneDefaults, ...outlet.gameZone })
  const [stats, setStats] = useState<Stats | null>(null)
  const dirty = JSON.stringify(g) !== JSON.stringify({ ...gameZoneDefaults, ...outlet.gameZone })

  useEffect(() => {
    if (!account) return
    api<Stats>('GET', '/api/me/games/stats', { token: account.token }).then(setStats).catch(() => {})
  }, [account])

  const num = (k: keyof GameZoneSettings, lo: number, hi: number) => (e: React.ChangeEvent<HTMLInputElement>) => setG({ ...g, [k]: Math.min(hi, Math.max(lo, Number(e.target.value.replace(/\D/g, '')) || lo)) })
  const save = () => {
    setOutlet({ gameZone: g })
    toast({ title: 'Game Zone saved', body: g.on ? `${g.pointsPerRupee} points = ₹1 off, up to ${inr(g.maxRedeemPerBill)} a bill` : 'Games are off for guests', tone: 'success' })
  }

  return (
    <Page title="Game Zone" actions={<Button tone="primary" onClick={save} disabled={!dirty}><Save size={15} /> Save</Button>}>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard index={0} label="Games played" value={stats?.plays ?? 0} icon={<Gamepad2 size={20} />} sub="Last 30 days" />
        <StatCard index={1} label="Players" value={stats?.players ?? 0} icon={<Users size={20} />} tone="blue" sub="Guests by mobile number" />
        <StatCard index={2} label="Points earned" value={stats?.earned ?? 0} icon={<Coins size={20} />} tone="amber" sub={`${stats?.redeemed ?? 0} used`} />
        <StatCard index={3} label="Discount given" value={stats?.amount ?? 0} format={(n) => inr(Math.round(n))} icon={<IndianRupee size={20} />} tone="violet" sub="Added to bills automatically" />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="card p-5">
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-2xl bg-gradient-to-br from-brand-400 to-brand-700 text-white"><Gamepad2 size={22} /></span>
            <div className="flex-1">
              <div className="font-extrabold">Games on the table QR page</div>
              <div className="text-sm text-ink-500">After ordering, guests play 8 games until the food is ready and earn points for a discount here.</div>
            </div>
            <Toggle on={g.on} onChange={(on) => setG({ ...g, on })} label="Game Zone" />
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <Field label="Points for ₹1 off" hint={`So ${g.pointsPerRupee * 100} points = ₹100 off`}><input inputMode="numeric" value={g.pointsPerRupee} onChange={num('pointsPerRupee', 1, 100)} className={inputCls} /></Field>
            <Field label="Points needed to use them" hint="The smallest amount a guest can spend"><input inputMode="numeric" value={g.minRedeem} onChange={num('minRedeem', 10, 10000)} className={inputCls} /></Field>
            <Field label="Most discount on one bill (₹)" hint="Caps what points can take off"><input inputMode="numeric" value={g.maxRedeemPerBill} onChange={num('maxRedeemPerBill', 10, 5000)} className={inputCls} /></Field>
            <Field label="Most points per order" hint="However long the guest plays"><input inputMode="numeric" value={g.maxEarnPerOrder} onChange={num('maxEarnPerOrder', 10, 1000)} className={inputCls} /></Field>
          </div>
          <div className="mt-4 rounded-2xl bg-brand-50 p-3.5 text-sm text-brand-800">
            Games give 15 to 25 points each at most. With these settings a guest earns at most <b>{g.maxEarnPerOrder} points per order</b>, worth <b>{inr(Math.floor(g.maxEarnPerOrder / g.pointsPerRupee))}</b>. When they use points, a “Game Zone reward” line appears on the table’s bill by itself.
          </div>
          <a href={`#/qr/T1${account?.outlets[0] ? `?o=${account.outlets[0].id}` : ''}`} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-brand-600">Open a table QR page to try it <ExternalLink size={14} /></a>
        </div>

        <div className="card p-5">
          <div className="flex items-center gap-2 font-extrabold"><Trophy size={18} className="text-saffron-500" /> Top players</div>
          {!stats?.top.length ? (
            <p className="mt-3 text-sm text-ink-500">{account ? 'No games played yet. Guests see the Game Zone right after they order from the table QR.' : 'Sign in to a BiteChez account to see your guests’ games.'}</p>
          ) : (
            <ul className="mt-2 divide-y divide-ink-100">
              {stats.top.map((p, i) => (
                <li key={p.phone} className="flex items-center gap-3 py-2.5 text-sm">
                  <span className="grid size-7 place-items-center rounded-full bg-ink-50 text-xs font-black">{i + 1}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate font-bold">{p.name || 'Guest'}</span><span className="text-xs text-ink-400">+91 {p.phone}</span></span>
                  <span className="text-right"><span className="block font-extrabold">{p.points} pts</span><span className="text-xs text-ink-400">{p.lifetime} earned</span></span>
                </li>
              ))}
            </ul>
          )}
          {!!stats?.games.length && (
            <div className="mt-4 border-t border-ink-100 pt-3">
              <div className="text-xs font-bold tracking-wide text-ink-400 uppercase">Most played</div>
              {stats.games.map((x) => (
                <div key={x.game} className="mt-2 flex items-center gap-2 text-sm">
                  <span className="w-28 truncate font-semibold">{NAMES[x.game] ?? x.game}</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-ink-100"><span className="block h-full rounded-full bg-brand-500" style={{ width: `${(x.plays / stats.games[0].plays) * 100}%` }} /></span>
                  <span className="w-8 text-right text-xs font-bold">{x.plays}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Page>
  )
}
