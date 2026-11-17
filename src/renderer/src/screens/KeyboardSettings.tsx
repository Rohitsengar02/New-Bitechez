import { useState } from 'react'
import { Keyboard, Palette, Command, Plus, X, RotateCcw, Hand, MousePointerClick, Type, Hash, Mail } from 'lucide-react'
import { Page, Segmented, Toggle, Button, SectionTitle, inputCls } from '@/components/ui'
import { KeyboardPanel, THEMES, HOTKEYS, type Mode, type KeyAction } from '@/components/OnScreenKeyboard'
import { useKeyboard, type KbLayout, type KbTheme, type KbSize } from '@/store/keyboard'
import { usePos } from '@/store/pos'
import { cn } from '@/lib/format'

function Row({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 py-3">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold">{title}</div>
        {desc && <div className="text-xs text-ink-400">{desc}</div>}
      </div>
      {children}
    </div>
  )
}

export default function KeyboardSettings() {
  const s = useKeyboard()
  const toast = usePos((x) => x.toast)
  const [mode, setMode] = useState<Mode>('text')
  const [typed, setTyped] = useState('')
  const [phrase, setPhrase] = useState('')

  // The preview types into its own line, so every key can be tried without a text box.
  const onPreview = (a: KeyAction) => {
    if (a.type === 'char') setTyped((t) => (t + a.v).slice(-60))
    else if (a.type === 'back') setTyped((t) => Array.from(t).slice(0, -1).join(''))
    else if (a.type === 'clear' || a.type === 'enter') setTyped('')
  }
  const addPhrase = () => {
    const p = phrase.trim()
    if (!p || s.phrases.includes(p)) return setPhrase('')
    s.set({ phrases: [...s.phrases, p] })
    setPhrase('')
  }

  return (
    <Page title="Keyboard">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="card p-4">
            <SectionTitle icon={<Keyboard size={18} />}>On-screen keyboard</SectionTitle>
            <div className="divide-y divide-ink-100">
              <Row title="Keyboard on this device" desc="Opens from the bottom when a text box is tapped"><Toggle on={s.enabled} onChange={(v) => s.set({ enabled: v })} label="Keyboard on" /></Row>
              <div className={cn('divide-y divide-ink-100 transition-opacity', !s.enabled && 'pointer-events-none opacity-40')}>
                <Row title="Show it" desc={s.showOn === 'always' ? 'On every tap or click in a text box' : 'Only when the screen is touched, not with a mouse'}>
                  <Segmented id="kb-show" size="sm" value={s.showOn} onChange={(v) => s.set({ showOn: v })} options={[
                    { value: 'always', label: <><MousePointerClick size={13} /> Always</> },
                    { value: 'touch', label: <><Hand size={13} /> Touch</> }
                  ]} />
                </Row>
                <Row title="Layout">
                  <Segmented<KbLayout> id="kb-layout" size="sm" value={s.layout} onChange={(v) => s.set({ layout: v })} options={[
                    { value: 'qwerty', label: 'QWERTY' },
                    { value: 'abc', label: 'ABC' },
                    { value: 'hindi', label: 'हिन्दी' }
                  ]} />
                </Row>
                <Row title="Key size">
                  <Segmented<KbSize> id="kb-size" size="sm" value={s.size} onChange={(v) => s.set({ size: v })} options={[
                    { value: 's', label: 'Small' },
                    { value: 'm', label: 'Medium' },
                    { value: 'l', label: 'Large' }
                  ]} />
                </Row>
                <Row title="Number pad" desc="For price, quantity and phone boxes"><Toggle on={s.numpad} onChange={(v) => s.set({ numpad: v })} label="Number pad" /></Row>
                <Row title="Arrow button" desc="Small arrow at the bottom centre to open or hide the keyboard"><Toggle on={s.handle} onChange={(v) => s.set({ handle: v })} label="Arrow button" /></Row>
                <Row title="Shortcut bar" desc="Quick notes, cursor keys and POS shortcuts above the keys"><Toggle on={s.shortcuts} onChange={(v) => s.set({ shortcuts: v })} label="Shortcut bar" /></Row>
                <Row title="Capital first letter" desc="For names and notes"><Toggle on={s.autoCaps} onChange={(v) => s.set({ autoCaps: v })} label="Auto capitals" /></Row>
                <Row title="Key sound"><Toggle on={s.sound} onChange={(v) => s.set({ sound: v })} label="Key sound" /></Row>
                <Row title="Vibrate on tap" desc="Phones and tablets that support it"><Toggle on={s.vibrate} onChange={(v) => s.set({ vibrate: v })} label="Vibrate" /></Row>
              </div>
            </div>
          </div>

          <div className="card p-4">
            <SectionTitle icon={<Palette size={18} />}>Theme</SectionTitle>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {(Object.keys(THEMES) as KbTheme[]).map((k) => (
                <button key={k} onClick={() => s.set({ theme: k })} className={cn('rounded-xl p-1.5 text-left ring-1 transition', s.theme === k ? 'ring-2 ring-brand-500' : 'ring-ink-100 hover:ring-ink-200')}>
                  <div className={cn('flex h-12 flex-col justify-end gap-1 rounded-lg p-1.5', THEMES[k].panel)}>
                    <div className="flex gap-1">{[0, 1, 2].map((i) => <span key={i} className={cn('h-3 flex-1 rounded-sm', THEMES[k].key)} />)}</div>
                    <div className="flex gap-1"><span className={cn('h-3 flex-1 rounded-sm', THEMES[k].special)} /><span className={cn('h-3 flex-[2] rounded-sm', THEMES[k].key)} /><span className={cn('h-3 flex-1 rounded-sm', THEMES[k].accent)} /></div>
                  </div>
                  <div className="mt-1 truncate text-center text-[11px] font-semibold text-ink-600">{THEMES[k].name}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="card p-4">
            <SectionTitle>Quick notes</SectionTitle>
            <p className="-mt-1 mb-3 text-xs text-ink-400">One tap adds these to an item note or any text box.</p>
            <div className="flex flex-wrap gap-1.5">
              {s.phrases.map((p) => (
                <span key={p} className="flex items-center gap-1 rounded-lg bg-ink-100 py-1 pr-1 pl-2.5 text-[13px] font-medium">
                  {p}
                  <button aria-label={`Remove ${p}`} onClick={() => s.set({ phrases: s.phrases.filter((x) => x !== p) })} className="grid size-5 place-items-center rounded text-ink-400 hover:bg-ink-200 hover:text-ink-700"><X size={13} /></button>
                </span>
              ))}
              {!s.phrases.length && <span className="text-xs text-ink-400">No quick notes yet.</span>}
            </div>
            <form className="mt-3 flex gap-2" onSubmit={(e) => (e.preventDefault(), addPhrase())}>
              <input value={phrase} onChange={(e) => setPhrase(e.target.value)} placeholder="Add a note, like Extra butter" maxLength={30} enterKeyHint="done" className={inputCls} />
              <Button type="submit" tone="soft" disabled={!phrase.trim()}><Plus size={16} /> Add</Button>
            </form>
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <div className="card overflow-hidden p-4">
            <SectionTitle right={
              <Segmented<Mode> id="kb-prev" size="sm" value={mode} onChange={setMode} options={[
                { value: 'text', label: <><Type size={13} /> Text</> },
                { value: 'number', label: <><Hash size={13} /> Numbers</> },
                { value: 'email', label: <><Mail size={13} /> Email</> }
              ]} />
            }>Preview</SectionTitle>
            <div className="mb-3 flex h-11 items-center rounded-xl bg-ink-50 px-3 text-sm ring-1 ring-ink-100">
              <span className="truncate">{typed}</span>
              <span className="ml-px h-5 w-0.5 animate-pulse bg-brand-500" />
              {!typed && <span className="ml-1 text-ink-300">Try the keys below</span>}
            </div>
            <div className="overflow-hidden rounded-xl ring-1 ring-ink-100">
              <KeyboardPanel key={`${s.layout}-${mode}`} s={s} mode={mode} onKey={onPreview} preview />
            </div>
            <div className="mt-4">
              <div className="mb-1 text-xs font-semibold text-ink-500">Try it in a real box</div>
              <input placeholder="Tap here to open the keyboard" className={inputCls} />
            </div>
          </div>

          <div className="card p-4">
            <SectionTitle icon={<Command size={18} />}>Shortcuts</SectionTitle>
            <p className="-mt-1 mb-3 text-xs text-ink-400">Work on a real keyboard too. On the on-screen keyboard, tap <Command size={12} className="inline" /> above the keys.</p>
            <div className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
              {[...HOTKEYS, { label: 'Hide the keyboard', hot: 'Esc' }].map((h) => (
                <div key={h.label} className="flex items-center justify-between border-b border-ink-100 py-2 text-sm">
                  <span>{h.label}</span>
                  <kbd className="rounded-md bg-ink-100 px-2 py-0.5 font-mono text-xs font-semibold text-ink-600 shadow-[0_1px_0_var(--color-ink-200)]">{h.hot}</kbd>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end">
            <Button tone="ghost" onClick={() => (s.reset(), toast({ title: "Keyboard settings reset", tone: "success" }))}><RotateCcw size={15} /> Reset to default</Button>
          </div>
        </div>
      </div>
    </Page>
  )
}
