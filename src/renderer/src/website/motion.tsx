import { Fragment, useLayoutEffect, useEffect, type RefObject, type ElementType, type ReactNode } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from 'lenis'

// Scroll animations for restaurant websites, driven by GSAP and ScrollTrigger, with Lenis smooth scrolling.
// Sections only mark what should move with data attributes, so every template shares one engine:
//   data-a="up"       rises and fades in when it scrolls into view
//   data-a="stagger"  its children come in one after another
//   data-a="scale"    grows in softly
//   data-a="img"      a picture uncovers from the bottom while it settles
//   data-a="words"    a heading whose words slide up (render it with <Words>)
//   data-a="parallax" drifts slower than the page (data-speed, default 1)
//   data-a="count"    a number that counts up (data-to, data-dec)
//   data-a="intro"    its children play in on page load, without waiting for scroll
//   data-h="magnet"   desktop only: leans towards the mouse
//   data-h="tilt"     desktop only: tilts in 3D under the mouse
// Content is visible without JavaScript; the engine sets the start state just before the first paint.

gsap.registerPlugin(ScrollTrigger)

export type MotionLevel = 'off' | 'subtle' | 'rich'

/** Phones and POS terminals with little memory get the light version, and people who ask for less motion get none. */
export function effectiveLevel(level: MotionLevel): MotionLevel {
  if (typeof window === 'undefined' || level === 'off') return 'off'
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return 'off'
  const nav = navigator as Navigator & { deviceMemory?: number }
  const weak = (nav.deviceMemory !== undefined && nav.deviceMemory <= 2) || (nav.hardwareConcurrency !== undefined && nav.hardwareConcurrency <= 4 && /Android/i.test(nav.userAgent))
  return weak && level === 'rich' ? 'subtle' : level
}
export const finePointer = () => typeof window !== 'undefined' && !!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches

/** A heading split into words, so the engine can slide each word up. Keeps the plain text for screen readers. */
export function Words({ text, as: Tag = 'span', className, style }: { text: string; as?: ElementType; className?: string; style?: React.CSSProperties }) {
  const words = text.split(/\s+/).filter(Boolean)
  return (
    <Tag className={className} style={style} data-a="words" aria-label={text}>
      {words.map((w, i) => (
        <Fragment key={i}>
          <span aria-hidden className="bz-w"><span>{w}</span></span>
          {i < words.length - 1 ? ' ' : null}
        </Fragment>
      ))}
    </Tag>
  )
}

let lenis: Lenis | null = null
/** Smooth scroll to the top or to an element, through Lenis when it is running. */
export function scrollToTarget(target: number | HTMLElement, opts: { offset?: number; immediate?: boolean; scroller?: HTMLElement | null } = {}) {
  const off = opts.offset ?? -72
  if (opts.scroller) {
    const top = typeof target === 'number' ? target : target.getBoundingClientRect().top - opts.scroller.getBoundingClientRect().top + opts.scroller.scrollTop + off
    opts.scroller.scrollTo({ top, behavior: opts.immediate ? 'auto' : 'smooth' })
    return
  }
  if (lenis) return lenis.scrollTo(target, { offset: typeof target === 'number' ? 0 : off, immediate: opts.immediate, duration: 1.1 })
  const top = typeof target === 'number' ? target : target.getBoundingClientRect().top + window.scrollY + off
  window.scrollTo({ top, behavior: opts.immediate ? 'auto' : 'smooth' })
}
/** Stops the page scrolling while a sheet or dialog is open. */
export function lockScroll(on: boolean) {
  if (!lenis) return
  if (on) lenis.stop()
  else lenis.start()
}

/** Lenis on the real page (never inside the editor preview). */
export function useSmoothScroll(enabled: boolean) {
  useEffect(() => {
    if (!enabled || effectiveLevel('rich') !== 'rich') return
    const l = new Lenis({ duration: 1.05, easing: (t) => 1 - Math.pow(1 - t, 3.2), wheelMultiplier: 0.95, anchors: false })
    lenis = l
    l.on('scroll', ScrollTrigger.update)
    const tick = (t: number) => l.raf(t * 1000)
    gsap.ticker.add(tick)
    gsap.ticker.lagSmoothing(0)
    return () => {
      gsap.ticker.remove(tick)
      l.destroy()
      if (lenis === l) lenis = null
    }
  }, [enabled])
}

/**
 * Runs the animations for everything marked inside `root`. `runKey` changes when the page or template changes,
 * which sets everything up again; edits to text in the editor do not replay the page.
 */
