'use client'
import { useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter'
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism'
import {
  GitBranch, Pencil, RefreshCw, Copy, Check, User, Sparkles,
  AlertTriangle, Loader2, Search, Globe, ImageIcon, FlaskConical, Presentation, Palette,
} from 'lucide-react'
import { cn, relativeTime, formatAbsoluteTime } from '@/lib/utils'
import { useConversationStore, ToolEvent } from '@/store/conversationStore'
import { BranchNavigator } from './BranchNavigator'
import { DeckPreview } from './DeckPreview'
import { DesignPreview } from './DesignPreview'
import type { Node } from '@/lib/api'

interface MessageBubbleProps {
  node: Node
  isLast: boolean
  isStreaming: boolean
  streamingContent?: string
}

export function MessageBubble({ node, isLast, isStreaming, streamingContent }: MessageBubbleProps) {
  const { treeNodes, currentPath, setBranchFrom, regenerate, editAndResend, isGenerating, streamingToolEvents } = useConversationStore()
  const [hovering, setHovering] = useState(false)
  const [editing, setEditing] = useState(false)
  const [editContent, setEditContent] = useState(node.content)
  const [showTimestamp, setShowTimestamp] = useState(false)
  const [copiedCode, setCopiedCode] = useState<string | null>(null)

  const isUser = node.role === 'user'
  const isAssistant = node.role === 'assistant'

  // Node has children in the tree (not a leaf)
  const children = treeNodes.filter(n => n.parent_id === node.id)
  const hasChildren = children.length > 0
  const isLeaf = !hasChildren

  // Check if this assistant node is the last in the current path
  const isLastAssistant = isAssistant && isLast

  const handleBranch = () => {
    if (isAssistant) {
      setBranchFrom(node.id)
      // scroll to bottom happens in MessageInput
      document.getElementById('message-input')?.focus()
      document.getElementById('chat-bottom')?.scrollIntoView({ behavior: 'smooth' })
    }
  }

  const handleRegenerate = () => {
    if (isLastAssistant && !isGenerating) {
      regenerate(node.id)
    }
  }

  const handleEdit = () => {
    if (isUser && isLeaf) {
      setEditing(true)
      setEditContent(node.content)
    }
  }

  const handleEditSave = async () => {
    if (editContent.trim() && editContent !== node.content) {
      await editAndResend(node.id, editContent.trim())
    }
    setEditing(false)
  }

  const content = isStreaming ? (streamingContent ?? '') : node.content
  const isDesignContent = content.startsWith('__design__')

  // Determine parent node for branch navigator
  const parentNode = node.parent_id ? treeNodes.find(n => n.id === node.parent_id) : null

  return (
    <div
      className={cn(
        'group flex flex-col gap-1 animate-fade-up',
        isUser ? 'items-end' : 'items-start',
        isDesignContent && 'w-full'
      )}
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
    >
      {/* Branch navigator — shown below assistant message if parent has siblings */}
      {isAssistant && node.parent_id && (
        <BranchNavigator parentNodeId={node.parent_id} />
      )}

      {/* Message card */}
      <div className={cn(
        'relative rounded-xl',
        isDesignContent ? 'w-full px-4 py-3' : 'max-w-[85%] px-4 py-3',
        isUser
          ? 'bg-user-bubble border border-accent-secondary/20 rounded-br-sm'
          : 'bg-assistant-card border border-border-subtle rounded-bl-sm',
        node.is_incomplete && 'border-warning/30'
      )}>
        {/* Incomplete indicator */}
        {node.is_incomplete && !isStreaming && (
          <div className="flex items-center gap-1.5 mb-2 text-warning text-xs">
            <AlertTriangle size={11} />
            <span>Response incomplete</span>
          </div>
        )}

        {/* Role icon + model badge */}
        <div className="flex items-center gap-2 mb-2">
          <div className={cn(
            'flex items-center justify-center w-5 h-5 rounded-full flex-shrink-0',
            isUser ? 'bg-accent-secondary/20 text-accent-glow' : 'bg-accent-primary/10 text-accent-primary'
          )}>
            {isUser ? <User size={10} /> : <Sparkles size={10} />}
          </div>
          <span className="text-xs text-text-muted font-medium">
            {isUser ? 'You' : 'Assistant'}
          </span>
          {isAssistant && node.model_id && (
            <span className="text-[10px] text-text-muted bg-bg-elevated px-1.5 py-0.5 rounded border border-border-subtle">
              {node.model_id}
            </span>
          )}
        </div>

        {/* Tool use events (shown while streaming) */}
        {isStreaming && streamingToolEvents.length > 0 && (
          <div className="flex flex-col gap-1 mb-3">
            {streamingToolEvents.map(evt => (
              <ToolEventBadge key={evt.id} event={evt} />
            ))}
          </div>
        )}

        {/* Content */}
        {editing ? (
          <div className="flex flex-col gap-2">
            <textarea
              autoFocus
              value={editContent}
              onChange={e => setEditContent(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleEditSave() }
                if (e.key === 'Escape') { setEditing(false) }
              }}
              rows={Math.min(10, editContent.split('\n').length + 1)}
              className="w-full bg-bg-base border border-accent-primary/40 rounded-lg px-3 py-2 text-sm text-text-primary focus:outline-none resize-none"
            />
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setEditing(false)}
                className="px-3 py-1 text-xs text-text-muted hover:text-text-secondary border border-border-subtle rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleEditSave}
                className="px-3 py-1 text-xs bg-accent-secondary/80 hover:bg-accent-secondary text-white rounded-lg transition-colors"
              >
                Save & Resend
              </button>
            </div>
          </div>
        ) : content.startsWith('__deck__') ? (
          (() => {
            try {
              const deck = JSON.parse(content.slice('__deck__'.length))
              return <DeckPreview {...deck} />
            } catch {
              return <p className="text-sm text-text-muted italic">Deck data unavailable</p>
            }
          })()
        ) : content.startsWith('__design__') ? (
          (() => {
            try {
              const design = JSON.parse(content.slice('__design__'.length))
              return <DesignPreview {...design} />
            } catch {
              return <p className="text-sm text-text-muted italic">Design data unavailable</p>
            }
          })()
        ) : (
          <div className="message-prose">
            {isStreaming && !content ? (
              <TypingIndicator />
            ) : (
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  code({ node: _node, className, children, ...props }) {
                    const match = /language-(\w+)/.exec(className || '')
                    const codeStr = String(children).replace(/\n$/, '')
                    const isBlock = match || codeStr.includes('\n')
                    if (!isBlock) {
                      return <code className={className} {...props}>{children}</code>
                    }
                    return (
                      <CodeBlock
                        language={match?.[1] || 'text'}
                        code={codeStr}
                        copiedCode={copiedCode}
                        onCopy={(c) => {
                          navigator.clipboard.writeText(c)
                          setCopiedCode(c)
                          setTimeout(() => setCopiedCode(null), 2000)
                        }}
                      />
                    )
                  },
                }}
              >
                {content}
              </ReactMarkdown>
            )}
          </div>
        )}

        {/* Streaming cursor */}
        {isStreaming && content && !content.startsWith('__deck__') && !content.startsWith('__design__') && (
          <span className="inline-block w-0.5 h-4 bg-accent-primary ml-0.5 animate-pulse" />
        )}
      </div>

      {/* Action toolbar */}
      {!isStreaming && !editing && (
        <div className={cn(
          'flex items-center gap-1 transition-opacity',
          hovering ? 'opacity-100' : 'opacity-0'
        )}>
          {/* Timestamp */}
          <span
            className="text-[10px] text-text-muted cursor-default px-1"
            title={formatAbsoluteTime(node.created_at)}
          >
            {relativeTime(node.created_at)}
          </span>

          {/* Branch button — on assistant messages */}
          {isAssistant && (
            <ActionButton
              icon={<GitBranch size={11} />}
              label="Branch from here"
              onClick={handleBranch}
              disabled={isGenerating}
            />
          )}

          {/* Edit button — on user messages */}
          {isUser && (
            <ActionButton
              icon={<Pencil size={11} />}
              label={hasChildren ? 'Cannot edit — message has replies. Branch from the assistant response above instead.' : 'Edit message'}
              onClick={handleEdit}
              disabled={hasChildren || isGenerating}
            />
          )}

          {/* Regenerate — on last assistant message only */}
          {isLastAssistant && (
            <ActionButton
              icon={<RefreshCw size={11} />}
              label="Regenerate"
              onClick={handleRegenerate}
              disabled={isGenerating}
            />
          )}
        </div>
      )}
    </div>
  )
}

