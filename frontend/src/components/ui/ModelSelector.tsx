'use client'
import { useState, useRef, useEffect } from 'react'
import { ChevronDown, Cpu } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useConversationStore } from '@/store/conversationStore'

export function ModelSelector({ compact = false }: { compact?: boolean }) {
  const { models, selectedModel, setSelectedModel } = useConversationStore()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  if (!models) return null

  const allModels = models.providers.flatMap(p => p.models)
  if (allModels.length === 0) return null

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(o => !o)}
        className={cn(
          'flex items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-elevated text-text-secondary hover:text-text-primary hover:border-accent-primary/40 transition-all',
          compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-sm'
        )}
      >
        <Cpu size={compact ? 12 : 14} className="text-accent-primary flex-shrink-0" />
        <span className="truncate max-w-[140px]">{selectedModel}</span>
        <ChevronDown size={compact ? 10 : 12} className={cn('transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div className="absolute bottom-full mb-1 left-0 z-50 bg-bg-surface border border-border-subtle rounded-xl shadow-2xl w-56 overflow-hidden animate-fade-in">
          {models.providers.map(provider => (
            <div key={provider.provider}>
              <div className="px-3 py-2 text-xs font-semibold text-text-muted uppercase tracking-wider border-b border-border-subtle">
                {provider.provider}
              </div>
              {provider.models.map(model => (
                <button
                  key={model}
                  onClick={() => { setSelectedModel(model); setOpen(false) }}
                  className={cn(
                    'w-full text-left px-3 py-2 text-sm transition-colors hover:bg-bg-elevated',
                    model === selectedModel
                      ? 'text-accent-glow bg-accent-secondary/10'
                      : 'text-text-secondary hover:text-text-primary'
                  )}
                >
                  {model}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
