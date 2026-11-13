# BiteChez POS

Offline-first restaurant POS for the counter, kitchen and owner. Electron + React 19 + TypeScript + Tailwind v4 + Motion + Zustand.

## Run it

```bash
npm install
npm run dev        # desktop app (Electron) with hot reload
npm run web        # same UI in a browser at http://localhost:5173 (good for phone testing on your Wi-Fi)
npm run build      # production bundles
npm run dist:win   # Windows installer (electron-builder)
```

Demo staff PIN: **1234** (click your name in the header to lock and switch staff).

## Deploy the web version on Vercel

`vercel.json` is included. Import this repo at vercel.com/new and click Deploy; no settings to change.
It skips the Electron binary download, builds the renderer with `npm run web:build`, and serves `out/web`.

## Screens

Dashboard · POS billing · Tables · Kitchen OS · Orders (unified queue) · Table requests · Customers & loyalty · Item menu · Printers · Shifts · More tools.

Every screen works from desktop down to phone width. On phones and tablets the top tabs become a bottom bar (Home, POS, Tables, Kitchen, More) and side panels become slide-over drawers.

## Keyboard

`F1`–`F8` switch screens · `Ctrl K` command palette · `/` focus item search · `Enter` add first match · `F9` send KOT · `F10` pay.

## Layout

```
src/main        Electron main process (warm window, hardened webPreferences)
src/preload     Whitelisted bridge to the renderer
src/renderer    React app: components/, screens/, store/, data/ (demo seed)
```

Data currently lives in an in-memory store seeded with demo data. The local encrypted SQLite database and sync outbox replace it next (see build plan).
