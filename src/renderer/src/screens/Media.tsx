import { Page } from '@/components/ui'
import { MediaLibrary } from '@/components/MediaLibrary'

// More › Media library: the restaurant's photos, videos, PDFs, sheets and documents on Cloudflare R2.
export default function Media() {
  return (
    <Page title="Media library" className="flex flex-col">
      <div className="card min-h-0 flex-1 p-3 sm:p-4">
        <MediaLibrary />
      </div>
    </Page>
  )
}
