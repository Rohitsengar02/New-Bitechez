import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  ArrowBigUp, ArrowBigUpDash, Delete, CornerDownLeft, ChevronDown, ChevronLeft, ChevronRight, Globe, Command, ArrowRightToLine, X, Search, Lock,
  LayoutDashboard, MonitorSmartphone, Armchair, ChefHat, ShoppingBag, BellRing, Users, UtensilsCrossed, Printer, Settings2, ChevronUp, CreditCard, Send, Keyboard as KeyboardIcon
} from 'lucide-react'
import { useKeyboard, type KbSettings, type KbTheme, type KbLayout } from '@/store/keyboard'
import { usePos, type ScreenId } from '@/store/pos'
import { cn } from '@/lib/format'

// A full on-screen keyboard for touch counters. It slides up when a text box is focused and types into
// that box like a real keyboard (React sees normal input events), so every screen works without changes.

// ------------------------------------------------------------------ layouts

export type Mode = 'text' | 'number' | 'tel' | 'email'
type Page = 'letters' | 'symbols' | 'symbols2' | 'shortcuts'

const LETTERS: Record<KbLayout, { lower: string[][]; upper: string[][]; label: string }> = {
  qwerty: {
    label: 'English',
    lower: [['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'], ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'], ['z', 'x', 'c', 'v', 'b', 'n', 'm']],
    upper: [['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'], ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'], ['Z', 'X', 'C', 'V', 'B', 'N', 'M']]
  },
  abc: {
    label: 'ABC',
    lower: [['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'], ['k', 'l', 'm', 'n', 'o', 'p', 'q', 'r', 's'], ['t', 'u', 'v', 'w', 'x', 'y', 'z']],
    upper: [['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'], ['K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S'], ['T', 'U', 'V', 'W', 'X', 'Y', 'Z']]
  },
  hindi: {
    label: 'हिन्दी',
    lower: [['ौ', 'ै', 'ा', 'ी', 'ू', 'ब', 'ह', 'ग', 'द', 'ज', 'ड'], ['ो', 'े', '्', 'ि', 'ु', 'प', 'र', 'क', 'त', 'च', 'ट'], ['ं', 'म', 'न', 'व', 'ल', 'स', 'य', 'ृ', '़']],
    upper: [['औ', 'ऐ', 'आ', 'ई', 'ऊ', 'भ', 'ङ', 'घ', 'ध', 'झ', 'ढ'], ['ओ', 'ए', 'अ', 'इ', 'उ', 'फ', 'ऋ', 'ख', 'थ', 'छ', 'ठ'], ['ँ', 'ण', 'ञ', 'श', 'ष', 'ः', 'क्ष', 'त्र', 'ज्ञ']]
  }
}
const SYMBOLS = [['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'], ['@', '#', '₹', '&', '-', '+', '(', ')', '/'], ['*', '"', "'", ':', ';', '!', '?']]
const SYMBOLS2 = [['~', '`', '|', '•', '√', '%', '^', '°', '=', '_'], ['$', '€', '£', '{', '}', '[', ']', '<', '>'], ['\\', '©', '®', '™', '✓', '…', '·']]

export const THEMES: Record<KbTheme, { name: string; panel: string; key: string; special: string; accent: string; bar: string; chip: string; swatch: string }> = {
  light: { name: 'Light', panel: 'bg-[#e9edef] text-ink-900', key: 'bg-white text-ink-900 shadow-[0_1px_0_#c4ccd1] active:bg-ink-100', special: 'bg-[#cfd7dc] text-ink-800 active:bg-[#bcc6cc]', accent: 'bg-brand-500 text-white active:bg-brand-600', bar: 'text-ink-600', chip: 'bg-white/80 text-ink-700 ring-1 ring-black/5', swatch: 'bg-[#e9edef]' },
  dark: { name: 'Dark', panel: 'bg-[#1d2327] text-white', key: 'bg-[#3a4247] text-white shadow-[0_1px_0_#0e1113] active:bg-[#4a545a]', special: 'bg-[#2a3135] text-ink-100 active:bg-[#353d42]', accent: 'bg-brand-500 text-white active:bg-brand-600', bar: 'text-ink-300', chip: 'bg-white/10 text-ink-100 ring-1 ring-white/10', swatch: 'bg-[#1d2327]' },
  green: { name: 'BiteChez green', panel: 'bg-brand-900 text-white', key: 'bg-brand-700 text-white shadow-[0_1px_0_#05301c] active:bg-brand-600', special: 'bg-brand-800 text-brand-100 active:bg-brand-700', accent: 'bg-saffron-400 text-ink-900 active:bg-saffron-500', bar: 'text-brand-100', chip: 'bg-white/10 text-white ring-1 ring-white/10', swatch: 'bg-brand-800' },
  saffron: { name: 'Saffron', panel: 'bg-[#fff4e0] text-ink-900', key: 'bg-white text-ink-900 shadow-[0_1px_0_#efcf9a] active:bg-saffron-50', special: 'bg-[#ffe2ad] text-ink-800 active:bg-[#ffd58a]', accent: 'bg-saffron-500 text-white active:bg-saffron-600', bar: 'text-saffron-700', chip: 'bg-white text-ink-700 ring-1 ring-saffron-200', swatch: 'bg-[#ffe2ad]' },
  ocean: { name: 'Slate', panel: 'bg-[#dfe7ee] text-ink-900', key: 'bg-[#f7fafc] text-ink-900 shadow-[0_1px_0_#b8c6d3] active:bg-white', special: 'bg-[#c3d1dd] text-ink-800 active:bg-[#b2c3d1]', accent: 'bg-ink-800 text-white active:bg-ink-900', bar: 'text-ink-600', chip: 'bg-white/80 text-ink-700 ring-1 ring-black/5', swatch: 'bg-[#c3d1dd]' }
}
const KEY_H = { s: 'h-10 text-[15px]', m: 'h-12 text-lg', l: 'h-14 text-xl' }

// Presses a key on the page, the same as the real keyboard (the POS listens for F9 and F10).
const press = (key: string) => window.dispatchEvent(new KeyboardEvent('keydown', { key, code: key, bubbles: true, cancelable: true }))

const SHORTCUTS: { label: string; icon: ReactNode; go?: ScreenId; run?: () => void; hot?: string; only?: ScreenId }[] = [
  { label: 'Send KOT', icon: <Send size={18} />, run: () => press('F9'), hot: 'F9', only: 'pos' },
  { label: 'Pay', icon: <CreditCard size={18} />, run: () => press('F10'), hot: 'F10', only: 'pos' },
  { label: 'Dashboard', icon: <LayoutDashboard size={18} />, go: 'dashboard', hot: 'F1' },
  { label: 'POS', icon: <MonitorSmartphone size={18} />, go: 'pos', hot: 'F2' },
  { label: 'Tables', icon: <Armchair size={18} />, go: 'tables', hot: 'F3' },
  { label: 'Kitchen', icon: <ChefHat size={18} />, go: 'kitchen', hot: 'F4' },
  { label: 'Orders', icon: <ShoppingBag size={18} />, go: 'orders', hot: 'F5' },
  { label: 'Requests', icon: <BellRing size={18} />, go: 'requests', hot: 'F6' },
  { label: 'Customers', icon: <Users size={18} />, go: 'customers', hot: 'F7' },
  { label: 'Item menu', icon: <UtensilsCrossed size={18} />, go: 'menu', hot: 'F8' },
  { label: 'Printers', icon: <Printer size={18} />, go: 'printers', hot: 'Alt P' },
  { label: 'Search', icon: <Search size={18} />, run: () => usePos.getState().setPalette(true), hot: 'Ctrl K' },
  { label: 'Keyboard', icon: <Settings2 size={18} />, go: 'keyboard', hot: 'Alt K' },
  { label: 'Lock', icon: <Lock size={18} />, run: () => usePos.getState().lock(), hot: 'Ctrl L' }
]
export const HOTKEYS = SHORTCUTS.filter((s) => s.hot).map((s) => ({ label: s.only ? `${s.label} (on POS)` : s.label, hot: s.hot! }))

// ------------------------------------------------------------------ feedback

let ctx: AudioContext | null = null
function tick(s: Pick<KbSettings, 'sound' | 'vibrate'>) {
  if (s.vibrate) navigator.vibrate?.(6)
  if (!s.sound) return
  try {
    ctx ??= new AudioContext()
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = 'triangle'
    o.frequency.value = 1500
    g.gain.setValueAtTime(0.05, ctx.currentTime)
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.035)
    o.connect(g).connect(ctx.destination)
    o.start()
    o.stop(ctx.currentTime + 0.04)
  } catch {
    /* no audio */
  }
}

// ------------------------------------------------------------------ the panel (also used as the preview in settings)

export type KeyAction = { type: 'char'; v: string } | { type: 'back' } | { type: 'enter' } | { type: 'left' } | { type: 'right' } | { type: 'next' } | { type: 'clear' } | { type: 'hide' }

export function KeyboardPanel({ s, mode, onKey, preview, enterLabel, startPage = 'letters' }: { s: KbSettings; mode: Mode; onKey: (a: KeyAction) => void; preview?: boolean; enterLabel?: string; startPage?: Page }) {
  const [page, setPage] = useState<Page>(startPage)
  const [shift, setShift] = useState<'off' | 'once' | 'caps'>('off')
  const [layout, setLayout] = useState<KbLayout>(s.layout)
  const lastShift = useRef(0)
  const repeat = useRef<{ t?: ReturnType<typeof setTimeout>; i?: ReturnType<typeof setInterval> }>({})
  const t = THEMES[s.theme] ?? THEMES.light
  const screen = usePos((x) => x.screen)
  const kh = KEY_H[s.size] ?? KEY_H.m
  useEffect(() => setLayout(s.layout), [s.layout])
  useEffect(() => {
    // Stop a held key (backspace, cursor) wherever the finger is lifted.
    const stop = () => (clearTimeout(repeat.current.t), clearInterval(repeat.current.i))
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
    return () => (stop(), window.removeEventListener('pointerup', stop), window.removeEventListener('pointercancel', stop))
  }, [])

  const press = (a: KeyAction) => {
    tick(s)
    onKey(a)
    if (a.type === 'char' && shift === 'once') setShift('off')
  }
  // Every key keeps the focus in the text box: the press happens on pointer down, never as a click.
  const keyProps = (a: KeyAction | (() => void), opts: { repeat?: boolean } = {}) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault()
      if (typeof a === 'function') {
        tick(s)
        a()
        return
      }
      press(a)
      if (opts.repeat) {
        repeat.current.t = setTimeout(() => (repeat.current.i = setInterval(() => onKey(a), 60)), 420)
      }
    },
    onPointerUp: () => (clearTimeout(repeat.current.t), clearInterval(repeat.current.i)),
    onPointerLeave: () => (clearTimeout(repeat.current.t), clearInterval(repeat.current.i)),
    onMouseDown: (e: React.MouseEvent) => e.preventDefault()
  })
  const K = ({ children, a, className, flex = 1, kind = 'key', label, rep }: { children: ReactNode; a: KeyAction | (() => void); className?: string; flex?: number; kind?: 'key' | 'special' | 'accent'; label?: string; rep?: boolean }) => (
    <button type="button" tabIndex={-1} aria-label={label} style={{ flex }} className={cn('grid min-w-0 touch-manipulation place-items-center rounded-lg font-medium transition-[background-color,transform] duration-75 select-none active:scale-[0.96]', kh, t[kind], className)} {...keyProps(a, { repeat: rep })}>
      {children}
    </button>
  )
  const Row = ({ children, pad = 0 }: { children: ReactNode; pad?: number }) => <div className="flex gap-1.5" style={{ paddingInline: `${pad}%` }}>{children}</div>

  const onShift = () => {
    const now = Date.now()
    if (shift === 'off') setShift(now - lastShift.current < 350 ? 'caps' : 'once')
    else if (shift === 'once') setShift(now - lastShift.current < 350 ? 'caps' : 'off')
    else setShift('off')
    lastShift.current = now
  }
  const layouts: KbLayout[] = s.layout === 'hindi' ? ['hindi', 'qwerty'] : [s.layout, 'hindi']
  const enter = <K a={{ type: 'enter' }} kind="accent" flex={1.6} label="Enter">{enterLabel ? <span className="text-sm font-bold">{enterLabel}</span> : <CornerDownLeft size={20} />}</K>
  const back = <K a={{ type: 'back' }} kind="special" flex={1.4} label="Backspace" rep><Delete size={20} /></K>

  let body: ReactNode
  if (mode === 'number' || mode === 'tel') {
    const n = (v: string) => <K key={v} a={{ type: 'char', v }}>{v}</K>
    body = (
      <div className="mx-auto flex max-w-xl flex-col gap-1.5">
        <Row>{n('1')}{n('2')}{n('3')}{back}</Row>
        <Row>{n('4')}{n('5')}{n('6')}<K a={{ type: 'next' }} kind="special" flex={1.4} label="Next box"><ArrowRightToLine size={19} /></K></Row>
        <Row>{n('7')}{n('8')}{n('9')}<K a={{ type: 'clear' }} kind="special" flex={1.4} label="Clear"><span className="text-sm font-semibold">Clear</span></K></Row>
        <Row>{mode === 'tel' ? n('+') : n('.')}{n('0')}{n('00')}{enter}</Row>
      </div>
    )
  } else if (page === 'shortcuts') {
    body = (
      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 lg:grid-cols-6">
        {SHORTCUTS.filter((x) => !x.only || preview || x.only === screen).map((x) => (
          <button key={x.label} type="button" tabIndex={-1} className={cn('flex touch-manipulation items-center gap-2 rounded-lg px-3 text-left text-sm font-semibold active:scale-[0.97]', kh, t.key)}
            {...keyProps(() => {
              onKey({ type: 'hide' })
              if (preview) return
              if (x.go) usePos.getState().go(x.go)
              x.run?.()
            })}>
            {x.icon}<span className="min-w-0 flex-1 truncate">{x.label}</span>{x.hot && <span className="hidden text-[10px] opacity-50 md:inline">{x.hot}</span>}
          </button>
        ))}
        <K a={() => setPage('letters')} kind="special" className="col-span-full"><span className="text-sm font-semibold">Back to keys</span></K>
      </div>
    )
  } else {
    const rows = page === 'symbols' ? SYMBOLS : page === 'symbols2' ? SYMBOLS2 : shift !== 'off' ? LETTERS[layout].upper : LETTERS[layout].lower
    const ch = (v: string) => <K key={v} a={{ type: 'char', v }}>{v}</K>
    body = (
      <div className="flex flex-col gap-1.5">
        {mode === 'email' && page === 'letters' && <Row>{'1234567890'.split('').map(ch)}</Row>}
        <Row>{rows[0].map(ch)}</Row>
        <Row pad={rows[1].length < rows[0].length ? 4 : 0}>{rows[1].map(ch)}</Row>
        <Row>
          {page === 'letters' ? (
            <K a={onShift} kind={shift === 'off' ? 'special' : 'accent'} flex={1.4} label="Shift">{shift === 'caps' ? <ArrowBigUpDash size={20} /> : <ArrowBigUp size={20} fill={shift === 'once' ? 'currentColor' : 'none'} />}</K>
          ) : (
            <K a={() => setPage(page === 'symbols' ? 'symbols2' : 'symbols')} kind="special" flex={1.4}><span className="text-sm font-semibold">{page === 'symbols' ? '=\\<' : '?123'}</span></K>
          )}
          {rows[2].map(ch)}
          {back}
        </Row>
        <Row>
          <K a={() => setPage(page === 'letters' ? 'symbols' : 'letters')} kind="special" flex={1.4}><span className="text-sm font-semibold">{page === 'letters' ? '?123' : 'ABC'}</span></K>
          <K a={() => (setLayout(layout === layouts[0] ? layouts[1] : layouts[0]), setPage('letters'))} kind="special" label="Change language"><Globe size={19} /></K>
          {mode === 'email' ? <K a={{ type: 'char', v: '@' }} kind="special">@</K> : <K a={{ type: 'char', v: ',' }} kind="special">,</K>}
          <K a={{ type: 'char', v: ' ' }} flex={5}><span className="text-xs opacity-60">{LETTERS[layout].label}</span></K>
          {mode === 'email' ? <K a={{ type: 'char', v: '.com' }} kind="special"><span className="text-sm">.com</span></K> : <K a={{ type: 'char', v: '.' }} kind="special">.</K>}
          {enter}
        </Row>
      </div>
    )
  }

  const phrases = mode === 'email' ? ['@gmail.com', '@yahoo.com', '@outlook.com'] : mode === 'text' ? s.phrases : []
  return (
    <div className={cn('select-none', t.panel)}>
      {s.shortcuts && (
        <div className={cn('flex items-center gap-1 px-2 pt-2', t.bar)}>
          {mode === 'text' && (
            <button type="button" tabIndex={-1} aria-label="POS shortcuts" className={cn('grid size-9 shrink-0 place-items-center rounded-lg', page === 'shortcuts' ? t.accent : t.chip)} {...keyProps(() => setPage(page === 'shortcuts' ? 'letters' : 'shortcuts'))}>
              <Command size={17} />
            </button>
          )}
          <div className="no-scrollbar flex min-w-0 flex-1 gap-1 overflow-x-auto">
            {phrases.map((p) => (
              <button key={p} type="button" tabIndex={-1} className={cn('h-9 shrink-0 rounded-lg px-3 text-[13px] font-semibold whitespace-nowrap active:scale-[0.97]', t.chip)} {...keyProps({ type: 'char', v: mode === 'email' ? p : p + ' ' })}>
                {p}
              </button>
            ))}
          </div>
          <button type="button" tabIndex={-1} aria-label="Cursor left" className={cn('grid size-9 shrink-0 place-items-center rounded-lg', t.chip)} {...keyProps({ type: 'left' }, { repeat: true })}><ChevronLeft size={18} /></button>
          <button type="button" tabIndex={-1} aria-label="Cursor right" className={cn('grid size-9 shrink-0 place-items-center rounded-lg', t.chip)} {...keyProps({ type: 'right' }, { repeat: true })}><ChevronRight size={18} /></button>
          {mode !== 'number' && mode !== 'tel' && <button type="button" tabIndex={-1} aria-label="Clear" className={cn('grid size-9 shrink-0 place-items-center rounded-lg', t.chip)} {...keyProps({ type: 'clear' })}><X size={17} /></button>}
          <button type="button" tabIndex={-1} aria-label="Hide keyboard" className={cn('grid size-9 shrink-0 place-items-center rounded-lg', t.chip)} {...keyProps({ type: 'hide' })}><ChevronDown size={19} /></button>
        </div>
      )}
      <div className="p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        {body}
        {!s.shortcuts && (
          <div className="mt-1.5 flex justify-center">
            <button type="button" tabIndex={-1} aria-label="Hide keyboard" className={cn('flex h-7 items-center gap-1 rounded-lg px-3 text-xs', t.chip)} {...keyProps({ type: 'hide' })}><KeyboardIcon size={14} /><ChevronDown size={14} /></button>
          </div>
        )}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ typing into the focused box

type Field = HTMLInputElement | HTMLTextAreaElement
const TEXT_TYPES = new Set(['text', 'search', 'email', 'tel', 'number', 'password', 'url', ''])

export function eligible(el: Element | null): el is Field {
  if (!el) return false
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled && !el.closest('[data-no-osk]')
  if (!(el instanceof HTMLInputElement)) return false
  return TEXT_TYPES.has(el.type) && !el.readOnly && !el.disabled && !el.closest('[data-no-osk]')
}

function modeOf(el: Field, origMode: string | null, numpad: boolean): Mode {
  const t = el instanceof HTMLInputElement ? el.type : 'textarea'
  if (t === 'email') return 'email'
  if (!numpad) return 'text'
  if (t === 'tel' || origMode === 'tel') return 'tel'
  if (t === 'number' || origMode === 'numeric' || origMode === 'decimal') return 'number'
  return 'text'
}

const setValue = (el: Field, v: string) => {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, v)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}
const sel = (el: Field): [number, number] => {
  try {
    if (el.selectionStart != null) return [el.selectionStart, el.selectionEnd ?? el.selectionStart]
  } catch {
    /* number boxes have no selection */
  }
  return [el.value.length, el.value.length]
}
const caret = (el: Field, at: number) => {
  try {
    el.setSelectionRange(at, at)
  } catch {
    /* number boxes */
  }
}
// Number boxes cannot hold "12." while typing, so the keyboard keeps what was typed.
const pendingNumber = new WeakMap<Field, string>()

