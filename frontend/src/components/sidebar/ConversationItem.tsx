'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Pencil, Trash2, Check, X } from 'lucide-react'
import { cn, truncate } from '@/lib/utils'
import { useConversationStore } from '@/store/conversationStore'
import { useUIStore } from '@/store/uiStore'
import type { Conversation } from '@/lib/api'

interface ConversationItemProps {
  conversation: Conversation
  isActive: boolean
}

export function ConversationItem({ conversation, isActive }: ConversationItemProps) {
  const router = useRouter()
  const { deleteConversation, renameConversation } = useConversationStore()
  const { setDeleteModalConvId } = useUIStore()
  const [hovered, setHovered] = useState(false)
  const [editing, setEditing] = useState(false)
  const [editTitle, setEditTitle] = useState(conversation.title)

  const handleClick = () => {
    const targetNode = conversation.last_opened_node_id
    if (targetNode) {
      router.push(`/chat/${conversation.id}/${targetNode}`)
    } else {
      router.push(`/chat/${conversation.id}/new`)
    }
  }

  const handleRename = async () => {
    if (editTitle.trim() && editTitle !== conversation.title) {
      await renameConversation(conversation.id, editTitle.trim())
    }
    setEditing(false)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleRename()
    if (e.key === 'Escape') { setEditTitle(conversation.title); setEditing(false) }
  }

  return (
    <div
      className={cn(
        'group relative flex items-center gap-2 px-3 py-2.5 rounded-lg cursor-pointer transition-all',
        'hover:bg-bg-elevated',
        isActive && 'bg-bg-elevated border-l-2 border-accent-secondary'
      )}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={!editing ? handleClick : undefined}
    >
      {/* Active vine indicator */}
      {isActive && (
        <div className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-3/5 bg-accent-secondary rounded-full" />
      )}

      {editing ? (
        <div className="flex-1 flex items-center gap-1" onClick={e => e.stopPropagation()}>
          <input
            autoFocus
            value={editTitle}
            onChange={e => setEditTitle(e.target.value)}
            onKeyDown={handleKeyDown}
            className="flex-1 bg-bg-base border border-accent-primary/40 rounded px-2 py-0.5 text-sm text-text-primary focus:outline-none"
          />
          <button onClick={handleRename} className="text-accent-primary p-0.5">
            <Check size={12} />
          </button>
          <button onClick={() => { setEditTitle(conversation.title); setEditing(false) }} className="text-text-muted p-0.5">
            <X size={12} />
          </button>
        </div>
      ) : (
        <>
          <span className={cn(
            'flex-1 text-sm truncate',
            isActive ? 'text-text-primary' : 'text-text-secondary group-hover:text-text-primary',
            'transition-colors'
          )}>
            {truncate(conversation.title, 36)}
          </span>

          {hovered && (
            <div className="flex items-center gap-1 flex-shrink-0" onClick={e => e.stopPropagation()}>
              <button
                onClick={() => { setEditing(true); setEditTitle(conversation.title) }}
                className="p-1 text-text-muted hover:text-text-secondary rounded transition-colors"
                title="Rename"
              >
                <Pencil size={12} />
              </button>
              <button
                onClick={() => setDeleteModalConvId(conversation.id)}
                className="p-1 text-text-muted hover:text-danger rounded transition-colors"
                title="Delete"
              >
                <Trash2 size={12} />
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