export function useSiteMotion(root: RefObject<HTMLElement | null>, opts: { level: MotionLevel; scroller?: HTMLElement | null; runKey: string }) {
  const { scroller, runKey } = opts
  const level = effectiveLevel(opts.level)
  useLayoutEffect(() => {
    const el = root.current
    if (!el || level === 'off') return
    const rich = level === 'rich'
    const dist = rich ? 46 : 22
    const st = (trigger: Element, start = 'top 88%') => ({ trigger, start, once: true, ...(scroller ? { scroller } : {}) })
    const ctx = gsap.context(() => {
      el.querySelectorAll<HTMLElement>('[data-a="intro"]').forEach((box) => {
        gsap.from(box.children, { y: dist, autoAlpha: 0, duration: rich ? 1 : 0.7, stagger: 0.09, ease: 'power3.out', delay: 0.05, clearProps: 'transform,opacity,visibility' })
      })
      el.querySelectorAll<HTMLElement>('[data-a="up"]').forEach((x) => {
        gsap.from(x, { y: dist, autoAlpha: 0, duration: 0.9, ease: 'power3.out', scrollTrigger: st(x), clearProps: 'transform,opacity,visibility' })
      })
      el.querySelectorAll<HTMLElement>('[data-a="scale"]').forEach((x) => {
        gsap.from(x, { scale: 0.92, autoAlpha: 0, duration: 1, ease: 'power3.out', scrollTrigger: st(x), clearProps: 'transform,opacity,visibility' })
      })
      el.querySelectorAll<HTMLElement>('[data-a="stagger"]').forEach((x) => {
        const kids = Array.from(x.children)
        if (!kids.length) return
        gsap.from(kids, { y: dist * 0.8, autoAlpha: 0, duration: 0.8, ease: 'power3.out', stagger: { each: rich ? 0.08 : 0.05, from: 'start' }, scrollTrigger: st(x, 'top 90%'), clearProps: 'transform,opacity,visibility' })
      })
      el.querySelectorAll<HTMLElement>('[data-a="words"]').forEach((x) => {
        const words = x.querySelectorAll('.bz-w > span')
        if (!words.length) return
        gsap.from(words, { yPercent: 110, rotate: rich ? 4 : 0, duration: rich ? 1 : 0.7, ease: 'power4.out', stagger: 0.05, scrollTrigger: st(x, 'top 92%'), clearProps: 'transform' })
      })
      el.querySelectorAll<HTMLElement>('[data-a="img"]').forEach((x) => {
        const inner = x.querySelector('img, [data-inner]')
        const tl = gsap.timeline({ scrollTrigger: st(x, 'top 90%') })
        tl.fromTo(x, { clipPath: 'inset(100% 0% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: rich ? 1.2 : 0.8, ease: 'power4.inOut', clearProps: 'clipPath' })
        if (inner && rich) tl.from(inner, { scale: 1.25, duration: 1.5, ease: 'power3.out', clearProps: 'transform' }, 0)
      })
      el.querySelectorAll<HTMLElement>('[data-a="count"]').forEach((x) => {
        const to = Number(x.dataset.to)
        if (!Number.isFinite(to)) return
        const dec = Number(x.dataset.dec ?? 0)
        const suffix = x.dataset.suffix ?? ''
        const o = { v: 0 }
        gsap.to(o, { v: to, duration: 1.6, ease: 'power2.out', scrollTrigger: st(x, 'top 95%'), onUpdate: () => (x.textContent = o.v.toLocaleString('en-IN', { minimumFractionDigits: dec, maximumFractionDigits: dec }) + suffix) })
      })
      if (rich) {
        el.querySelectorAll<HTMLElement>('[data-a="parallax"]').forEach((x) => {
          const sp = Number(x.dataset.speed ?? 1)
          gsap.fromTo(x, { yPercent: -8 * sp }, { yPercent: 8 * sp, ease: 'none', scrollTrigger: { trigger: x.parentElement ?? x, start: 'top bottom', end: 'bottom top', scrub: true, ...(scroller ? { scroller } : {}) } })
        })
      }
    }, el)

    // Desktop-only hover effects: magnetic buttons and tilting cards.
    const offs: (() => void)[] = []
    if (finePointer()) {
      el.querySelectorAll<HTMLElement>('[data-h="magnet"]').forEach((x) => {
        const mx = gsap.quickTo(x, 'x', { duration: 0.5, ease: 'power3.out' })
        const my = gsap.quickTo(x, 'y', { duration: 0.5, ease: 'power3.out' })
        const move = (e: PointerEvent) => {
          const r = x.getBoundingClientRect()
          mx((e.clientX - r.left - r.width / 2) * 0.25)
          my((e.clientY - r.top - r.height / 2) * 0.35)
        }
        const leave = () => (mx(0), my(0))
        x.addEventListener('pointermove', move)
        x.addEventListener('pointerleave', leave)
        offs.push(() => (x.removeEventListener('pointermove', move), x.removeEventListener('pointerleave', leave)))
      })
      if (rich)
        el.querySelectorAll<HTMLElement>('[data-h="tilt"]').forEach((x) => {
          gsap.set(x, { transformPerspective: 900 })
          const rx = gsap.quickTo(x, 'rotationX', { duration: 0.6, ease: 'power3.out' })
          const ry = gsap.quickTo(x, 'rotationY', { duration: 0.6, ease: 'power3.out' })
          const move = (e: PointerEvent) => {
            const r = x.getBoundingClientRect()
            ry(((e.clientX - r.left) / r.width - 0.5) * 8)
            rx(-((e.clientY - r.top) / r.height - 0.5) * 8)
          }
          const leave = () => (rx(0), ry(0))
          x.addEventListener('pointermove', move)
          x.addEventListener('pointerleave', leave)
          offs.push(() => (x.removeEventListener('pointermove', move), x.removeEventListener('pointerleave', leave), gsap.set(x, { clearProps: 'transform' })))
        })
    }

    // Pictures and fonts change the page height after load; keep trigger points right.
    let t = setTimeout(() => ScrollTrigger.refresh(), 400)
    let lastH = el.offsetHeight
    const ro = new ResizeObserver(() => {
      if (Math.abs(el.offsetHeight - lastH) < 40) return
      lastH = el.offsetHeight
      clearTimeout(t)
      t = setTimeout(() => ScrollTrigger.refresh(), 250)
    })
    ro.observe(el)
    return () => {
      clearTimeout(t)
      ro.disconnect()
      offs.forEach((f) => f())
      ctx.revert()
    }
  }, [root, level, scroller, runKey])
}

/** Wraps children so a block can be marked without an extra component. */
export function A({ a, as: Tag = 'div', className, style, children, ...rest }: { a: string; as?: ElementType; className?: string; style?: React.CSSProperties; children?: ReactNode } & Record<string, unknown>) {
  return (
    <Tag data-a={a} className={className} style={style} {...rest}>
      {children}
    </Tag>
  )
}
