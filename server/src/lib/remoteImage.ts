import http from 'node:http'
import https from 'node:https'
import { lookup as dnsLookup, type LookupAddress } from 'node:dns'
import { BlockList, isIP } from 'node:net'

// Downloads a photo from a link on the internet for the menu importer, so dish photos from another POS,
// Zomato or Google Drive can be copied into the restaurant's own storage. Only public addresses are
// reached: every address a name resolves to is checked at connect time (so DNS rebinding cannot slip
// through), redirects are checked again, and size and time are capped.

const MAX_BYTES = 12 * 1024 * 1024
const TIMEOUT_MS = 15_000
const MAX_REDIRECTS = 3

const blocked = new BlockList()
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]
] as const) blocked.addSubnet(net, bits, 'ipv4')
for (const [net, bits] of [['::', 128], ['::1', 128], ['64:ff9b::', 96], ['100::', 64], ['2001:db8::', 32], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const)
  blocked.addSubnet(net, bits, 'ipv6')

/** True for loopback, private, link-local, carrier NAT, documentation, multicast and reserved addresses. */
export function isBlockedIp(ip: string): boolean {
  const v = isIP(ip)
  if (v === 4) return blocked.check(ip, 'ipv4')
  if (v === 6) {
    const low = ip.toLowerCase()
    // IPv4 written inside IPv6 (::ffff:10.0.0.1 or ::ffff:a00:1)
    const mapped = low.match(/^::ffff:(?:0:)?(\d+\.\d+\.\d+\.\d+)$/)?.[1]
    if (mapped) return blocked.check(mapped, 'ipv4')
    const hex = low.match(/^::ffff:(?:0:)?([0-9a-f]{1,4}):([0-9a-f]{1,4})$/)
    if (hex) {
      const a = parseInt(hex[1], 16), b = parseInt(hex[2], 16)
      return blocked.check(`${a >> 8}.${a & 255}.${b >> 8}.${b & 255}`, 'ipv4')
    }
    return blocked.check(ip, 'ipv6')
  }
  return true
}

export class RemoteImageError extends Error {}

/** A DNS lookup for http(s).request that refuses names pointing at private or local addresses. */
function safeLookup(host: string, opts: object, cb: (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void) {
  dnsLookup(host, { ...opts, all: true }, (err, list) => {
    if (err) return cb(err, '')
    const addrs = list as LookupAddress[]
    if (!addrs.length || addrs.some((a) => isBlockedIp(a.address))) return cb(Object.assign(new Error('blocked address'), { code: 'EBLOCKED' }), '')
    if ((opts as { all?: boolean }).all) return cb(null, addrs)
    cb(null, addrs[0].address, addrs[0].family)
  })
}

const IMAGE = /^image\/(jpeg|png|webp|gif|avif|bmp)$/

/** Checks the first bytes, so an HTML page served as image/jpeg is refused. */
export function sniffImage(buf: Buffer): string | null {
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg'
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png'
  if (buf.length > 6 && /^GIF8[79]a$/.test(buf.toString('ascii', 0, 6))) return 'image/gif'
  if (buf.length > 12 && buf.toString('ascii', 4, 8) === 'ftyp' && /^avi[fs]$/.test(buf.toString('ascii', 8, 12))) return 'image/avif'
  if (buf.length > 2 && buf[0] === 0x42 && buf[1] === 0x4d) return 'image/bmp'
  return null
}

/** Turns share links into direct file links: Google Drive "file/d/<id>/view" and Dropbox "?dl=0". */
export function directLink(raw: string): string {
  const u = new URL(raw)
  const drive = u.hostname === 'drive.google.com' && (u.pathname.match(/\/file\/d\/([\w-]{10,})/)?.[1] ?? u.searchParams.get('id'))
  if (drive) return `https://drive.google.com/uc?export=download&id=${drive}`
  if (/(^|\.)dropbox\.com$/.test(u.hostname) && u.searchParams.has('dl')) (u.searchParams.set('dl', '1'), (u.hostname = 'www.dropbox.com'))
  return u.toString()
}

function getOnce(url: URL, signal: AbortSignal): Promise<{ redirect?: string; mime?: string; body?: Buffer }> {
  return new Promise((resolve, reject) => {
    const mod = url.protocol === 'https:' ? https : http
    const req = mod.get(url, {
      lookup: safeLookup as never,
      signal,
      headers: { 'User-Agent': 'BiteChez-MenuImport/1.0', Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8' }
    }, (res) => {
      const code = res.statusCode ?? 0
      if (code >= 300 && code < 400 && res.headers.location) {
        res.resume()
        return resolve({ redirect: new URL(res.headers.location, url).toString() })
      }
      if (code < 200 || code >= 300) {
        res.resume()
        return reject(new RemoteImageError(`The photo link answered ${code}.`))
      }
      const len = Number(res.headers['content-length'] ?? 0)
      if (len > MAX_BYTES) {
        res.destroy()
        return reject(new RemoteImageError('This photo is larger than 12 MB.'))
      }
      const chunks: Buffer[] = []
      let size = 0
      res.on('data', (c: Buffer) => {
        size += c.length
        if (size > MAX_BYTES) {
          res.destroy()
          reject(new RemoteImageError('This photo is larger than 12 MB.'))
        } else chunks.push(c)
      })
      res.on('end', () => resolve({ mime: String(res.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase(), body: Buffer.concat(chunks) }))
      res.on('error', reject)
    })
    req.on('error', (e: NodeJS.ErrnoException) =>
      reject(e.code === 'EBLOCKED' ? new RemoteImageError('This link points to a private address.') : e.name === 'AbortError' ? new RemoteImageError('The photo link took too long to answer.') : new RemoteImageError('Could not reach the photo link.'))
    )
  })
}

/** Downloads one image from a public http(s) link. Throws RemoteImageError with a readable message. */
export async function fetchRemoteImage(raw: string): Promise<{ mime: string; body: Buffer }> {
  let url: URL
  try {
    url = new URL(directLink(raw))
  } catch {
    throw new RemoteImageError('This is not a web link.')
  }
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new RemoteImageError('Only http and https links can be used.')
      if (url.username || url.password) throw new RemoteImageError('Links with a password in them cannot be used.')
      if (url.port && !['80', '443', '8080', '8443'].includes(url.port)) throw new RemoteImageError('This link uses a port that is not allowed.')
      if (isIP(url.hostname.replace(/^\[|\]$/g, '')) && isBlockedIp(url.hostname.replace(/^\[|\]$/g, ''))) throw new RemoteImageError('This link points to a private address.')
      const r = await getOnce(url, ctrl.signal)
      if (r.redirect) {
        url = new URL(r.redirect)
        continue
      }
      const body = r.body!
      const mime = sniffImage(body)
      if (!mime || (r.mime && !IMAGE.test(r.mime) && !/^(application\/octet-stream|binary\/octet-stream)$/.test(r.mime)))
        throw new RemoteImageError('This link is not a photo (JPG, PNG, WebP, GIF or AVIF).')
      return { mime, body }
    }
    throw new RemoteImageError('The photo link redirects too many times.')
  } finally {
    clearTimeout(timer)
  }
}
