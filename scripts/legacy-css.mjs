// Makes the web build's CSS work on older Chrome and Android WebView, such as the Chrome 104-107 and
// older system WebViews found on Android 8 POS terminals (Sunmi D2mini and similar).
//
// Tailwind v4 writes CSS for Chrome 111+. On older engines whole parts of it are dropped:
//   - 100dvh (Chrome 108+): the POS body is 0px tall, so only the top bar shows
//   - @layer (Chrome 99+), :is()/:where() (88+), padding-inline/inset (87+), (width >= 40rem) (104+)
//   - translate/scale/rotate as separate properties (104+): modals and sheets lose their centring
// This runs once on the finished CSS files. Every fallback is written so modern browsers render exactly
// as before (layers keep their order through specificity, fallbacks sit before the modern value, and
// transform fallbacks only apply where the browser lacks the separate properties).
import postcss from 'postcss'
import presetEnv from 'postcss-preset-env'

export const legacyBrowsers = ['chrome >= 61', 'android >= 61']

// height: 100dvh  ->  height: 100vh; height: 100dvh  (and svh/lvh, and cqw/cqh which old engines lack)
const viewportFallback = () => ({
  postcssPlugin: 'bitechez-viewport-fallback',
  Declaration(decl) {
    if (decl.prop.startsWith('--') || decl.__bcDone) return
    if (!/\d(dvh|svh|lvh|dvw|svw|lvw|cqw|cqh|cqi|cqb)\b/.test(decl.value)) return
    const fb = decl.value.replace(/(\d)(?:d|s|l)v([hw])\b/g, '$1v$2').replace(/(\d)cq[wi]\b/g, '$1vw').replace(/(\d)cq[hb]\b/g, '$1vh')
    decl.__bcDone = true
    if (fb !== decl.value) decl.cloneBefore({ value: fb, __bcDone: true })
  }
})

// Tailwind v4 moves things with `translate:`, `scale:` and `rotate:`. Old engines ignore those, so each such
// rule also stores its values in non-inheriting variables, and browsers without `translate` build a
// `transform` from them. Several of these classes on one element still combine, as they do natively.
const splitTop = (v) => {
  const out = []
  let depth = 0
  let cur = ''
  for (const ch of v.trim()) {
    if (ch === '(') depth++
    if (ch === ')') depth--
    if (/\s/.test(ch) && depth === 0) {
      if (cur) out.push(cur)
      cur = ''
    } else cur += ch
  }
  if (cur) out.push(cur)
  return out
}

const transformFallback = () => ({
  postcssPlugin: 'bitechez-transform-fallback',
  Once(root) {
    const selectors = new Set()
    root.walkRules((rule) => {
      if (rule.parent?.type === 'atrule' && /keyframes/i.test(rule.parent.name)) return
      let hit = false
      rule.each((d) => {
        if (d.type !== 'decl') return
        if (d.prop === 'translate' && d.value !== 'none') {
          const [x, y = '0'] = splitTop(d.value)
          d.cloneBefore({ prop: '--bc-tx', value: x })
          d.cloneBefore({ prop: '--bc-ty', value: y })
          hit = true
        } else if (d.prop === 'scale' && d.value !== 'none') {
          const [x, y = x] = splitTop(d.value)
          d.cloneBefore({ prop: '--bc-sx', value: x })
          d.cloneBefore({ prop: '--bc-sy', value: y })
          hit = true
        } else if (d.prop === 'rotate' && d.value !== 'none' && splitTop(d.value).length === 1) {
          d.cloneBefore({ prop: '--bc-r', value: d.value })
          hit = true
        }
      })
      if (hit) selectors.add(rule.selector)
    })
    if (!selectors.size) return
    for (const name of ['tx', 'ty', 'r', 'sx', 'sy']) root.append(postcss.atRule({ name: 'property', params: `--bc-${name}`, nodes: [postcss.decl({ prop: 'syntax', value: "'*'" }), postcss.decl({ prop: 'inherits', value: 'false' })] }))
    const fb = postcss.atRule({ name: 'supports', params: 'not (translate: 0)' })
    fb.append(postcss.rule({ selector: [...selectors].join(','), nodes: [postcss.decl({ prop: 'transform', value: 'translate(var(--bc-tx, 0), var(--bc-ty, 0)) rotate(var(--bc-r, 0deg)) scale(var(--bc-sx, 1), var(--bc-sy, 1))' })] }))
    root.append(fb)
  }
})

const processor = postcss([
  viewportFallback(),
  transformFallback(),
  presetEnv({
    browsers: legacyBrowsers,
    stage: 2,
    // Only CSS-only fallbacks; the ones that need a script on the page stay off.
    features: {
      'focus-visible-pseudo-class': false,
      'focus-within-pseudo-class': false,
      'has-pseudo-class': false,
      'blank-pseudo-class': false,
      'prefers-color-scheme-query': false,
      'custom-properties': false,
      'font-variant-property': false,
      'cascade-layers': true,
      'is-pseudo-class': { onComplexSelector: 'warning' },
      'logical-properties-and-values': { inlineDirection: 'left-to-right' },
      'media-query-ranges': true
    }
  })
])

// :where() (Chrome 88+) holds Tailwind's space-x/space-y/divide rules. Engines without it (they also lack
// `inset`, Chrome 87) get a copy of each such rule with :where() unwrapped.
const unwrapWhere = (sel) => {
  let out = ''
  let i = 0
  while (i < sel.length) {
    if (sel.startsWith(':where(', i)) {
      let depth = 1
      let j = i + 7
      while (j < sel.length && depth) {
        if (sel[j] === '(') depth++
        else if (sel[j] === ')') depth--
        j++
      }
      const inner = sel.slice(i + 7, j - 1)
      if (inner.includes(',')) return null
      out += inner
      i = j
    } else out += sel[i++]
  }
  return out
}

const whereFallback = () => ({
  postcssPlugin: 'bitechez-where-fallback',
  Once(root) {
    const copies = []
    root.walkRules((rule) => {
      if (!rule.selector.includes(':where(')) return
      if (rule.parent?.type === 'atrule' && /keyframes/i.test(rule.parent.name)) return
      const sels = rule.selectors.map(unwrapWhere)
      if (sels.some((s) => s === null || s.includes(':where('))) return
      copies.push([rule, sels])
    })
    for (const [rule, sels] of copies) {
      const wrap = postcss.atRule({ name: 'supports', params: 'not (inset: 0)' })
      wrap.append(rule.clone({ selectors: sels }))
      rule.after(wrap)
    }
  }
})

const processor2 = postcss([whereFallback()])

// The layer polyfill ranks rules per file. Declaring Tailwind's full layer order at the top of every file
// gives unlayered rules in lazily loaded files (landing page, restaurant sites) the same rank as in main.css,
// so they still beat Tailwind utilities, as real layers do.
const layerOrder = '@layer properties, theme, base, components, utilities;'

export async function legacyCss(css, from) {
  const res = await processor.process(layerOrder + css, { from, to: from })
  return (await processor2.process(res.css, { from, to: from })).css
}

// Vite plugin: rewrites every emitted .css file after the build.
export function legacyCssPlugin() {
  return {
    name: 'bitechez-legacy-css',
    apply: 'build',
    enforce: 'post',
    async generateBundle(_, bundle) {
      for (const f of Object.values(bundle)) {
        if (f.type === 'asset' && f.fileName.endsWith('.css')) f.source = await legacyCss(String(f.source), f.fileName)
      }
    }
  }
}
