'use client'
import { ChevronLeft, ChevronRight, GitBranch } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useConversationStore } from '@/store/conversationStore'
import type { Node } from '@/lib/api'

interface BranchNavigatorProps {
  parentNodeId: string
}

export function BranchNavigator({ parentNodeId }: BranchNavigatorProps) {
  const { treeNodes, activeNodeId, setActiveNode, currentPath } = useConversationStore()

  // Get all children of the parent node
  const siblings = treeNodes
    .filter(n => n.parent_id === parentNodeId)
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())

  if (siblings.length <= 1) return null

  // Find which sibling is currently in our path
  const activeSiblingId = currentPath.find(n => siblings.some(s => s.id === n.id))?.id
  const currentIndex = siblings.findIndex(s => s.id === activeSiblingId)
  const displayIndex = currentIndex === -1 ? 0 : currentIndex

  const goPrev = () => {
    if (displayIndex > 0) {
      setActiveNode(siblings[displayIndex - 1].id)
    }
  }

  const goNext = () => {
    if (displayIndex < siblings.length - 1) {
      setActiveNode(siblings[displayIndex + 1].id)
    }
  }

  return (
    <div className="flex items-center gap-1.5 py-1 px-1 text-text-muted select-none">
      <GitBranch size={10} className="text-accent-secondary/60 flex-shrink-0" />
      <button
        onClick={goPrev}
        disabled={displayIndex === 0}
        className={cn(
          'p-0.5 rounded transition-colors',
          displayIndex === 0 ? 'opacity-30 cursor-not-allowed' : 'hover:text-text-secondary hover:bg-bg-elevated'
        )}
      >
        <ChevronLeft size={12} />
      </button>
      <span className="text-xs tabular-nums">
        {displayIndex + 1} / {siblings.length}
      </span>
      <button
        onClick={goNext}
        disabled={displayIndex === siblings.length - 1}
        className={cn(
          'p-0.5 rounded transition-colors',
          displayIndex === siblings.length - 1 ? 'opacity-30 cursor-not-allowed' : 'hover:text-text-secondary hover:bg-bg-elevated'
        )}
      >
        <ChevronRight size={12} />
      </button>
    </div>
  )
}
