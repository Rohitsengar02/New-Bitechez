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

## Data, security and offline

- **Desktop:** state is saved in `bitechez.db` (SQLCipher AES-256) in the app's user-data folder. The key is random and protected by the OS keychain (Electron `safeStorage`). WAL mode keeps the file safe through power cuts.
- **Web / phone:** the same state is saved in the browser's storage, so a refresh keeps the cart, tables, bills and KOTs.
- **Outbox:** every KOT, bill, void, cancel and menu change is queued for cloud sync. The queue count shows in the header. (The cloud API is a later phase; nothing is lost while it isn't connected.)
- **Audit trail:** logins, discounts, approvals, voids, cancels, price changes, cash moves, prints and bills are logged with who and when, each entry hash-chained to the previous one (SHA-256 in SQLite on desktop). See More tools → Security & audit log.
- **Roles:** Owner, Manager, Cashier, Captain, Chef. Discounts above 10%, voids, cancels, menu edits and shift close need a manager PIN if the logged-in role can't do them.
- **Bill numbers:** per terminal and GST financial year, e.g. `T1/26-27/000123`, so two counters billing offline never clash. Set the terminal in More tools → Staff & roles.
- **Printing:** 80 mm bill (tax invoice with CGST/SGST) and KOT layouts. Desktop prints silently to the default printer; the browser shows the print dialog.

The native SQLite driver is rebuilt for Electron automatically after `npm install` (skipped on Vercel).