function ActionButton({
  icon,
  label,
  onClick,
  disabled,
}: {
  icon: React.ReactNode
  label: string
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={label}
      className={cn(
        'flex items-center justify-center w-6 h-6 rounded transition-all',
        disabled
          ? 'opacity-30 cursor-not-allowed text-text-muted'
          : 'text-text-muted hover:text-text-secondary hover:bg-bg-elevated'
      )}
    >
      {icon}
    </button>
  )
}

function CodeBlock({
  language,
  code,
  copiedCode,
  onCopy,
}: {
  language: string
  code: string
  copiedCode: string | null
  onCopy: (c: string) => void
}) {
  const copied = copiedCode === code
  return (
    <div className="relative group/code my-2 rounded-lg overflow-hidden border border-border-subtle">
      <div className="flex items-center justify-between bg-bg-elevated px-3 py-1.5 border-b border-border-subtle">
        <span className="text-[10px] text-text-muted font-mono">{language}</span>
        <button
          onClick={() => onCopy(code)}
          className="flex items-center gap-1 text-[10px] text-text-muted hover:text-text-secondary transition-colors"
        >
          {copied ? <Check size={10} className="text-accent-primary" /> : <Copy size={10} />}
          {copied ? 'Copied!' : 'Copy'}
        </button>
      </div>
      <SyntaxHighlighter
        language={language}
        style={vscDarkPlus}
        customStyle={{
          margin: 0,
          padding: '12px 14px',
          background: '#0f1412',
          fontSize: '12px',
          fontFamily: 'JetBrains Mono, monospace',
          lineHeight: '1.6',
        }}
        codeTagProps={{ style: { fontFamily: 'inherit' } }}
      >
        {code}
      </SyntaxHighlighter>
    </div>
  )
}

