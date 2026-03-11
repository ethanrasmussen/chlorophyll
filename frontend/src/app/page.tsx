'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Sidebar } from '@/components/sidebar/Sidebar'
import { SplashScreen } from '@/components/splash/SplashScreen'
import { useConversationStore } from '@/store/conversationStore'
import { useUIStore } from '@/store/uiStore'

export default function Home() {
  const { loadConversations, loadModels, activeConversationId, activeNodeId } = useConversationStore()
  const { sidebarOpen } = useUIStore()
  const router = useRouter()

  useEffect(() => {
    loadConversations()
    loadModels()
  }, [])

  // Redirect to active conversation if one becomes active after sending a message from splash
  useEffect(() => {
    if (activeConversationId && activeNodeId) {
      router.push(`/chat/${activeConversationId}/${activeNodeId}`)
    }
  }, [activeConversationId, activeNodeId])

  return (
    <div className="flex h-full">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <SplashScreen />
      </div>
    </div>
  )
}
