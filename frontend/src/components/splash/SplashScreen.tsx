'use client'
import { useState } from 'react'
import { ArrowUp, Cpu } from 'lucide-react'
import { useConversationStore } from '@/store/conversationStore'
import { ModelSelector } from '@/components/ui/ModelSelector'
import { useRouter } from 'next/navigation'
import { cn } from '@/lib/utils'

const EXAMPLE_PROMPTS = [
  'Explain the difference between TCP and UDP',
  'Help me brainstorm names for a new startup',
  'Write a Python function to parse JSON',
  'What are the pros and cons of microservices?',
]

export function SplashScreen() {
  const router = useRouter()
  const { createConversationAndSend, isGenerating } = useConversationStore()
  const [input, setInput] = useState('')

  const handleSubmit = async () => {
    if (!input.trim() || isGenerating) return
    const content = input.trim()
    setInput('')
    await createConversationAndSend(content)
    // Navigation happens after the first node is created in the store action
    // We'll redirect based on the active conversation in the store
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSubmit()
    }
  }

  const handleExampleClick = (prompt: string) => {
    setInput(prompt)
  }

  return (
    <div className="flex flex-col items-center justify-center flex-1 px-6 relative overflow-hidden">
      {/* Animated vine background */}
      <VineBackground />

      {/* Main content */}
      <div className="relative z-10 w-full max-w-2xl flex flex-col items-center gap-8">
        {/* Logo + branding */}
        <div className="flex flex-col items-center gap-4 animate-fade-in">
          <div className="relative">
            <svg width="64" height="64" viewBox="0 0 64 64" fill="none">
              <path d="M8 56 C8 56 8 32 32 32 C32 32 32 8 56 8" stroke="#7fb5a0" strokeWidth="3" strokeLinecap="round" fill="none"/>
              <path d="M32 32 C32 32 44 22 56 28" stroke="#4d8c74" strokeWidth="2.5" strokeLinecap="round" fill="none"/>
              <path d="M8 56 C8 56 22 50 24 36" stroke="#4d8c74" strokeWidth="2.5" strokeLinecap="round" fill="none"/>
              <circle cx="56" cy="8" r="4" fill="#a8d4c2"/>
              <circle cx="24" cy="36" r="3.5" fill="#7fb5a0"/>
              <circle cx="56" cy="28" r="3" fill="#7fb5a0"/>
              <circle cx="8" cy="56" r="3" fill="#4d8c74"/>
            </svg>
          </div>
          <div className="text-center">
            <h1 className="text-4xl font-bold text-text-primary tracking-tight mb-2">Chlorophyll</h1>
            <p className="text-text-secondary text-base">Chat interface for easy multi-branch idea exploration.</p>
          </div>
        </div>

        {/* Input box */}
        <div className="w-full animate-fade-up" style={{ animationDelay: '0.1s' }}>
          <div className="relative bg-bg-surface border border-border-subtle rounded-xl p-1 shadow-glow-sm focus-within:border-accent-primary/50 transition-all">
            <textarea
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Start a new conversation…"
              rows={3}
              className="w-full bg-transparent px-4 py-3 text-sm text-text-primary placeholder:text-text-muted resize-none focus:outline-none"
            />
            <div className="flex items-center justify-between px-3 pb-2">
              <ModelSelector compact />
              <button
                onClick={handleSubmit}
                disabled={!input.trim() || isGenerating}
                className={cn(
                  'flex items-center justify-center w-8 h-8 rounded-lg transition-all',
                  input.trim()
                    ? 'bg-accent-secondary hover:bg-accent-primary text-white shadow-glow-sm'
                    : 'bg-bg-elevated text-text-muted cursor-not-allowed'
                )}
              >
                <ArrowUp size={16} />
              </button>
            </div>
          </div>
        </div>

        {/* Example prompts */}
        <div className="flex flex-wrap gap-2 justify-center animate-fade-up" style={{ animationDelay: '0.2s' }}>
          {EXAMPLE_PROMPTS.map(prompt => (
            <button
              key={prompt}
              onClick={() => handleExampleClick(prompt)}
              className="px-3 py-1.5 text-xs text-text-secondary hover:text-text-primary bg-bg-surface hover:bg-bg-elevated border border-border-subtle hover:border-accent-primary/30 rounded-full transition-all"
            >
              {prompt}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

function VineBackground() {
  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden">
      <svg
        className="absolute opacity-[0.04] animate-vine-drift"
        style={{ top: '-10%', left: '-5%', width: '50%', height: '60%' }}
        viewBox="0 0 300 400"
        fill="none"
      >
        <path d="M20 380 C20 380 20 200 150 200 C150 200 150 20 280 20" stroke="#7fb5a0" strokeWidth="3" fill="none"/>
        <path d="M150 200 C150 200 200 160 250 180" stroke="#7fb5a0" strokeWidth="2" fill="none"/>
        <path d="M80 290 C80 290 110 250 120 220" stroke="#7fb5a0" strokeWidth="2" fill="none"/>
        <circle cx="280" cy="20" r="8" fill="#7fb5a0"/>
        <circle cx="120" cy="220" r="6" fill="#7fb5a0"/>
        <circle cx="250" cy="180" r="6" fill="#7fb5a0"/>
      </svg>
      <svg
        className="absolute opacity-[0.03] animate-vine-drift"
        style={{ bottom: '-10%', right: '-5%', width: '45%', height: '55%', animationDelay: '10s' }}
        viewBox="0 0 300 400"
        fill="none"
      >
        <path d="M280 20 C280 20 280 200 150 200 C150 200 150 380 20 380" stroke="#4d8c74" strokeWidth="3" fill="none"/>
        <path d="M150 200 C150 200 100 240 50 220" stroke="#4d8c74" strokeWidth="2" fill="none"/>
        <circle cx="20" cy="380" r="8" fill="#4d8c74"/>
        <circle cx="50" cy="220" r="6" fill="#4d8c74"/>
      </svg>
    </div>
  )
}
