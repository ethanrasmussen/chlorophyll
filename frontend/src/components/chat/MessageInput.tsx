'use client'
import { useState, useRef, useEffect } from 'react'
import { ArrowUp, Square, GitBranch, X, GitFork, FlaskConical, Presentation } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useConversationStore } from '@/store/conversationStore'
import { ModelSelector } from '@/components/ui/ModelSelector'

interface ParsedInput {
  cleanContent: string       // message content with directives stripped
  researchMode: boolean
  deckMode: boolean
  deckTopic: string
  multiBranch: { preamble: string; branches: string[]; suffix: string } | null
}

/**
 * Parse all special directives from raw input text.
 *
 * Supported directives:
 *   /research          — enables deep research mode (can appear anywhere)
 *   /deck [topic]      — generates a PowerPoint slide deck
 *   /branch <text>     — starts a new branch (text after /branch is branch-specific content)
 *   /endbranch <text>  — appended to every branch message (max one, must follow /branch)
 *
 * Combined message for each branch:
 *   [preamble] [branch_content] [suffix]  (space-joined, parts trimmed)
 */
function parseInput(raw: string): ParsedInput {
  // 1. Strip /research
  const researchMode = /\/research\b/i.test(raw)
  let working = raw.replace(/\/research\b/gi, '').trim()

  // 2. Extract /deck [topic] — captures rest of the line as the topic
  const deckLineMatch = working.match(/\/deck(?:\s+([^\n]*))?/i)
  const deckMode = !!deckLineMatch
  const deckTopic = deckLineMatch ? (deckLineMatch[1] ?? '').trim() : ''
  working = working.replace(/\/deck(?:\s+[^\n]*)?/gi, '').trim()

  // 3. Parse /branch + /endbranch
  const lines = working.split('\n')
  const preambleLines: string[] = []
  const branchChunks: string[][] = []
  let suffixLines: string[] | null = null
  let endbranchFound = false

  for (const line of lines) {
    const branchMatch = line.match(/^\/branch\s*(.*)$/)
    const endbranchMatch = line.match(/^\/endbranch\s*(.*)$/)

    if (endbranchMatch && !endbranchFound && branchChunks.length > 0) {
      endbranchFound = true
      suffixLines = [endbranchMatch[1]]
    } else if (endbranchFound) {
      suffixLines!.push(line)
    } else if (branchMatch) {
      branchChunks.push([branchMatch[1]])
    } else if (branchChunks.length > 0) {
      branchChunks[branchChunks.length - 1].push(line)
    } else {
      preambleLines.push(line)
    }
  }

  const branches = branchChunks.map(ls => ls.join('\n').trim()).filter(Boolean)
  const preamble = preambleLines.join('\n').trim()
  const suffix = suffixLines ? suffixLines.join('\n').trim() : ''

  const multiBranch = branches.length >= 2 ? { preamble, branches, suffix } : null

  // cleanContent: working text after stripping /research and /deck
  // For deck mode with no remaining text, use the deck topic as the message
  const cleanContent = working || deckTopic

  return { cleanContent, researchMode, deckMode, deckTopic, multiBranch }
}

