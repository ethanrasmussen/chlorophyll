'use client'
import { useEffect, useRef, useMemo } from 'react'
import { useConversationStore } from '@/store/conversationStore'
import { MessageBubble } from './MessageBubble'

export function MessageList() {
  const { currentPath, isGenerating, streamingContent, generatingNodeId, branchFromNodeId } = useConversationStore()
  const bottomRef = useRef<HTMLDivElement>(null)

  // When branching from a mid-conversation node, only show messages up to
  // that node so the user sees the context they're branching from.
  const displayPath = useMemo(() => {
    if (!branchFromNodeId) return currentPath
    const idx = currentPath.findIndex(n => n.id === branchFromNodeId)
    return idx === -1 ? currentPath : currentPath.slice(0, idx + 1)
  }, [currentPath, branchFromNodeId])

  // Auto-scroll on new messages or streaming
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [currentPath.length, streamingContent])

  if (displayPath.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <p className="text-text-muted text-sm">Start a conversation below.</p>
      </div>
    )
  }

  return (
    <div className="flex-1 overflow-y-auto px-4 py-6">
      <div className="max-w-3xl mx-auto flex flex-col gap-4">
        {displayPath.map((node, index) => {
          const isLast = index === displayPath.length - 1
          const isStreamingNode = isLast && isGenerating && node.role === 'assistant'
          return (
            <MessageBubble
              key={node.id}
              node={node}
              isLast={isLast}
              isStreaming={isStreamingNode}
              streamingContent={isStreamingNode ? streamingContent : undefined}
            />
          )
        })}
        <div id="chat-bottom" ref={bottomRef} />
      </div>
    </div>
  )
}
