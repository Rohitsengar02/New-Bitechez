import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import legacy from '@vitejs/plugin-legacy'
// @ts-expect-error plain JS build helper
import { legacyCssPlugin, legacyBrowsers } from './scripts/legacy-css.mjs'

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
    legacyCssPlugin()
  ],
  // site.html is the restaurant website page (served for <slug>.bitechez.com and restaurants' own domains).
  build: { outDir: resolve('out/web'), emptyOutDir: true, cssTarget: ['chrome61'], rollupOptions: { input: { main: resolve('src/renderer/index.html'), site: resolve('src/renderer/site.html') } } },
  server: { port: 5173, host: true }
})
