import { create } from 'zustand'

interface ThumbnailStore {
  thumbnails: Record<string, string>  // file_id -> jpeg data URL
  setThumbnail: (fileId: string, dataUrl: string) => void
}

export const useThumbnailStore = create<ThumbnailStore>((set) => ({
  thumbnails: {},
  setThumbnail: (fileId, dataUrl) =>
    set(s => ({ thumbnails: { ...s.thumbnails, [fileId]: dataUrl } })),
}))

// Persistent global listener — catches widget-thumbnail messages regardless of which
// component is currently mounted. The iframe embeds fileId in the message so we don't
// need a live DesignPreview instance to know which widget sent it.
if (typeof window !== 'undefined') {
  window.addEventListener('message', (e: MessageEvent) => {
    const data = e.data
    if (!data || typeof data !== 'object') return
    if (
      data.type === 'widget-thumbnail' &&
      typeof data.fileId === 'string' && data.fileId &&
      typeof data.dataUrl === 'string'
    ) {
      useThumbnailStore.getState().setThumbnail(data.fileId, data.dataUrl)
    }
  })
}
