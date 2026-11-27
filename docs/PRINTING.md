# BiteChez printing

How BiteChez prints bills, KOTs and refund slips on the desktop app, in a browser and in the Android app. It covers
what is supported, how to set each printer up, what each platform needs, and what has and has not been tested.

## How it works

Every platform builds the receipt the same way. `src/renderer/src/lib/escpos.ts` lays the bill or KOT out as a
character grid, then turns it into ESC/POS bytes (text mode), a raster image (image mode: logo, Hindi, exact look),
or an HTML page (installed printers used as a page, and the print dialog). Only the last step differs, which is how
the bytes reach the printer.

```
Bill / KOT / refund ──► print queue (saved) ──► sendDoc ──► path for this printer
                          retries, dedupe,                  desktop: COM, LAN 9100, Windows queue (raw or page), WebUSB/BLE
                          print log                         browser: print bridge to the desktop app, WebUSB/BLE, print dialog
                                                            Android: BzPrinter plugin (built-in, Bluetooth SPP, USB, LAN)
```

### Reliability rules

- **Billing and printing are separate.** Saving or settling a bill never waits on a printer. Printing is a job in
  the print queue (`lib/printQueue.ts`), kept across restarts.
- **"Printed" only means the printer path said so.** A job is marked printed only when its path reports success:
  the socket closed cleanly, the COM write finished, Windows accepted every byte, or Sunmi answered "printed".
  Anything else is marked failed, with a plain reason the cashier can act on.
- **Retries.** A failed job is tried again after 1.5 s, 4 s and 10 s (installed page printers get 2 tries; test
  pages, the cash drawer and the print dialog get 1). Every 30 seconds the app checks printers that have recent
  failed jobs, and reprints once the printer is back (a LAN printer that answers, a COM printer that reports in, a
  Sunmi or iMin printer whose paper is back).
- **No double prints.** The same bill on the same printer prints once per day unless someone asks for a reprint.
  A second tap on a print button within 4 seconds is ignored. A job that was printing when the app closed is not
  printed again on its own (it might have printed): it shows in the print log with a Retry button and a warning.
- **Print log.** Printers > Print log shows every job, failed ones first, with Retry. Orders show "Bill printed
  09:18" or "KOT failed on Kitchen printer".

### Restaurant workflow

| Slip | When | Notes |
|---|---|---|
| Tax invoice | When paid, if "Print the bill when paid" is on; or from the order | Reprints say DUPLICATE COPY |
| Pre-bill | From the order before payment | |
| KOT | When the order is sent to the kitchen, if "Auto KOT" is on | Split by station |
| Beverage / bar KOT | Same | Items go to the printer that takes their station |
| Refund receipt | Orders > Refund on a paid order | Needs a reason and manager approval |
| Test page | Printers > Test print | Shows the connection and characters per line |

Each printer has its own list of stations (Main, Tandoor, Beverage, Bar, Dessert). An item prints on every printer
that takes its station. Items from a station no printer takes go to every KOT printer, so nothing is lost. Menu
import sets the station for drink categories (tea, coffee, juice → Beverage; beer, wine, cocktails → Bar).

## Supported printers by platform

✅ tested on that platform, 🧪 tested with a virtual printer or a stand-in, ⚠️ built but not yet tested on the real
device.

### Desktop app (Windows, macOS)

| Printer | Path | Status |
|---|---|---|
| Network printer (Wi-Fi or LAN) | Raw ESC/POS to port 9100. Scan finds printers on the local subnet | 🧪 virtual printer |
| Built-in or cable printer on a COM port | Raw ESC/POS through the serial port, with status query | ✅ shipped in 1.0.2 |
| Bluetooth printer paired in Windows | Shows as a COM port ("Standard Serial over Bluetooth link") | ⚠️ |
| USB printer with a Windows driver | **Installed (raw)**: ESC/POS straight through the Windows print queue (winspool RAW) | 🧪 real Windows runner, virtual printer |
| Any installed printer (office, A4) | **Installed (page)**: the receipt printed as a page through the driver | ✅ |
| USB printer without a driver | WebUSB | ⚠️ |
| Bluetooth LE printer | Web Bluetooth | ⚠️ |
| macOS / Linux installed printer | CUPS `lp -o raw` | ⚠️ |