function apply(el: Field, a: KeyAction, autoCaps: boolean) {
  const isNum = el instanceof HTMLInputElement && el.type === 'number'
  const cur = isNum ? (pendingNumber.get(el) ?? el.value) : el.value
  const [s, e] = isNum ? [cur.length, cur.length] : sel(el)
  const write = (v: string, at: number) => {
    if (el.maxLength > 0 && v.length > el.maxLength) return
    if (isNum) {
      pendingNumber.set(el, v)
      if (v === '' || /^-?\d*\.?\d+$/.test(v) || /^\d+$/.test(v)) setValue(el, v)
      return
    }
    setValue(el, v)
    caret(el, at)
  }
  switch (a.type) {
    case 'char': {
      let v = a.v
      // Capital letter at the start of a name or note.
      if (autoCaps && v.length === 1 && /[a-z]/.test(v) && el instanceof HTMLInputElement && el.type === 'text' && (s === 0 || /[.!?]\s$/.test(cur.slice(0, s))) && !el.closest('[data-osk-lower]')) v = v.toUpperCase()
      if (isNum && !/^[\d.]+$/.test(v)) return
      if (isNum && v === '.' && cur.includes('.')) return
      write(cur.slice(0, s) + v + cur.slice(e), s + v.length)
      return
    }
    case 'back':
      if (s !== e) write(cur.slice(0, s) + cur.slice(e), s)
      else if (s > 0) {
        // Remove a whole emoji or Hindi conjunct piece, not half of it.
        const prev = Array.from(cur.slice(0, s))
        prev.pop()
        const head = prev.join('')
        write(head + cur.slice(e), head.length)
      }
      return
    case 'clear':
      write('', 0)
      return
    case 'left':
      caret(el, Math.max(0, s - 1))
      return
    case 'right':
      caret(el, Math.min(cur.length, e + 1))
      return
    case 'enter': {
      if (el instanceof HTMLTextAreaElement) return write(cur.slice(0, s) + '\n' + cur.slice(e), s + 1)
      const ev = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }
      const ok = el.dispatchEvent(new KeyboardEvent('keydown', ev))
      el.dispatchEvent(new KeyboardEvent('keyup', ev))
      if (ok && el.form) el.form.requestSubmit()
      return
    }
    case 'next': {
      const all = Array.from(document.querySelectorAll<HTMLElement>('input, textarea')).filter((x) => eligible(x) && x.offsetParent !== null)
      const i = all.indexOf(el)
      const nx = all[i + 1]
      if (nx) nx.focus()
      else el.blur()
      return
    }
  }
}

