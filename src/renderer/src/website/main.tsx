import '@/lib/polyfills'
import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'motion/react'
import './site.css'
import SiteView from './SiteView'
import { type SiteData, themeVars } from './types'

// Entry of a restaurant website. The server puts the site's data in the page (fast first paint, good for
// Google); without it (local preview) it is fetched from the API by host or by /s/<slug>.

function readEmbedded(): SiteData | null {
  try {
    const el = document.getElementById('site-data')
    return el?.textContent ? (JSON.parse(el.textContent) as SiteData) : null
  } catch {
    return null
  }
}

function ComingSoon({ data }: { data: SiteData | null }) {
  const name = data?.config.name || data?.restaurant.name || 'This restaurant'
  const vars = data ? (themeVars(data.config.theme) as React.CSSProperties) : undefined
  return (
    <div className="bz-root grid min-h-dvh place-items-center p-6 text-center" style={vars}>
      <div className="max-w-md">
        {data?.config.logo && <img src={data.config.logo} alt="" className="mx-auto mb-5 size-20 rounded-2xl object-cover" />}
        <h1 className="bz-h text-4xl font-semibold">{name}</h1>
        <p className="bz-muted mt-3">{data ? 'Our new website is coming soon. Please check back shortly.' : 'This website could not be found.'}</p>
      </div>
    </div>
  )
}

function Root() {
  const [data, setData] = useState<SiteData | null | undefined>(readEmbedded)
  useEffect(() => {
    if (data !== undefined && data !== null) return
    const slug = location.pathname.match(/^\/s\/([a-z0-9-]+)/)?.[1] ?? new URLSearchParams(location.search).get('slug') ?? ''
    fetch(`/api/site/data${slug ? `?slug=${slug}` : ''}`).then((r) => (r.ok ? r.json() : null)).then((d) => setData(d)).catch(() => setData(null))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (data) document.title = data.config.seo.title || data.config.name || data.restaurant.name
  }, [data])
  if (data === undefined) return <div className="min-h-dvh" />
  if (!data || !data.published) return <ComingSoon data={data} />
  return <SiteView data={data} />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <Root />
    </MotionConfig>
  </StrictMode>
)