### Browser (Chrome, Edge)

Browsers cannot open network sockets, COM ports or the Windows print queue. BiteChez does not pretend they can.

| Printer | Path | Status |
|---|---|---|
| Anything the desktop app can reach | **Silent printing** through the desktop app's print bridge on the same computer | 🧪 end to end with a virtual printer |
| USB printer without a driver | WebUSB (Chrome, Edge) | ⚠️ |
| Bluetooth LE printer | Web Bluetooth (Chrome, Edge) | ⚠️ |
| Any printer | The browser print dialog | ✅ |

### Android app

| Printer | Path | Status |
|---|---|---|
| Sunmi built-in (V2, V2s, V2 Pro, D2mini, T2…) | Sunmi printer library 1.0.24, transaction mode, paper and cover status | ⚠️ |
| iMin built-in (D1, D4, M2, Swift…) | iMin printer SDK (SDK 2 on Android 12+, SDK 1 on older), status | ⚠️ |
| iPos-family built-in (some Telpo, Centerm, iPos terminals) | Their system print service, text only | ⚠️ |
| Bluetooth Classic printer (most portable 58 mm printers) | SPP after pairing in Android settings | ⚠️ |
| USB printer | Android USB host, bulk transfer | ⚠️ |
| Network printer | Raw ESC/POS to port 9100 | ⚠️ |
| Telpo models without the iPos service, PAX | Not supported yet (needs the maker's own SDK) | — |

The Android app's screens and print routing were tested in a browser with a stand-in for the plugin, and the
network path sent a real test page to a virtual printer. The Java plugin compiles in CI. None of the Android
printer paths have been run on a real terminal yet.

## Setup

### Network printer

1. Print the printer's self-test page (hold the feed button while turning it on) to see its IP address.
2. In your router, give the printer a fixed IP so it is found at the same address every day.
3. Desktop app: Printers > Scan for printers, then Add. Android: Add by IP. Browser: connect the desktop app first
   (below), then Find printers.

### USB printer on Windows

1. Install the printer's own driver. If it has none, add it in Windows with the **Generic / Text Only** driver on
   its USB port (USB001).
2. Printers > Scan. Receipt printers are offered as **Installed (raw)**: fast, sharp, paper cut and cash drawer.
3. If a printer prints garbage in raw mode, open its settings and switch "Send to this printer as" to **Page**.

### COM port printer

Printers > Built-in / COM, pick the port and the baud rate (usually 9600 or 115200). Only one program can use a COM
port: close other POS software first.

### Silent printing from a browser

1. Install the BiteChez desktop app on the same computer, open Printers and turn on **Print bridge**.
2. Press **Pair a browser**. A 6-digit code shows for 5 minutes.
3. In the browser, open Printers, type the code under Silent printing and press Pair.
4. Press **Find printers** and add the printers the desktop app can reach. They print with no dialog.

The bridge listens on this computer only (127.0.0.1:17777), answers only BiteChez web pages, and needs the pairing
token on every request. Paired browsers can be removed from the desktop app.

### Android terminal

- **Built-in printer:** added on first start on Sunmi, iMin and iPos-family terminals. If you remove it, add it
  again from Printers > Built-in.
- **Bluetooth:** pair the printer in Android settings first (PIN is often 0000 or 1234), then Printers > Bluetooth
  and Add. Android asks once for "Nearby devices".
- **USB:** connect with a USB OTG cable, Printers > USB, Add, and allow BiteChez when Android asks.
- **Network:** Printers > Add by IP.

### Paper width and characters per line

Pick 58 mm or 80 mm in the printer's settings. Characters per line are set automatically (32 or 48 in the normal
font). If the ruler line on the test page wraps or stops short, change "Characters per line" until it fills the
paper.

