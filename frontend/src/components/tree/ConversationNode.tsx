'use client'
import { memo } from 'react'
import { Handle, Position, NodeProps } from 'reactflow'
import { User, Sparkles, AlertTriangle } from 'lucide-react'
import { cn, truncate } from '@/lib/utils'

export interface ConversationNodeData {
  role: 'user' | 'assistant'
  content: string
  model_id: string | null
  is_incomplete: boolean
  isInActivePath: boolean
  isActive: boolean
}

export const ConversationNode = memo(function ConversationNode({
  data,
}: NodeProps<ConversationNodeData>) {
  const { role, content, model_id, is_incomplete, isInActivePath, isActive } = data

  const preview = truncate(content || '…', 42)

  return (
    <div
      className={cn(
        'px-3 py-2 rounded-xl border transition-all cursor-pointer select-none',
        'bg-bg-surface text-text-secondary',
        'min-w-[160px] max-w-[200px]',
        isActive
          ? 'border-accent-primary shadow-glow bg-bg-elevated text-text-primary'
          : isInActivePath
          ? 'border-accent-secondary/60 bg-bg-elevated text-text-primary'
          : 'border-border-subtle hover:border-accent-primary/40 hover:bg-bg-elevated hover:text-text-primary',
        is_incomplete && 'border-warning/40'
      )}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!bg-border-subtle !border-border-subtle !w-2 !h-2"
      />

      <div className="flex items-start gap-2">
        <div className={cn(
          'flex-shrink-0 mt-0.5 w-4 h-4 rounded-full flex items-center justify-center',
          role === 'user'
            ? 'bg-accent-secondary/20 text-accent-glow'
            : 'bg-accent-primary/10 text-accent-primary'
        )}>
          {role === 'user' ? <User size={9} /> : <Sparkles size={9} />}
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-[11px] leading-relaxed break-words">
            {preview}
          </div>
          {role === 'assistant' && model_id && (
            <div className="text-[9px] text-text-muted mt-0.5 font-mono truncate">
              {model_id}
            </div>
          )}
          {is_incomplete && (
            <div className="flex items-center gap-0.5 text-[9px] text-warning mt-0.5">
              <AlertTriangle size={8} />
              incomplete
            </div>
          )}
        </div>
      </div>

      <Handle
        type="source"
        position={Position.Right}
        className="!bg-border-subtle !border-border-subtle !w-2 !h-2"
      />
    </div>
  )
})
