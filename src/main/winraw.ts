import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'

// Raw printing through the operating system's print queue: our ESC/POS bytes go straight to an installed printer,
// without the driver turning them into a page. This is how most POS software prints to USB thermal printers:
// any printer with a Windows driver works, or Windows' own "Generic / Text Only" driver on a USB001 port.
// It is fast, sharp, and supports paper cut and the cash drawer.
//
// Windows: one long-lived PowerShell process holds a tiny winspool wrapper (OpenPrinter / StartDocPrinter "RAW" /
// WritePrinter), compiled once, and takes one JSON job per line. No native Node add-on, so Electron updates can't
// break it. macOS / Linux: CUPS `lp -o raw`.
//
// "Printed" here means the print queue accepted every byte. The queue cannot tell us about a paper jam afterwards;
// status() reports what Windows knows (offline, paper out, error) where the driver tells it.

const WORKER = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class BzRaw {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DOCINFO { public string pDocName; public string pOutputFile; public string pDataType; }
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool OpenPrinter(string name, out IntPtr h, IntPtr d);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool ClosePrinter(IntPtr h);
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)] static extern int StartDocPrinter(IntPtr h, int level, DOCINFO di);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool EndDocPrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool StartPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool EndPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool WritePrinter(IntPtr h, IntPtr buf, int len, out int written);
  public static string Send(string printer, string doc, byte[] data) {
    IntPtr h;
    if (!OpenPrinter(printer, out h, IntPtr.Zero)) return "open:" + Marshal.GetLastWin32Error();
    try {
      DOCINFO di = new DOCINFO(); di.pDocName = doc; di.pDataType = "RAW";
      if (StartDocPrinter(h, 1, di) == 0) return "startdoc:" + Marshal.GetLastWin32Error();
      try {
        if (!StartPagePrinter(h)) return "startpage:" + Marshal.GetLastWin32Error();
        IntPtr p = Marshal.AllocCoTaskMem(data.Length);
        try {
          Marshal.Copy(data, 0, p, data.Length);
          int w;
          if (!WritePrinter(h, p, data.Length, out w)) return "write:" + Marshal.GetLastWin32Error();
          if (w != data.Length) return "short:" + w + "/" + data.Length;
        } finally { Marshal.FreeCoTaskMem(p); EndPagePrinter(h); }
      } finally { EndDocPrinter(h); }
    } finally { ClosePrinter(h); }
    return "";
  }
}
"@
[Console]::Out.WriteLine('{"ready":true}'); [Console]::Out.Flush()
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($line -eq $null) { break }
  $res = @{ ok = $false }
  try {
    $req = $line | ConvertFrom-Json
    $res.id = $req.id
    if ($req.op -eq 'print') {
      $err = [BzRaw]::Send([string]$req.printer, [string]$req.doc, [Convert]::FromBase64String([string]$req.b64))
      if ($err -eq '') { $res.ok = $true } else { $res.error = $err }
    } elseif ($req.op -eq 'status') {
      $p = Get-CimInstance Win32_Printer | Where-Object { $_.Name -eq [string]$req.printer } | Select-Object -First 1
      if ($p) {
        $res.ok = $true
        $res.found = $true
        $res.offline = [bool]$p.WorkOffline
        $res.printerStatus = [int]$p.PrinterStatus
        $res.errorState = [int]$p.DetectedErrorState
        $res.port = [string]$p.PortName
        $res.jobs = @(Get-CimInstance Win32_PrintJob | Where-Object { $_.Name -like ([string]$req.printer + ',*') }).Count
      } else { $res.ok = $true; $res.found = $false }
    }
  } catch { $res.error = $_.Exception.Message }
  [Console]::Out.WriteLine(($res | ConvertTo-Json -Compress)); [Console]::Out.Flush()
}
`

type Res = { id?: number; ok: boolean; error?: string; found?: boolean; offline?: boolean; printerStatus?: number; errorState?: number; port?: string; jobs?: number }

let proc: ChildProcessWithoutNullStreams | null = null
let ready: Promise<void> | null = null
let seq = 0
const pending = new Map<number, { resolve: (r: Res) => void; timer: NodeJS.Timeout }>()

function start() {
  if (ready) return ready
  ready = new Promise<void>((resolve, reject) => {
    const enc = Buffer.from(WORKER, 'utf16le').toString('base64')
    const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', enc], { windowsHide: true })
    proc = p
    let buf = ''
    let up = false
    const fail = setTimeout(() => !up && (p.kill(), reject(new Error('The Windows print helper did not start'))), 30_000)
    p.stdout.setEncoding('utf8')
    p.stdout.on('data', (d: string) => {
      buf += d
      let i: number
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim()
        buf = buf.slice(i + 1)
        if (!line) continue
        try {
          const r = JSON.parse(line) as Res & { ready?: boolean }
          if (r.ready) {
            up = true
            clearTimeout(fail)
            resolve()
            continue
          }
          const w = r.id != null ? pending.get(r.id) : undefined
          if (w) {
            pending.delete(r.id!)
            clearTimeout(w.timer)
            w.resolve(r)
          }
        } catch {
          /* not one of ours */
        }
      }
    })
    p.on('exit', () => {
      clearTimeout(fail)
      proc = null
      ready = null
      for (const [id, w] of pending) {
        clearTimeout(w.timer)
        w.resolve({ id, ok: false, error: 'The Windows print helper stopped' })
      }
      pending.clear()
      if (!up) reject(new Error('The Windows print helper could not start'))
    })
    p.on('error', () => {})
  })
  return ready
}

async function ask(req: Record<string, unknown>, timeout = 20_000): Promise<Res> {
  await start()
  const id = ++seq
  return new Promise<Res>((resolve) => {
    const timer = setTimeout(() => {
      pending.delete(id)
      resolve({ id, ok: false, error: 'The print queue did not answer in time' })
      // A stuck helper is restarted on the next job.
      proc?.kill()
    }, timeout)
    pending.set(id, { resolve, timer })
    proc!.stdin.write(JSON.stringify({ ...req, id }) + '\n')
  })
}

const WIN_ERRORS: Record<string, string> = {
  '1801': 'Windows has no printer with this name. It may have been renamed or removed: scan again.',
  '5': 'Windows refused access to this printer.',
  '1722': 'The print spooler service is not running. Restart the computer or the "Print Spooler" service.',
  '1804': 'This printer does not take raw data. Use "Page" mode for it.',
  '6': 'The printer was disconnected.'
}
function plain(err: string) {
  const code = err.split(':')[1]
  return WIN_ERRORS[code ?? ''] ?? (err.startsWith('short:') ? 'The printer took only part of the receipt.' : `The print queue refused the job (${err}).`)
}

function lpRaw(printer: string, data: Buffer) {
  return new Promise<void>((resolve, reject) => {
    const p = spawn('lp', ['-d', printer, '-o', 'raw', '-t', 'BiteChez'], { stdio: ['pipe', 'ignore', 'pipe'] })
    let err = ''
    p.stderr.on('data', (d) => (err += d))
    p.on('error', () => reject(new Error('Raw printing needs CUPS (the lp command) on this computer')))
    p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(err.trim() || `lp exited with ${code}`))))
    p.stdin.end(data)
  })
}

export async function rawPrint(printer: string, data: Buffer, doc = 'BiteChez receipt') {
  if (process.platform !== 'win32') return lpRaw(printer, data)
  const r = await ask({ op: 'print', printer, doc, b64: data.toString('base64') })
  if (!r.ok) throw new Error(r.error ? (/^[a-z]+:\d+$|^short:/.test(r.error) ? plain(r.error) : r.error) : 'The print queue refused the job')
}

// Win32_Printer.DetectedErrorState values worth telling a cashier about.
const ERROR_STATE: Record<number, string> = { 4: 'Out of paper', 5: 'Paper is low', 7: 'No toner/ink', 8: 'Door or cover open', 9: 'Paper jam', 10: 'Printer is offline', 11: 'Printer needs attention', 12: 'Output tray full' }

export async function rawStatus(printer: string) {
  if (process.platform !== 'win32') return { found: true, problem: '' }
  const r = await ask({ op: 'status', printer }, 15_000)
  if (!r.ok) return { found: true, problem: '', error: r.error }
  if (!r.found) return { found: false, problem: 'Windows no longer lists this printer' }
  const problem = r.offline ? 'Windows shows this printer as offline' : ERROR_STATE[r.errorState ?? 0] ?? (r.printerStatus === 7 ? 'Printer is offline' : '')
  return { found: true, problem, jobs: r.jobs ?? 0, port: r.port }
}

export const stopRawHelper = () => proc?.kill()