## Permissions

| Platform | Permission | Why |
|---|---|---|
| Android | `BLUETOOTH_CONNECT`, `BLUETOOTH_SCAN` (Android 12+, never used for location) | Bluetooth printers |
| Android | `BLUETOOTH`, `BLUETOOTH_ADMIN` (Android 11 and older) | Bluetooth printers |
| Android | USB device permission (asked per printer) | USB printers |
| Android | `<queries>` for the Sunmi, iMin and iPos services | Binding to built-in printers on Android 11+ |
| Desktop | None beyond the app itself | The raw print helper runs as the signed-in user |
| Browser | Chrome's local network access prompt, the first time | Reaching the desktop app's bridge on 127.0.0.1 |

## Dependencies and licences

The request named eight Flutter packages. BiteChez is Electron + React + Capacitor, not Flutter, so none of them can
be installed. They were studied for their printer protocols, and these parts were used:

| Source | Licence | Used for |
|---|---|---|
| `com.sunmi:printerlibrary:1.0.24` (Maven Central) | Apache-2.0 | Sunmi built-in printers |
| iMin printer SDK 2 (`com.github.iminsoftware:IminPrinterLibrary`, JitPack) and SDK 1 jar (from the `imin_printer` repo) | BSD-3-Clause (repo) | iMin built-in printers |
| iPos printer service AIDL (from `api_pos_printer`) | MIT | iPos-family built-in printers |
| `esc_pos_utils_plus`, `flutter_esc_pos_network_universal`, `thermal_printer_flutter`, `flutter_thermal_printer`, `pos_printer` | MIT / BSD | Reference for ESC/POS commands and Bluetooth/USB/LAN transport. BiteChez's own `escpos.ts` and plugin implement these |
| `telpo_flutter_sdk` | — | Studied; Telpo's own SDK is not public, so only Telpo models with the iPos service work |
| `serialport` (Node) | MIT | COM port printers on desktop |

No native Node add-on is used for the Windows queue: a small PowerShell helper calls winspool directly, so Electron
updates cannot break it.

## Known limits

- **No real printer hardware has been tested in this round.** Desktop raw printing was checked on a real Windows
  machine with a virtual printer; everything else was checked with virtual printers and stand-ins.
- Windows reports paper-out and offline only if the printer's driver tells it. Generic / Text Only never does, so
  for those printers "printed" means Windows accepted the job.
- Bluetooth Classic printers do not report paper status. Network printers report only whether they answer.
- iPos-family built-in printers get text only: no logo, no image mode, no paper cut.
- PAX built-in printers and Telpo models without the iPos service need the maker's SDK, which is not included.
- The browser can only print silently through the desktop app on the same computer. A phone browser cannot.
- Web Bluetooth only reaches Bluetooth LE printers. Bluetooth Classic printers need the desktop app (paired in
  Windows) or the Android app.

## Code map

| File | What it does |
|---|---|
| `src/renderer/src/lib/printing.ts` | Printer settings, paths, `printBill`, `printKots`, the 30 s recovery loop |
| `src/renderer/src/lib/printQueue.ts` | Saved job queue, retries, dedupe, restart recovery |
| `src/renderer/src/lib/kotRouting.ts` | Splits KOTs by station across printers |
| `src/renderer/src/lib/escpos.ts` | Layout, ESC/POS, raster image and page output |
| `src/renderer/src/lib/printBridge.ts`, `src/main/printBridge.ts` | Browser side and desktop side of the print bridge |
| `src/renderer/src/lib/nativePrinter.ts` | Web side of the Android plugin |
| `src/main/winraw.ts` | Windows print queue (raw) helper |
| `android/app/src/main/java/com/bitechez/pos/printer/` | Android plugin: Sunmi, iMin, iPos, Bluetooth, USB, LAN |
| `tests/print.test.ts` | `npm run test:print`: queue, dedupe, routing, refund slip, bridge |
| `.github/workflows/printer-selftest.yml` | Windows raw printing self-test on a real Windows runner |
