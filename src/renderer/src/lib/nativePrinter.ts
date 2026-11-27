import { isNative } from './platform'

// Printing in the BiteChez Android app, through the app's own BzPrinter plugin
// (android/app/src/main/java/com/bitechez/pos/printer). The web code builds the receipt bytes as everywhere else;
// the plugin delivers them to the terminal's built-in printer (Sunmi, iMin, iPos-family), a paired Bluetooth printer,
// a USB printer or a network printer. A print resolves only when that path reports success.

export type NativeTarget =
  | { kind: 'builtin'; vendor: string }
  | { kind: 'bluetooth'; address: string }
  | { kind: 'usb'; vendorId: number; productId: number }
  | { kind: 'lan'; host: string; port: number }

export interface NativeBuiltin { vendor: string; name: string; detail: string }
export interface NativeDetect { device: { manufacturer: string; brand: string; model: string; sdk: number }; builtin: NativeBuiltin[]; note?: string }
export interface NativeBt { address: string; name: string; likelyPrinter: boolean }
export interface NativeUsb { vendorId: number; productId: number; deviceName: string; name: string; printerClass: boolean; permission: boolean }

interface BzPrinterPlugin {
  detect(): Promise<NativeDetect>
  listBluetooth(): Promise<{ devices: NativeBt[] }>
  listUsb(): Promise<{ devices: NativeUsb[] }>
  print(o: { target: NativeTarget; b64: string; text?: string }): Promise<{ ok: boolean }>
  status(o: { target: NativeTarget }): Promise<{ known: boolean; problem: string }>
  requestUsb(o: { vendorId: number; productId: number }): Promise<{ ok: boolean }>
}

type CapGlobal = { registerPlugin?: <T>(name: string) => T; Plugins?: Record<string, unknown> }

let plugin: BzPrinterPlugin | null = null
/** The native plugin, or null outside the Android app (or in an older app build without it). */
export function nativePrinter(): BzPrinterPlugin | null {
  if (!isNative) return null
  if (plugin) return plugin
  const cap = (window as unknown as { Capacitor?: CapGlobal }).Capacitor
  plugin = (cap?.registerPlugin?.<BzPrinterPlugin>('BzPrinter') ?? (cap?.Plugins?.BzPrinter as BzPrinterPlugin | undefined)) ?? null
  return plugin
}

const need = () => {
  const p = nativePrinter()
  if (!p) throw new Error('This printer works in the BiteChez Android app')
  return p
}

/** Capacitor wraps native rejections; keep only the sentence the plugin wrote. */
const plain = (e: unknown) => new Error((e instanceof Error ? e.message : String(e)).replace(/^Error: /, ''))

export async function nativePrint(target: NativeTarget, b64: string, text?: string) {
  try {
    await need().print({ target, b64, text })
  } catch (e) {
    throw plain(e)
  }
}

export async function nativeStatus(target: NativeTarget) {
  const p = nativePrinter()
  if (!p) return { known: false, problem: '' }
  return p.status({ target }).catch(() => ({ known: false, problem: '' }))
}

export const nativeDetect = () => need().detect()
export const nativeBluetooth = async () => {
  try {
    return (await need().listBluetooth()).devices
  } catch (e) {
    throw plain(e)
  }
}
export const nativeUsb = async () => (await need().listUsb()).devices
export async function nativeUsbPermission(vendorId: number, productId: number) {
  try {
    await need().requestUsb({ vendorId, productId })
  } catch (e) {
    throw plain(e)
  }
}
