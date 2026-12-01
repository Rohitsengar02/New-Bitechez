import { Monitor, Smartphone, BookOpen, PlayCircle, FileDown, Link2, type LucideIcon } from 'lucide-react'

// Download resources set by the BiteChez team in Admin (desktop app, Android app, documentation and any
// extra items). Restaurants see them in More tools › Download resources and in Contact & help.

export type DlLink = { url: string; version: string; note: string }
export type DlKind = 'desktop' | 'android' | 'docs' | 'video' | 'file' | 'link'
export type DlExtra = { id: string; title: string; kind: DlKind; url: string; note: string }
export type Downloads = { desktop: DlLink; android: DlLink; docs: DlLink; extra: DlExtra[]; updatedAt: string | null }

const empty: DlLink = { url: '', version: '', note: '' }
/** Fills fields an older server does not send yet. */
export const normDownloads = (d: Partial<Downloads> | null | undefined): Downloads => ({
  desktop: { ...empty, ...d?.desktop },
  android: { ...empty, ...d?.android },
  docs: { ...empty, ...d?.docs },
  extra: Array.isArray(d?.extra) ? d!.extra : [],
  updatedAt: d?.updatedAt ?? null
})

export const kinds: Record<DlKind, { label: string; icon: LucideIcon }> = {
  desktop: { label: 'Desktop app', icon: Monitor },
  android: { label: 'Android app', icon: Smartphone },
  docs: { label: 'Documentation', icon: BookOpen },
  video: { label: 'Video', icon: PlayCircle },
  file: { label: 'File', icon: FileDown },
  link: { label: 'Link', icon: Link2 }
}

/** The fixed three first, then the extra items, leaving out anything without a link. */
export function resourceList(d: Downloads) {
  const fixed = [
    { id: 'desktop', kind: 'desktop' as DlKind, title: 'Windows desktop app', ...d.desktop },
    { id: 'android', kind: 'android' as DlKind, title: 'Android app', ...d.android },
    { id: 'docs', kind: 'docs' as DlKind, title: 'Documentation & user guide', ...d.docs }
  ]
  return [...fixed, ...d.extra.map((x) => ({ ...x, version: '' }))].filter((x) => x.url)
}

/** "Google Drive", "Google Drive folder", "YouTube" or the site's name, shown under each link. */
export function hostLabel(url: string) {
  try {
    const u = new URL(url)
    const h = u.hostname.replace(/^www\./, '')
    if (h === 'drive.google.com' || h === 'drive.usercontent.google.com') return u.pathname.includes('/folders/') ? 'Google Drive folder' : 'Google Drive'
    if (h === 'docs.google.com') return 'Google Docs'
    if (h === 'youtube.com' || h === 'youtu.be' || h === 'm.youtube.com') return 'YouTube'
    if (h === 'github.com') return 'GitHub'
    return h
  } catch {
    return ''
  }
}
