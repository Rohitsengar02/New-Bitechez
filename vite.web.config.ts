import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import legacy from '@vitejs/plugin-legacy'
// @ts-expect-error plain JS build helper
import { legacyCssPlugin, legacyBrowsers } from './scripts/legacy-css.mjs'

// plugin-legacy checks for a modern browser by importing a `data:` module. The server's Content-Security-Policy
// does not allow `data:` scripts, so that check failed everywhere and every browser fell back to the slower
// legacy bundle. The same check written inline keeps the strict policy and gives the same result.
const GUARD = /import'data:text\/javascript,(?:"[^"]*";)?(if\(!import\.meta\.resolve\)throw Error\("import\.meta\.resolve not supported"\))';/g
const inlineLegacyGuard = (): Plugin => ({
  name: 'bz-inline-legacy-guard',
  enforce: 'post',
  generateBundle(_o, bundle) {
    for (const f of Object.values(bundle)) {
      if (f.type === 'chunk') f.code = f.code.replace(GUARD, '$1;')
      else if (f.fileName.endsWith('.html') && typeof f.source === 'string') f.source = f.source.replace(GUARD, '$1;')
    }
  }
})

// Runs the renderer on its own in a browser (for previews and the QR ordering page later).
// The web build is also the Android app, so it has to run on old Android POS terminals (Android 8, Chrome
// 61+ / old system WebView): JS is lowered and polyfilled for them and the CSS gets fallbacks.
export default defineConfig({
  root: resolve('src/renderer'),
  resolve: { alias: { '@': resolve('src/renderer/src') } },
  plugins: [
    react(),
    tailwindcss(),
    legacy({
      // Engines without ES modules (WebView < 61) load a separate SystemJS build with full polyfills.
      targets: ['chrome >= 49', 'android >= 49'],
      // ES-module engines from Chrome 61 get modern chunks lowered to their syntax plus the polyfills they use.
      modernTargets: legacyBrowsers,
      modernPolyfills: true
    }),
    legacyCssPlugin(),
    inlineLegacyGuard()
  ],
  // site.html is the restaurant website page (served for <slug>.bitechez.com and restaurants' own domains).
  build: { outDir: resolve('out/web'), emptyOutDir: true, cssTarget: ['chrome61'], rollupOptions: { input: { main: resolve('src/renderer/index.html'), site: resolve('src/renderer/site.html') } } },
  server: { port: 5173, host: true }
})