function TypingIndicator() {
  return (
    <div className="flex items-center gap-1 py-1">
      <div className="w-1.5 h-1.5 rounded-full bg-accent-primary typing-dot" />
      <div className="w-1.5 h-1.5 rounded-full bg-accent-primary typing-dot" />
      <div className="w-1.5 h-1.5 rounded-full bg-accent-primary typing-dot" />
    </div>
  )
}

const TOOL_ICONS: Record<string, React.ReactNode> = {
  web_search:      <Search size={10} />,
  fetch_url:       <Globe size={10} />,
  generate_image:  <ImageIcon size={10} />,
  deep_research:   <FlaskConical size={10} />,
  generate_deck:   <Presentation size={10} />,
  generate_design: <Palette size={10} />,
}

function ToolEventBadge({ event }: { event: ToolEvent }) {
  const icon = TOOL_ICONS[event.tool] ?? <Sparkles size={10} />
  const isDone = event.status === 'done'

  return (
    <div className={cn(
      'flex items-center gap-2 text-xs px-2.5 py-1.5 rounded-lg border transition-all',
      isDone
        ? 'bg-bg-elevated border-border-subtle text-text-muted'
        : 'bg-accent-secondary/10 border-accent-secondary/20 text-accent-glow'
    )}>
      <span className="flex-shrink-0 opacity-70">{icon}</span>
      <span className="flex-1 truncate">
        {isDone ? (event.summary ?? event.label) : event.label}
      </span>
      {isDone
        ? <Check size={9} className="flex-shrink-0 text-accent-secondary" />
        : <Loader2 size={9} className="flex-shrink-0 animate-spin" />
      }
    </div>
  )
}
