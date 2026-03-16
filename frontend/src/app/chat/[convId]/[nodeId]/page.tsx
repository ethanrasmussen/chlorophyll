'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Sidebar } from '@/components/sidebar/Sidebar'
import { ChatView } from '@/components/chat/ChatView'
import { TreeView } from '@/components/tree/TreeView'
import { useConversationStore } from '@/store/conversationStore'
import { useUIStore } from '@/store/uiStore'

interface ChatPageProps {
  params: { convId: string; nodeId: string }
}

export default function ChatPage({ params }: ChatPageProps) {
  const { convId, nodeId } = params
  const router = useRouter()
  const {
    loadConversations,
    loadModels,
    setActiveConversation,
    setActiveNode,
    activeConversationId,
    activeNodeId,
    isGenerating,
  } = useConversationStore()
  const { activeView } = useUIStore()

  // Initialize conversation state from URL params.
  // Skip if we already have the right conversation loaded (e.g. navigated here
  // from the splash screen mid-stream — the store state is already correct).
  useEffect(() => {
    const init = async () => {
      await loadConversations()
      await loadModels()

      if (nodeId === 'new') {
        await setActiveConversation(convId)
        return
      }

      // Already tracking this conversation and either streaming is in progress
      // or we're already on the right node — don't overwrite store state.
      if (activeConversationId === convId && (isGenerating || activeNodeId === nodeId)) {
        return
      }

      if (activeConversationId !== convId) {
        await setActiveConversation(convId)
      }
      await setActiveNode(nodeId)
    }
    init()
  }, [convId, nodeId])

  // Keep the URL in sync with the active node so that after a stream completes
  // the address bar reflects the current position and refreshing works correctly.
  // Guard: never navigate to placeholder streaming IDs (they start with '__').
  useEffect(() => {
    if (
      activeNodeId &&
      activeNodeId !== nodeId &&
      activeConversationId === convId &&
      !isGenerating &&
      !activeNodeId.startsWith('__')
    ) {
      router.replace(`/chat/${convId}/${activeNodeId}`)
    }
  }, [activeNodeId, isGenerating])

  return (
    <div className="flex h-full">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {activeView === 'chat' ? <ChatView /> : <TreeView />}
      </div>
    </div>
  )
}
