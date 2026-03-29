'use client'
import { useState, useEffect, useRef, useCallback } from 'react'
import { Palette, Download } from 'lucide-react'
import { api } from '@/lib/api'
import { useConversationStore } from '@/store/conversationStore'
import { useThumbnailStore } from '@/store/thumbnailStore'

interface DesignPreviewProps {
  file_id: string
  title: string
}

const MIN_HEIGHT = 100
const DEFAULT_HEIGHT = 200

export function DesignPreview({ file_id, title }: DesignPreviewProps) {
  const [height, setHeight] = useState(DEFAULT_HEIGHT)
  const [downloading, setDownloading] = useState(false)
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const { sendMessage, isGenerating } = useConversationStore()
  const setThumbnail = useThumbnailStore(s => s.setThumbnail)

  const handleMessage = useCallback((e: MessageEvent) => {
    // Only handle messages from this specific iframe, not from tree-view thumbnails
    if (e.source !== iframeRef.current?.contentWindow) return

    const data = e.data
    if (!data || typeof data !== 'object') return

    if (data.type === 'widget-thumbnail' && typeof data.dataUrl === 'string') {
      setThumbnail(file_id, data.dataUrl)
    } else if (data.type === 'widget-resize' && typeof data.height === 'number') {
      const newHeight = Math.max(MIN_HEIGHT, Math.ceil(data.height) + 24)
      setHeight(newHeight)
    } else if (data.type === 'send-prompt' && typeof data.text === 'string' && data.text.trim()) {
      if (!isGenerating) {
        sendMessage(data.text.trim())
      }
    } else if (data.type === 'open-link' && typeof data.url === 'string') {
      window.open(data.url, '_blank', 'noopener,noreferrer')
    }
  }, [sendMessage, isGenerating, setThumbnail, file_id])

  useEffect(() => {
    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [handleMessage])

  const src = api.decks.downloadUrl(file_id)

  const handleDownload = async () => {
    setDownloading(true)
    try {
      const res = await fetch(src)
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${title.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'widget'}.html`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch {
      window.open(src, '_blank', 'noopener,noreferrer')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="flex flex-col gap-2 w-full">
      {/* Header */}
      <div className="flex items-center gap-2 text-xs text-text-muted">
        <Palette size={12} className="text-accent-primary flex-shrink-0" />
        <span className="font-medium text-text-secondary truncate">{title}</span>
      </div>

      {/* Iframe */}
      <div
        className="rounded-xl border border-border-subtle overflow-hidden bg-bg-surface transition-[height] duration-200 ease-out"
        style={{ height }}
      >
        <iframe
          ref={iframeRef}
          src={src}
          sandbox="allow-scripts"
          className="w-full h-full border-0 block"
          title={title}
        />
      </div>

      {/* Download */}
      <div className="flex justify-end">
        <button
          onClick={handleDownload}
          disabled={downloading}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs bg-accent-primary/10 border border-accent-primary/20 text-accent-primary hover:bg-accent-primary/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Download size={11} />
          {downloading ? 'Downloading…' : 'Download .html'}
        </button>
      </div>
    </div>
  )
}
