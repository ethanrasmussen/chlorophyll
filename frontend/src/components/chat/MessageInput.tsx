'use client'
import { useState, useRef, useEffect } from 'react'
import { ArrowUp, Square, GitBranch, X, GitFork } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useConversationStore } from '@/store/conversationStore'
import { ModelSelector } from '@/components/ui/ModelSelector'

// Parse /branch commands from a message.
// Returns null if fewer than 2 /branch directives are found.
// Example input:
//   "Please plan a trip for:\n/branch Chicago\n/branch New York"
// Returns:
//   { preamble: "Please plan a trip for:", branches: ["Chicago", "New York"] }
function parseMultiBranch(text: string): { preamble: string; branches: string[] } | null {
  const lines = text.split('\n')
  const preambleLines: string[] = []
  const branchChunks: string[][] = []

  for (const line of lines) {
    const match = line.match(/^\/branch\s*(.*)$/)
    if (match) {
      branchChunks.push([match[1]])
    } else if (branchChunks.length > 0) {
      branchChunks[branchChunks.length - 1].push(line)
    } else {
      preambleLines.push(line)
    }
  }

  const branches = branchChunks
    .map(ls => ls.join('\n').trim())
    .filter(b => b.length > 0)

  if (branches.length < 2) return null

  return { preamble: preambleLines.join('\n').trim(), branches }
}

export function MessageInput() {
  const {
    sendMessage,
    sendMultiBranch,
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

  const isMultiBranch = parseMultiBranch(input) !== null

  const handleSubmit = async () => {
    if (!input.trim() || isGenerating) return
    const content = input.trim()
    setInput('')
    if (textareaRef.current) textareaRef.current.style.height = 'auto'

    const parsed = parseMultiBranch(content)
    if (parsed) {
      await sendMultiBranch(parsed.preamble, parsed.branches)
    } else {
      await sendMessage(content)
    }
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
  const branchLabel =
    (branchSourceNode?.content?.slice(0, 50) ?? '') +
    (branchSourceNode && branchSourceNode.content.length > 50 ? '…' : '')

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

        {/* Multi-branch detected indicator */}
        {isMultiBranch && (
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-accent-primary/10 border border-accent-primary/20 text-xs text-accent-glow">
            <GitFork size={11} className="flex-shrink-0" />
            <span>
              Multi-branch detected — will create {parseMultiBranch(input)!.branches.length} simultaneous branches
            </span>
          </div>
        )}

        {/* Input area */}
        <div className={cn(
          'relative bg-bg-surface border rounded-xl p-1 transition-all',
          isMultiBranch
            ? 'border-accent-primary/50 focus-within:border-accent-primary/70'
            : 'border-border-subtle focus-within:border-accent-primary/50'
        )}>
          <textarea
            id="message-input"
            ref={textareaRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isGenerating}
            placeholder={
              branchFromNodeId
                ? 'Type your branch message… (or use /branch for multiple)'
                : 'Message… (use /branch on each line for simultaneous branches)'
            }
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
                    ? isMultiBranch
                      ? 'bg-accent-primary hover:bg-accent-glow text-bg-base shadow-glow'
                      : 'bg-accent-secondary hover:bg-accent-primary text-white shadow-glow-sm'
                    : 'bg-bg-elevated text-text-muted cursor-not-allowed'
                )}
                title={isMultiBranch ? 'Create branches (Enter)' : 'Send (Enter)'}
              >
                {isMultiBranch ? <GitFork size={15} /> : <ArrowUp size={16} />}
              </button>
            )}
          </div>
        </div>

        {/* /branch hint */}
        {!branchFromNodeId && !isMultiBranch && (
          <p className="text-[10px] text-text-muted text-center px-2">
            Tip: use <code className="bg-bg-elevated px-1 rounded">/branch</code> on separate lines to explore multiple directions simultaneously
          </p>
        )}
      </div>
    </div>
  )
}
