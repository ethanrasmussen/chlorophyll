'use client'
import { useState, useEffect, useRef, useCallback } from 'react'
import { Palette } from 'lucide-react'
import { api } from '@/lib/api'
import { useConversationStore } from '@/store/conversationStore'

interface DesignPreviewProps {
  file_id: string
  title: string
}

const MIN_HEIGHT = 100
const DEFAULT_HEIGHT = 200

export function DesignPreview({ file_id, title }: DesignPreviewProps) {
  const [height, setHeight] = useState(DEFAULT_HEIGHT)
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const { sendMessage, isGenerating } = useConversationStore()

  const handleMessage = useCallback((e: MessageEvent) => {
    // Only handle messages from this iframe's origin (same-origin or null for sandboxed)
    const data = e.data
    if (!data || typeof data !== 'object') return

    if (data.type === 'widget-resize' && typeof data.height === 'number') {
      const newHeight = Math.max(MIN_HEIGHT, Math.ceil(data.height) + 24)
      setHeight(newHeight)
    } else if (data.type === 'send-prompt' && typeof data.text === 'string' && data.text.trim()) {
      if (!isGenerating) {
        sendMessage(data.text.trim())
      }
    } else if (data.type === 'open-link' && typeof data.url === 'string') {
      window.open(data.url, '_blank', 'noopener,noreferrer')
    }
  }, [sendMessage, isGenerating])

  useEffect(() => {
    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [handleMessage])

  const src = api.decks.downloadUrl(file_id)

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
    </div>
  )
}
