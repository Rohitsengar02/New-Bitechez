import { api, apiBase, ApiError } from './api'
import { useAccount } from '@/store/account'

// Media: files go straight from this device to Cloudflare R2 through a signed upload address from the
// BiteChez server, then show up in the restaurant's media library. Menu photos are shrunk first.
// If R2 is not set up on the server, menu photos fall back to the server's own photo store.

export type LibFile = { id: string; name: string; mime: string; bytes: number; kind: string; folder: string; status: string; createdAt: string; url: string }
export type FileKind = 'image' | 'video' | 'pdf' | 'sheet' | 'doc' | 'xml' | 'audio' | 'installer'

/** Sends a file to R2 with progress. `admin` uses the BiteChez admin library (store photos, installers). */
export async function uploadFile(file: Blob, o: { name?: string; folder?: string; admin?: string; onProgress?: (pct: number) => void; signal?: AbortSignal } = {}): Promise<LibFile> {
  const token = o.admin ?? useAccount.getState().account?.token
  if (!token) throw new Error('Sign in to upload files.')
  const base = o.admin ? '/api/admin/files' : '/api/files'
  const name = o.name ?? (file instanceof File ? file.name : 'file')
  const start = await api<{ id: string; uploadUrl: string; headers: Record<string, string>; url: string }>('POST', `${base}/upload`, {
    token, body: { name, mime: file.type, size: file.size, folder: o.folder ?? '' }
  })
  await new Promise<void>((res, rej) => {
    const x = new XMLHttpRequest()
    x.open('PUT', start.uploadUrl)
    for (const [k, v] of Object.entries(start.headers ?? {})) if (k.toLowerCase() !== 'host') x.setRequestHeader(k, v)
    x.upload.onprogress = (e) => e.lengthComputable && o.onProgress?.(Math.round((e.loaded / e.total) * 100))
    x.onload = () => (x.status >= 200 && x.status < 300 ? res() : rej(new Error(`Upload failed (${x.status}). Try again.`)))
    x.onerror = () => rej(new Error('Upload failed. Check the internet connection and try again.'))
    x.onabort = () => rej(new Error('Upload cancelled'))
    o.signal?.addEventListener('abort', () => x.abort())
    x.send(file)
  })
  return api<LibFile>('POST', `${base}/${start.id}/complete`, { token, body: {} })
}

export const fileSrc = (f: { url: string }) => mediaSrc(f.url)!

export const fmtBytes = (n: number) =>
  n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`

/** A data: URL as a Blob, without fetch (the site's security policy does not allow fetching data: URLs). */
export function dataUrlToBlob(d: string): Blob {
  const [head, body] = d.split(',', 2)
  const mime = /data:([^;,]+)/.exec(head)?.[1] ?? 'application/octet-stream'
  const bin = atob(body ?? '')
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type: mime })
}

/** Resizes a photo to at most `max` px on its longer side and returns a WebP (or JPEG) data URL. */
export async function shrinkImage(file: Blob, max = 800, quality = 0.82): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image()
      i.onload = () => res(i)
      i.onerror = () => rej(new Error('This file is not a photo we can read. Use a JPG, PNG or WebP.'))
      i.src = url
    })
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
    const w = Math.max(1, Math.round(img.naturalWidth * scale))
    const h = Math.max(1, Math.round(img.naturalHeight * scale))
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(img, 0, 0, w, h)
    const webp = c.toDataURL('image/webp', quality)
    return webp.startsWith('data:image/webp') ? webp : c.toDataURL('image/jpeg', quality)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Uploads a menu photo and returns the address to save on the item. */
export async function uploadMenuPhoto(file: Blob): Promise<string> {
  if (file.size > 15 * 1024 * 1024) throw new Error('This photo is larger than 15 MB. Pick a smaller one.')
  const data = await shrinkImage(file)
  const a = useAccount.getState().account
  if (!a) return data // live demo: keep it on this device
  try {
    const blob = dataUrlToBlob(data)
    const base = file instanceof File ? file.name.replace(/\.[^.]+$/, '') : 'menu-photo'
    const f = await uploadFile(blob, { name: `${base}.${blob.type === 'image/webp' ? 'webp' : 'jpg'}`, folder: 'Menu' })
    return f.url.startsWith('/api/') ? apiBase() + f.url : f.url
  } catch (e) {
    if (!(e instanceof ApiError && e.code === 'storage_off')) throw e
  }
  const r = await api<{ url: string }>('POST', '/api/media', { token: a.token, body: { data }, timeoutMs: 60_000 })
  return apiBase() ? apiBase() + r.url : r.url
}

/** Address to show a saved photo from, on the web, the desktop app and guest QR pages. */
export function mediaSrc(src?: string) {
  if (!src) return undefined
  if (src.startsWith('/api/')) return apiBase() + src
  return src
}

/** Copies a photo from a web link (or a photo kept on a device) into this restaurant's storage and returns the new address.
 *  The BiteChez server downloads the link, because the browser is not allowed to fetch other sites. */
export async function copyPhotoFromLink(src: string, signal?: AbortSignal): Promise<string> {
  const a = useAccount.getState().account
  if (!a) throw new Error('Sign in to copy photos.')
  let blob: Blob
  if (src.startsWith('data:')) blob = dataUrlToBlob(src)
  else {
    let r: Response
    try {
      r = await fetch(`${apiBase()}/api/menu/photo-from-link`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${a.token}` }, body: JSON.stringify({ url: src }), signal })
    } catch {
      throw new Error('Could not reach BiteChez servers.')
    }
    if (!r.ok) {
      const d = await r.json().catch(() => null)
      throw new ApiError(r.status, d?.error ?? 'error', d?.message ?? `Photo could not be copied (${r.status})`)
    }
    blob = await r.blob()
  }
  return uploadMenuPhoto(blob)
}
