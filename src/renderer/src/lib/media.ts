import { api, apiBase } from './api'
import { useAccount } from '@/store/account'

// Menu photos: shrunk on this device, then stored on the BiteChez server (or kept inline in the offline demo).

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
  const r = await api<{ url: string }>('POST', '/api/media', { token: a.token, body: { data }, timeoutMs: 60_000 })
  return apiBase() ? apiBase() + r.url : r.url
}

/** Address to show a saved photo from, on the web, the desktop app and guest QR pages. */
export function mediaSrc(src?: string) {
  if (!src) return undefined
  if (src.startsWith('/api/')) return apiBase() + src
  return src
}
