'use client'
import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, Search, Settings, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useConversationStore } from '@/store/conversationStore'
import { useUIStore } from '@/store/uiStore'
import { ConversationList } from './ConversationList'
import { ConfirmDeleteModal } from '@/components/ui/Modal'
import { SettingsPanel } from '@/components/ui/SettingsPanel'
import { api, SearchResult } from '@/lib/api'

export function Sidebar() {
  const router = useRouter()
  const { conversations, activeConversationId, deleteConversation, loadConversations, setActiveConversation } = useConversationStore()
  const { sidebarOpen, toggleSidebar, settingsPanelOpen, setSettingsPanelOpen, deleteModalConvId, setDeleteModalConvId } = useUIStore()

  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<SearchResult[]>([])
  const [searching, setSearching] = useState(false)

  // Debounced search
  useEffect(() => {
    if (!searchQuery.trim()) { setSearchResults([]); return }
    const timeout = setTimeout(async () => {
      setSearching(true)
      try {
        const res = await api.search.query(searchQuery)
        setSearchResults(res.results)
      } finally {
        setSearching(false)
      }
    }, 300)
    return () => clearTimeout(timeout)
  }, [searchQuery])

  const handleNewChat = () => {
    setActiveConversation(null)
    router.push('/')
  }

  const deleteConvTitle = conversations.find(c => c.id === deleteModalConvId)?.title ?? ''

  return (
    <>
      {/* Sidebar */}
      <div
        className={cn(
          'flex flex-col h-full bg-bg-surface border-r border-border-subtle transition-all duration-300 flex-shrink-0',
          sidebarOpen ? 'w-64' : 'w-0 overflow-hidden'
        )}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-4 border-b border-border-subtle flex-shrink-0">
          <button
            onClick={handleNewChat}
            className="flex items-center gap-2 hover:opacity-80 transition-opacity"
            title="New chat"
          >
            {/* Vine logo */}
            <svg width="22" height="22" viewBox="0 0 22 22" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M4 18 C4 18 4 10 11 10 C11 10 11 4 18 4" stroke="#7fb5a0" strokeWidth="2" strokeLinecap="round" fill="none"/>
              <path d="M11 10 C11 10 14 7 18 9" stroke="#4d8c74" strokeWidth="1.5" strokeLinecap="round" fill="none"/>
              <path d="M4 18 C4 18 7 16 8 12" stroke="#4d8c74" strokeWidth="1.5" strokeLinecap="round" fill="none"/>
              <circle cx="18" cy="4" r="1.5" fill="#a8d4c2"/>
              <circle cx="8" cy="12" r="1.5" fill="#7fb5a0"/>
              <circle cx="18" cy="9" r="1.5" fill="#7fb5a0"/>
            </svg>
            <span className="font-semibold text-text-primary text-sm tracking-tight">Chlorophyll</span>
          </button>
          <button
            onClick={toggleSidebar}
            className="text-text-muted hover:text-text-secondary transition-colors p-1 rounded"
          >
            <PanelLeftClose size={16} />
          </button>
        </div>

        {/* New Chat */}
        <div className="px-3 pt-3 flex-shrink-0">
          <button
            onClick={handleNewChat}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg bg-accent-secondary/10 hover:bg-accent-secondary/20 border border-accent-secondary/30 text-accent-glow text-sm font-medium transition-all group"
          >
            <Plus size={16} className="group-hover:rotate-90 transition-transform duration-200" />
            New Chat
          </button>
        </div>

        {/* Search */}
        <div className="px-3 pt-2 pb-2 flex-shrink-0">
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search conversations…"
              className="w-full bg-bg-base border border-border-subtle rounded-lg pl-8 pr-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent-primary/50 transition-colors"
            />
            {searchQuery && (
              <button
                onClick={() => { setSearchQuery(''); setSearchResults([]) }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-secondary"
              >
                <X size={12} />
              </button>
            )}
          </div>
        </div>

        {/* Content: Search Results or Conversation List */}
        <div className="flex-1 overflow-y-auto px-1 pb-2">
          {searchQuery ? (
            <div>
              {searching && (
                <div className="px-3 py-2 text-xs text-text-muted">Searching…</div>
              )}
              {!searching && searchResults.length === 0 && (
                <div className="px-3 py-4 text-sm text-text-muted text-center">No results found</div>
              )}
              {searchResults.map(result => (
                <SearchResultItem
                  key={result.node_id}
                  result={result}
                  query={searchQuery}
                  onNavigate={() => {
                    setSearchQuery('')
                    setSearchResults([])
                    router.push(`/chat/${result.conversation_id}/${result.node_id}`)
                  }}
                />
              ))}
            </div>
          ) : (
            <ConversationList
              conversations={conversations}
              activeConversationId={activeConversationId}
            />
          )}
        </div>

        {/* Settings link */}
        <div className="flex-shrink-0 border-t border-border-subtle px-3 py-3">
          <button
            onClick={() => setSettingsPanelOpen(true)}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-text-muted hover:text-text-secondary hover:bg-bg-elevated transition-all text-sm"
          >
            <Settings size={14} />
            Settings
          </button>
        </div>
      </div>

      {/* Collapsed sidebar — show toggle button */}
      {!sidebarOpen && (
        <button
          onClick={toggleSidebar}
          className="fixed left-3 top-4 z-40 p-2 rounded-lg bg-bg-surface border border-border-subtle text-text-muted hover:text-text-secondary transition-all hover:bg-bg-elevated"
        >
          <PanelLeftOpen size={16} />
        </button>
      )}

      {/* Modals */}
      <ConfirmDeleteModal
        open={deleteModalConvId !== null}
        onClose={() => setDeleteModalConvId(null)}
        onConfirm={() => deleteModalConvId && deleteConversation(deleteModalConvId)}
        title={deleteConvTitle}
      />

      <SettingsPanel open={settingsPanelOpen} onClose={() => setSettingsPanelOpen(false)} />
    </>
  )
}

function SearchResultItem({
  result,
  query,
  onNavigate,
}: {
  result: SearchResult
  query: string
  onNavigate: () => void
}) {
  const highlighted = result.excerpt.replace(
    new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'),
    '<mark class="bg-accent-secondary/30 text-accent-glow rounded px-0.5">$1</mark>'
  )

  return (
    <button
      onClick={onNavigate}
      className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-bg-elevated transition-colors"
    >
      <div className="text-xs font-medium text-accent-primary truncate mb-0.5">
        {result.conversation_title}
      </div>
      <div
        className="text-xs text-text-secondary leading-relaxed line-clamp-2"
        dangerouslySetInnerHTML={{ __html: highlighted }}
      />
    </button>
  )
}
