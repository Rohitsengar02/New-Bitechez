// Rebuilds the native SQLite driver for Electron after `npm install`.
// Skipped on Vercel / CI web builds, which only need the browser bundle.
const { execSync } = require('node:child_process')
if (process.env.VERCEL || process.env.ELECTRON_SKIP_BINARY_DOWNLOAD || process.env.SKIP_NATIVE_REBUILD) {
  console.log('[bitechez] skipping native rebuild (web build)')
} else {
  try {
    execSync('npx electron-builder install-app-deps', { stdio: 'inherit' })
  } catch {
    console.warn('[bitechez] native rebuild failed; run `npx electron-builder install-app-deps` manually before `npm run dev`')
  }
}
