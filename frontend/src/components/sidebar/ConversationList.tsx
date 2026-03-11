'use client'
import { useMemo } from 'react'
import { conversationDateGroup, DATE_GROUP_ORDER } from '@/lib/utils'
import { ConversationItem } from './ConversationItem'
import type { Conversation } from '@/lib/api'

interface ConversationListProps {
  conversations: Conversation[]
  activeConversationId: string | null
}

export function ConversationList({ conversations, activeConversationId }: ConversationListProps) {
  const grouped = useMemo(() => {
    const groups: Record<string, Conversation[]> = {}
    for (const conv of conversations) {
      const group = conversationDateGroup(conv.updated_at)
      if (!groups[group]) groups[group] = []
      groups[group].push(conv)
    }
    return groups
  }, [conversations])

  if (conversations.length === 0) {
    return (
      <div className="px-3 py-6 text-center text-text-muted text-sm">
        No conversations yet.
        <br />
        Start a new chat above.
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {DATE_GROUP_ORDER.map(group => {
        const items = grouped[group]
        if (!items?.length) return null
        return (
          <div key={group}>
            <div className="px-3 py-1 text-xs font-semibold text-text-muted uppercase tracking-wider">
              {group}
            </div>
            <div className="space-y-0.5">
              {items.map(conv => (
                <ConversationItem
                  key={conv.id}
                  conversation={conv}
                  isActive={conv.id === activeConversationId}
                />
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}
