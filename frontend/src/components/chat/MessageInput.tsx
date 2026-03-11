'use client'
import { useState, useRef, useEffect } from 'react'
import { ArrowUp, Square, GitBranch, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useConversationStore } from '@/store/conversationStore'
import { ModelSelector } from '@/components/ui/ModelSelector'

export function MessageInput() {
  const {
    sendMessage,
    stopGeneration,
    isGenerating,
    branchFromNodeId,
    setBranchFrom,
    currentPath,
    treeNodes,
  } = useConversationStore()

  const [input, setInput] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  // Auto-resize textarea
  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 160) + 'px'
  }, [input])

  const handleSubmit = async () => {
    if (!input.trim() || isGenerating) return
    const content = input.trim()
    setInput('')
    if (textareaRef.current) textareaRef.current.style.height = 'auto'
    await sendMessage(content)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSubmit()
    }
  }

  // Find the branch source node label
  const branchSourceNode = branchFromNodeId
    ? treeNodes.find(n => n.id === branchFromNodeId)
    : null
  const branchLabel = branchSourceNode?.content?.slice(0, 50) + (branchSourceNode && branchSourceNode.content.length > 50 ? '…' : '')

  return (
    <div className="flex-shrink-0 border-t border-border-subtle bg-bg-base px-4 py-3">
      <div className="max-w-3xl mx-auto flex flex-col gap-2">
        {/* Branch context indicator */}
        {branchFromNodeId && (
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-accent-secondary/10 border border-accent-secondary/20 text-xs text-accent-glow">
            <GitBranch size={11} className="flex-shrink-0" />
            <span className="flex-1 truncate">
              Branching from: <span className="text-text-secondary italic">"{branchLabel}"</span>
            </span>
            <button
              onClick={() => setBranchFrom(null)}
              className="text-text-muted hover:text-text-secondary flex-shrink-0"
            >
              <X size={11} />
            </button>
          </div>
        )}

        {/* Input area */}
        <div className="relative bg-bg-surface border border-border-subtle rounded-xl p-1 focus-within:border-accent-primary/50 transition-all">
          <textarea
            id="message-input"
            ref={textareaRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isGenerating}
            placeholder={branchFromNodeId ? 'Type your branch message…' : 'Type a message…'}
            rows={1}
            className="w-full bg-transparent px-4 py-3 text-sm text-text-primary placeholder:text-text-muted resize-none focus:outline-none disabled:opacity-60"
            style={{ minHeight: '44px', maxHeight: '160px' }}
          />
          <div className="flex items-center justify-between px-3 pb-2">
            <ModelSelector compact />
            {isGenerating ? (
              <button
                onClick={stopGeneration}
                className="flex items-center justify-center w-8 h-8 rounded-lg bg-danger/20 hover:bg-danger/30 text-danger border border-danger/30 transition-all"
                title="Stop generation"
              >
                <Square size={14} />
              </button>
            ) : (
              <button
                onClick={handleSubmit}
                disabled={!input.trim()}
                className={cn(
                  'flex items-center justify-center w-8 h-8 rounded-lg transition-all',
                  input.trim()
                    ? 'bg-accent-secondary hover:bg-accent-primary text-white shadow-glow-sm'
                    : 'bg-bg-elevated text-text-muted cursor-not-allowed'
                )}
                title="Send (Enter)"
              >
                <ArrowUp size={16} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
