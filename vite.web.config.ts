import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Runs the renderer on its own in a browser (for previews and the QR ordering page later).
export default defineConfig({
  root: resolve('src/renderer'),
  resolve: { alias: { '@': resolve('src/renderer/src') } },
  plugins: [react(), tailwindcss()],
  build: { outDir: resolve('out/web'), emptyOutDir: true },
  server: { port: 5173, host: true }
})