/** Mounted once in the app: watches focus and shows the keyboard for text boxes. */
export function OnScreenKeyboard() {
  const s = useKeyboard()
  const [el, setEl] = useState<Field | null>(null)
  const [mode, setMode] = useState<Mode>('text')
  const lastPointer = useRef<string>('mouse')
  const saved = useRef(new WeakMap<Field, string | null>())
  const [manual, setManual] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const settings = useRef(s)
  settings.current = s
  const lastField = useRef<Field | null>(null)
  const forceShow = useRef<(t: Field) => void>(() => {})

  useEffect(() => {
    const onPointer = (e: PointerEvent) => (lastPointer.current = e.pointerType || 'mouse')
    const show = (t: Field, force = false) => {
      const st = settings.current
      if (!st.enabled) return
      lastField.current = t
      if (!force && st.showOn === 'touch' && lastPointer.current !== 'touch' && lastPointer.current !== 'pen') return
      if (!saved.current.has(t)) saved.current.set(t, t.getAttribute('inputmode'))
      const orig = saved.current.get(t) ?? null
      setMode(modeOf(t, orig, st.numpad))
      // Our keyboard replaces the phone's own one.
      t.setAttribute('inputmode', 'none')
      setManual(false)
      setEl(t)
    }
    forceShow.current = (t) => show(t, true)
    const onFocus = (e: FocusEvent) => {
      const t = e.target as Element
      if (eligible(t)) show(t)
    }
    // A tap on a box that already has focus (after the keyboard was hidden) brings it back.
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element
      if (eligible(t) && document.activeElement === t) setTimeout(() => show(t), 0)
    }
    const onBlur = () => {
      setTimeout(() => {
        const a = document.activeElement
        if (!eligible(a)) setEl(null)
      }, 80)
    }
    const onKey = (e: KeyboardEvent) => {
      // A real keyboard is in use: get out of the way.
      if (e.isTrusted && e.key === 'Escape') setEl(null)
    }
    window.addEventListener('pointerdown', onPointer, true)
    document.addEventListener('pointerup', onDown, true)
    document.addEventListener('focusin', onFocus)
    document.addEventListener('focusout', onBlur)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onPointer, true)
      document.removeEventListener('pointerup', onDown, true)
      document.removeEventListener('focusin', onFocus)
      document.removeEventListener('focusout', onBlur)
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  // Give the box back its own input mode when the keyboard goes away or is switched off.
  useEffect(() => {
    if (el && s.enabled) return
    document.querySelectorAll('[inputmode="none"]').forEach((x) => {
      const f = x as Field
      if (!saved.current.has(f)) return
      const orig = saved.current.get(f)
      if (orig) f.setAttribute('inputmode', orig)
      else f.removeAttribute('inputmode')
      saved.current.delete(f)
    })
    if (!s.enabled) setEl(null)
  }, [el, s.enabled])

  // Lift the page above the keyboard and keep the box in view.
  useLayoutEffect(() => {
    const root = document.documentElement
    if (!el) {
      root.style.setProperty('--osk-h', manual ? `${panel.current?.offsetHeight ?? 0}px` : '0px')
      return
    }
    const h = panel.current?.offsetHeight ?? 0
    root.style.setProperty('--osk-h', `${h}px`)
    const r = el.getBoundingClientRect()
    if (r.bottom > window.innerHeight - h - 12) setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 60)
  }, [el, manual, mode, s.size, s.shortcuts])

  // The shortcuts page is shorter than the keys, so follow the panel's real height.
  useEffect(() => {
    const n = panel.current
    if ((!el && !manual) || !n || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => document.documentElement.style.setProperty('--osk-h', `${n.offsetHeight}px`))
    ro.observe(n)
    return () => ro.disconnect()
  }, [el, manual])

  const onKey = (a: KeyAction) => {
    if (!el) return
    if (a.type === 'hide') {
      setEl(null)
      setManual(false)
      return
    }
    apply(el, a, s.autoCaps)
  }
  const open = (!!el || manual) && s.enabled

  // The arrow at the bottom: opens the keyboard on the last box used, or the first box on screen.
  const openFromHandle = () => {
    const visible = (x: Element | null): x is Field => !!x && eligible(x) && x.isConnected && (x as HTMLElement).offsetParent !== null
    const last = lastField.current
    const t = visible(last) ? last : Array.from(document.querySelectorAll('main input, main textarea, [role=dialog] input')).find(visible)
    if (t) {
      t.focus({ preventScroll: true })
      forceShow.current(t)
    } else setManual(true)
  }
  const enterLabel = el instanceof HTMLInputElement && el.enterKeyHint ? { search: 'Search', go: 'Go', done: 'Done', next: 'Next', send: 'Send', enter: '' }[el.enterKeyHint] : undefined
  const t = THEMES[s.theme] ?? THEMES.light
  return (
    <AnimatePresence>
      {!open && s.enabled && s.handle && (
        <motion.button
          key="osk-handle"
          type="button"
          aria-label="Show keyboard"
          title="Show keyboard"
          initial={{ y: 40, opacity: 0, x: '-50%' }}
          animate={{ y: 0, opacity: 1, x: '-50%' }}
          exit={{ y: 40, opacity: 0, x: '-50%' }}
          transition={{ type: 'spring', stiffness: 520, damping: 40 }}
          whileTap={{ scale: 0.92 }}
          onPointerDown={(e) => e.preventDefault()}
          onMouseDown={(e) => e.preventDefault()}
          onClick={openFromHandle}
          className="fixed bottom-[calc(var(--bb-h)+0.35rem)] left-1/2 z-[55] flex h-8 items-center gap-1 rounded-full bg-white/95 px-3.5 text-ink-600 shadow-[0_4px_16px_rgba(0,0,0,0.14)] ring-1 ring-ink-200 backdrop-blur hover:text-brand-600 lg:bottom-0 lg:h-7 lg:rounded-b-none lg:rounded-t-xl lg:pb-0.5 lg:shadow-[0_-4px_14px_rgba(0,0,0,0.08)]"
        >
          <ChevronUp size={18} strokeWidth={2.5} />
          <KeyboardIcon size={15} />
        </motion.button>
      )}
      {open && (
        <motion.div
          ref={panel}
          data-osk
          key="osk"
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          exit={{ y: '100%' }}
          transition={{ type: 'spring', stiffness: 520, damping: 42, mass: 0.7 }}
          className="fixed inset-x-0 bottom-0 z-[60] shadow-[0_-8px_30px_rgba(0,0,0,0.12)]"
          onPointerDown={(e) => e.preventDefault()}
        >
          {s.handle && (
            <button
              type="button"
              aria-label="Hide keyboard"
              title="Hide keyboard"
              onPointerDown={(e) => (e.preventDefault(), onKey({ type: 'hide' }))}
              className={cn('absolute -top-7 left-1/2 flex h-7 -translate-x-1/2 items-center rounded-t-xl px-4 shadow-[0_-4px_10px_rgba(0,0,0,0.08)]', t.panel)}
            >
              <ChevronDown size={18} strokeWidth={2.5} />
            </button>
          )}
          <div className="mx-auto max-w-5xl overflow-hidden lg:rounded-t-2xl">
            <KeyboardPanel s={s} mode={mode} onKey={onKey} enterLabel={enterLabel} startPage={el ? 'letters' : 'shortcuts'} />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
