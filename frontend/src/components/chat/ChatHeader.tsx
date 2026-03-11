'use client'
import { useState } from 'react'
import {
  TreePine, MessageSquare, Settings, Download, Check, GitBranch,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useConversationStore } from '@/store/conversationStore'
import { useUIStore } from '@/store/uiStore'
import { api } from '@/lib/api'
import { Modal } from '@/components/ui/Modal'

interface ConversationSettingsModalProps {
  open: boolean
  onClose: () => void
}

function ConversationSettingsModal({ open, onClose }: ConversationSettingsModalProps) {
  const { activeConversationId, conversations } = useConversationStore()
  const conv = conversations.find(c => c.id === activeConversationId)
  const [prompt, setPrompt] = useState(conv?.system_prompt ?? '')
  const [saved, setSaved] = useState(false)

  const handleSave = async () => {
    if (!activeConversationId) return
    await api.conversations.update(activeConversationId, { system_prompt: prompt } as any)
    setSaved(true)
    setTimeout(() => { setSaved(false); onClose() }, 1000)
  }

  return (
    <Modal open={open} onClose={onClose} title="Conversation settings">
      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-text-secondary mb-2">
            System prompt override
          </label>
          <p className="text-xs text-text-muted mb-2">
            Overrides the global system prompt for this conversation only.
          </p>
          <textarea
            value={prompt}
            onChange={e => setPrompt(e.target.value)}
            placeholder="Leave blank to use the global system prompt…"
            rows={4}
            className="w-full bg-bg-base border border-border-subtle rounded-lg px-3 py-2 text-sm text-text-primary placeholder:text-text-muted resize-none focus:outline-none focus:border-accent-primary/60 transition-colors"
          />
        </div>
        <div className="flex gap-3 justify-end">
          <button onClick={onClose} className="px-4 py-2 text-sm text-text-muted hover:text-text-secondary border border-border-subtle rounded-lg transition-colors">
            Cancel
          </button>
          <button
            onClick={handleSave}
            className="px-4 py-2 text-sm bg-accent-secondary/80 hover:bg-accent-secondary text-white rounded-lg transition-colors flex items-center gap-1.5"
          >
            {saved ? <Check size={13} /> : null}
            {saved ? 'Saved!' : 'Save'}
          </button>
        </div>
      </div>
    </Modal>
  )
}

function ExportMenu({ convId, nodeId }: { convId: string; nodeId: string | null }) {
  const [open, setOpen] = useState(false)

  const download = (format: string, scope: string) => {
    const url = api.export.download(convId, format, scope, nodeId ?? undefined)
    window.open(url, '_blank')
    setOpen(false)
  }

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-text-muted hover:text-text-secondary hover:bg-bg-elevated text-xs transition-all border border-transparent hover:border-border-subtle"
        title="Export"
      >
        <Download size={13} />
        Export
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full mt-1 z-30 bg-bg-surface border border-border-subtle rounded-xl shadow-2xl w-44 overflow-hidden animate-fade-in">
            <div className="px-3 py-1.5 text-[10px] font-semibold text-text-muted uppercase tracking-wider border-b border-border-subtle">
              Current Branch
            </div>
            <button onClick={() => download('markdown', 'branch')} className="w-full text-left px-3 py-2 text-sm text-text-secondary hover:text-text-primary hover:bg-bg-elevated transition-colors">
              Markdown
            </button>
            <button onClick={() => download('json', 'branch')} className="w-full text-left px-3 py-2 text-sm text-text-secondary hover:text-text-primary hover:bg-bg-elevated transition-colors">
              JSON
            </button>
            <div className="px-3 py-1.5 text-[10px] font-semibold text-text-muted uppercase tracking-wider border-t border-b border-border-subtle">
              Full Tree
            </div>
            <button onClick={() => download('markdown', 'full')} className="w-full text-left px-3 py-2 text-sm text-text-secondary hover:text-text-primary hover:bg-bg-elevated transition-colors">
              Markdown
            </button>
            <button onClick={() => download('json', 'full')} className="w-full text-left px-3 py-2 text-sm text-text-secondary hover:text-text-primary hover:bg-bg-elevated transition-colors">
              JSON
            </button>
          </div>
        </>
      )}
    </div>
  )
}

export function ChatHeader() {
  const { activeConversationId, activeNodeId, conversations, currentPath, treeNodes, renameConversation } = useConversationStore()
  const { activeView, toggleView } = useUIStore()
  const [editingTitle, setEditingTitle] = useState(false)
  const [titleInput, setTitleInput] = useState('')
  const [settingsOpen, setSettingsOpen] = useState(false)

  const conv = conversations.find(c => c.id === activeConversationId)

  if (!conv) return null

  // Determine if user is on a non-primary branch
  // A non-primary branch is any branch that isn't the "first" child at each fork
  const isOnBranch = (() => {
    for (const node of currentPath) {
      if (!node.parent_id) continue
      const siblings = treeNodes.filter(n => n.parent_id === node.parent_id)
        .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
      if (siblings.length > 1 && siblings[0]?.id !== node.id) return true
    }
    return false
  })()

  const handleRenameStart = () => {
    setTitleInput(conv.title)
    setEditingTitle(true)
  }

  const handleRenameFinish = async () => {
    if (titleInput.trim() && titleInput !== conv.title) {
      await renameConversation(conv.id, titleInput.trim())
    }
    setEditingTitle(false)
  }

  return (
    <>
      <div className="flex items-center justify-between px-4 py-3 border-b border-border-subtle bg-bg-surface flex-shrink-0">
        {/* Left: title + branch badge */}
        <div className="flex items-center gap-2 min-w-0">
          {editingTitle ? (
            <input
              autoFocus
              value={titleInput}
              onChange={e => setTitleInput(e.target.value)}
              onBlur={handleRenameFinish}
              onKeyDown={e => { if (e.key === 'Enter') handleRenameFinish(); if (e.key === 'Escape') setEditingTitle(false) }}
              className="bg-bg-base border border-accent-primary/40 rounded px-2 py-0.5 text-sm text-text-primary focus:outline-none"
            />
          ) : (
            <button
              onClick={handleRenameStart}
              className="text-text-primary font-medium text-sm hover:text-accent-glow transition-colors truncate max-w-[200px]"
              title="Click to rename"
            >
              {conv.title}
            </button>
          )}

          {isOnBranch && (
            <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] bg-accent-secondary/10 border border-accent-secondary/30 text-accent-glow font-medium flex-shrink-0">
              <GitBranch size={9} />
              Branch
            </span>
          )}
        </div>

        {/* Right: actions */}
        <div className="flex items-center gap-1">
          <ExportMenu convId={conv.id} nodeId={activeNodeId} />

          <button
            onClick={() => setSettingsOpen(true)}
            className="flex items-center justify-center w-7 h-7 rounded-lg text-text-muted hover:text-text-secondary hover:bg-bg-elevated transition-all"
            title="Conversation settings"
          >
            <Settings size={14} />
          </button>

          {/* View toggle */}
          <button
            onClick={toggleView}
            className={cn(
              'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all border',
              activeView === 'tree'
                ? 'bg-accent-secondary/20 text-accent-glow border-accent-secondary/40'
                : 'text-text-muted hover:text-text-secondary border-border-subtle hover:bg-bg-elevated'
            )}
          >
            {activeView === 'tree' ? (
              <><MessageSquare size={13} /> Chat</>
            ) : (
              <><TreePine size={13} /> Tree</>
            )}
          </button>
        </div>
      </div>

      <ConversationSettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </>
  )
}
