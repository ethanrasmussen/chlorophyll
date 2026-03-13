'use client'
import { memo } from 'react'
import { Handle, Position, NodeProps } from 'reactflow'
import { User, Sparkles, AlertTriangle, Loader2 } from 'lucide-react'
import { cn, truncate } from '@/lib/utils'

export interface PairNodeData {
  userContent: string
  assistantContent: string | null   // null = awaiting response
  assistantModel: string | null
  assistantIncomplete: boolean
  isInActivePath: boolean
  isActive: boolean
}

export const PairNode = memo(function PairNode({ data }: NodeProps<PairNodeData>) {
  const {
    userContent,
    assistantContent,
    assistantModel,
    assistantIncomplete,
    isInActivePath,
    isActive,
  } = data

  const isPending = assistantContent === null
  const isStreaming = assistantContent === ''

  return (
    <div
      className={cn(
        'rounded-xl border transition-all cursor-pointer select-none',
        'bg-bg-surface text-text-secondary',
        'w-[220px]',
        isActive
          ? 'border-accent-primary shadow-glow bg-bg-elevated'
          : isInActivePath
          ? 'border-accent-secondary/60 bg-bg-elevated'
          : 'border-border-subtle hover:border-accent-primary/40 hover:bg-bg-elevated',
        assistantIncomplete && !isPending && 'border-warning/40'
      )}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!bg-border-subtle !border-border-subtle !w-2 !h-2"
      />

      {/* User row */}
      <div className="flex items-start gap-2 px-3 pt-2.5 pb-2">
        <div className="flex-shrink-0 mt-0.5 w-4 h-4 rounded-full flex items-center justify-center bg-accent-secondary/20 text-accent-glow">
          <User size={9} />
        </div>
        <span className="text-[11px] leading-relaxed text-text-primary break-words">
          {truncate(userContent || '…', 48)}
        </span>
      </div>

      {/* Divider */}
      <div className="mx-3 border-t border-border-subtle/60" />

      {/* Assistant row */}
      <div className="flex items-start gap-2 px-3 pt-2 pb-2.5">
        <div className="flex-shrink-0 mt-0.5 w-4 h-4 rounded-full flex items-center justify-center bg-accent-primary/10 text-accent-primary">
          <Sparkles size={9} />
        </div>
        <div className="flex-1 min-w-0">
          {isPending || isStreaming ? (
            <div className="flex items-center gap-1.5 text-text-muted">
              <Loader2 size={9} className="animate-spin" />
              <span className="text-[10px]">{isStreaming ? 'Responding…' : 'Pending…'}</span>
            </div>
          ) : (
            <span className={cn(
              'text-[11px] leading-relaxed break-words',
              isActive || isInActivePath ? 'text-text-secondary' : 'text-text-muted'
            )}>
              {truncate(assistantContent!, 52)}
            </span>
          )}
          {assistantModel && !isPending && (
            <div className="text-[9px] text-text-muted mt-0.5 font-mono truncate">
              {assistantModel}
            </div>
          )}
          {assistantIncomplete && !isPending && (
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