export function MessageInput() {
  const {
    sendMessage,
    sendMultiBranch,
    stopGeneration,
    isGenerating,
    branchFromNodeId,
    setBranchFrom,
    treeNodes,
  } = useConversationStore()

  const [input, setInput] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 160) + 'px'
  }, [input])

  const parsed = input.trim() ? parseInput(input) : null
  const isMultiBranch = !!parsed?.multiBranch
  const isResearch = !!parsed?.researchMode
  const isDeck = !!parsed?.deckMode && !isMultiBranch
  const branchCount = parsed?.multiBranch?.branches.length ?? 0

  const handleSubmit = async () => {
    if (!input.trim() || isGenerating) return
    const p = parseInput(input)
    setInput('')
    if (textareaRef.current) textareaRef.current.style.height = 'auto'

    if (p.multiBranch) {
      await sendMultiBranch(
        p.multiBranch.preamble,
        p.multiBranch.branches,
        p.multiBranch.suffix,
        p.researchMode,
      )
    } else {
      await sendMessage(
        p.cleanContent,
        p.researchMode,
        p.deckMode,
        p.deckTopic || p.cleanContent,
      )
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSubmit()
    }
  }

  const branchSourceNode = branchFromNodeId
    ? treeNodes.find(n => n.id === branchFromNodeId)
    : null
  const branchLabel =
    (branchSourceNode?.content?.slice(0, 50) ?? '') +
    (branchSourceNode && branchSourceNode.content.length > 50 ? '…' : '')

  // Determine send button appearance
  const sendVariant = isMultiBranch ? 'multi' : isDeck ? 'deck' : isResearch ? 'research' : 'default'

  return (
    <div className="flex-shrink-0 border-t border-border-subtle bg-bg-base px-4 py-3">
      <div className="max-w-3xl mx-auto flex flex-col gap-2">

        {/* Branch-from indicator */}
        {branchFromNodeId && (
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-accent-secondary/10 border border-accent-secondary/20 text-xs text-accent-glow">
            <GitBranch size={11} className="flex-shrink-0" />
            <span className="flex-1 truncate">
              Branching from: <span className="text-text-secondary italic">"{branchLabel}"</span>
            </span>
            <button onClick={() => setBranchFrom(null)} className="text-text-muted hover:text-text-secondary flex-shrink-0">
              <X size={11} />
            </button>
          </div>
        )}

        {/* Multi-branch detected */}
        {isMultiBranch && (
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-accent-primary/10 border border-accent-primary/20 text-xs text-accent-glow">
            <GitFork size={11} className="flex-shrink-0" />
            <span>
              {branchCount} simultaneous branches
              {parsed?.multiBranch?.suffix ? ' · shared ending appended' : ''}
              {isResearch ? ' · research mode' : ''}
            </span>
          </div>
        )}

        {/* Research mode (single message) */}
        {isResearch && !isMultiBranch && !isDeck && (
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-accent-secondary/10 border border-accent-secondary/20 text-xs text-accent-glow">
            <FlaskConical size={11} className="flex-shrink-0" />
            <span>Deep research mode — the topic will be thoroughly researched with cited sources</span>
          </div>
        )}

        {/* Deck mode */}
        {isDeck && (
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-accent-primary/10 border border-accent-primary/20 text-xs text-accent-glow">
            <Presentation size={11} className="flex-shrink-0" />
            <span>
              Slide deck mode — generates a downloadable PowerPoint presentation
              {isResearch ? ' · with deep research' : ''}
              {parsed?.deckTopic ? ` · "${parsed.deckTopic}"` : ''}
            </span>
          </div>
        )}

        {/* Input area */}
        <div className={cn(
          'relative bg-bg-surface border rounded-xl p-1 transition-all',
          isMultiBranch || isDeck
            ? 'border-accent-primary/50 focus-within:border-accent-primary/70'
            : isResearch
            ? 'border-accent-secondary/50 focus-within:border-accent-secondary/70'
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
                ? 'Type your branch… (/branch for multiple, /research, /deck <topic>)'
                : 'Message… (/branch to split, /endbranch to append, /research, /deck <topic>)'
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
                  !input.trim()
                    ? 'bg-bg-elevated text-text-muted cursor-not-allowed'
                    : sendVariant === 'multi'
                    ? 'bg-accent-primary hover:bg-accent-glow text-bg-base shadow-glow'
                    : sendVariant === 'deck'
                    ? 'bg-accent-primary hover:bg-accent-glow text-bg-base shadow-glow'
                    : 'bg-accent-secondary hover:bg-accent-primary text-white shadow-glow-sm'
                )}
                title={
                  sendVariant === 'multi'
                    ? `Create ${branchCount} branches (Enter)`
                    : sendVariant === 'deck'
                    ? 'Generate slide deck (Enter)'
                    : sendVariant === 'research'
                    ? 'Deep research (Enter)'
                    : 'Send (Enter)'
                }
              >
                {sendVariant === 'multi'
                  ? <GitFork size={15} />
                  : sendVariant === 'deck'
                  ? <Presentation size={15} />
                  : sendVariant === 'research'
                  ? <FlaskConical size={15} />
                  : <ArrowUp size={16} />
                }
              </button>
            )}
          </div>
        </div>

      </div>
    </div>
  )
}
