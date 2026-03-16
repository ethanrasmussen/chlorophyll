'use client'
import { useEffect, useRef, useMemo } from 'react'
import { useConversationStore } from '@/store/conversationStore'
import { MessageBubble } from './MessageBubble'

export function MessageList() {
  const { currentPath, treeNodes, isGenerating, streamingContent, generatingNodeId, branchFromNodeId } = useConversationStore()
  const bottomRef = useRef<HTMLDivElement>(null)

  // When branching from a mid-conversation node, only show messages up to
  // that node so the user sees the context they're branching from.
  // Also: keep placeholder assistant nodes synced with their latest content
  // from treeNodes (multi-branch streaming updates treeNodes, not currentPath).
  const displayPath = useMemo(() => {
    let path = currentPath
    if (branchFromNodeId) {
      const idx = path.findIndex(n => n.id === branchFromNodeId)
      if (idx !== -1) path = path.slice(0, idx + 1)
    }
    // Sync placeholder content from treeNodes
    return path.map(n => {
      if (!n.id.startsWith('__')) return n
      const live = treeNodes.find(t => t.id === n.id)
      return live ?? n
    })
  }, [currentPath, branchFromNodeId, treeNodes])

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
          // A node is "streaming" if it's the active single-branch stream OR
          // it's a multi-branch placeholder (id starts with '__')
          const isPlaceholder = node.id.startsWith('__')
          const isStreamingNode =
            node.role === 'assistant' && (
              (isLast && isGenerating) || isPlaceholder
            )
          return (
            <MessageBubble
              key={node.id}
              node={node}
              isLast={isLast}
              isStreaming={isStreamingNode}
              streamingContent={
                isLast && isGenerating ? streamingContent : undefined
              }
            />
          )
        })}
        <div id="chat-bottom" ref={bottomRef} />
      </div>
    </div>
  )
}
