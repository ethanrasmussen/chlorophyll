'use client'
import { useEffect, useRef } from 'react'
import { use } from 'react'
import { Sidebar } from '@/components/sidebar/Sidebar'
import { ChatView } from '@/components/chat/ChatView'
import { TreeView } from '@/components/tree/TreeView'
import { useConversationStore } from '@/store/conversationStore'
import { useUIStore } from '@/store/uiStore'

interface ChatPageProps {
  params: Promise<{ convId: string; nodeId: string }>
}

export default function ChatPage({ params }: ChatPageProps) {
  const { convId, nodeId } = use(params)
  const { loadConversations, loadModels, setActiveConversation, setActiveNode, activeConversationId } = useConversationStore()
  const { activeView } = useUIStore()
  const initializedRef = useRef(false)

  useEffect(() => {
    const init = async () => {
      await loadConversations()
      await loadModels()

      if (nodeId === 'new') {
        await setActiveConversation(convId)
      } else {
        // Load conversation context
        if (activeConversationId !== convId) {
          await setActiveConversation(convId)
        }
        // Navigate to specific node
        await setActiveNode(nodeId)
      }
    }
    init()
  }, [convId, nodeId])

  return (
    <div className="flex h-full">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {activeView === 'chat' ? <ChatView /> : <TreeView />}
      </div>
    </div>
  )
}
