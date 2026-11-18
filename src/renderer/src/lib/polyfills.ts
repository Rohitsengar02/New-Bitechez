// Fills in browser APIs that core-js does not cover, for old Android POS WebViews (Chrome 61-65,
// e.g. the Sunmi D2mini). Import this first in every entry so it runs before any other module.
// Each fill only installs itself when the browser has nothing of its own.

type Listener = (e: { type: string }) => void
const w = window as unknown as Record<string, unknown>

if (typeof w.AbortController === 'undefined') {
  class AbortSignalFill {
    aborted = false
    reason: unknown = undefined
    onabort: Listener | null = null
    private ls: Listener[] = []
    addEventListener(type: string, fn: Listener) {
      if (type === 'abort') this.ls.push(fn)
    }
    removeEventListener(type: string, fn: Listener) {
      if (type === 'abort') this.ls = this.ls.filter((l) => l !== fn)
    }
    dispatchEvent(e: { type: string }) {
      if (e.type !== 'abort') return true
      this.onabort?.(e)
      this.ls.slice().forEach((l) => l(e))
      return true
    }
    throwIfAborted() {
      if (this.aborted) throw this.reason
    }
  }
  class AbortControllerFill {
    signal = new AbortSignalFill()
    abort(reason?: unknown) {
      if (this.signal.aborted) return
      this.signal.aborted = true
      this.signal.reason = reason ?? Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' })
      this.signal.dispatchEvent({ type: 'abort' })
    }
  }
  w.AbortSignal = AbortSignalFill
  w.AbortController = AbortControllerFill
}

if (typeof w.ResizeObserver === 'undefined') {
  // Approximation: reports observed elements on window resize and shortly after they are observed.
  class ResizeObserverFill {
    private els = new Set<Element>()
    private on = () => this.fire()
    constructor(private cb: (entries: { target: Element; contentRect: DOMRectReadOnly }[], o: unknown) => void) {}
    private fire() {
      if (!this.els.size) return
      this.cb(Array.from(this.els).map((target) => ({ target, contentRect: target.getBoundingClientRect() })), this)
    }
    observe(el: Element) {
      if (!this.els.size) window.addEventListener('resize', this.on)
      this.els.add(el)
      setTimeout(this.on, 0)
    }
    unobserve(el: Element) {
      this.els.delete(el)
      if (!this.els.size) window.removeEventListener('resize', this.on)
    }
    disconnect() {
      this.els.clear()
      window.removeEventListener('resize', this.on)
    }
  }
  w.ResizeObserver = ResizeObserverFill
}

export {}
