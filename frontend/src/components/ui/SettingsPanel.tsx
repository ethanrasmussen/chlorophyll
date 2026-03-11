'use client'
import { useState, useEffect } from 'react'
import { X, Settings, Save } from 'lucide-react'
import { api, SettingsAll } from '@/lib/api'
import { cn } from '@/lib/utils'

interface SettingsPanelProps {
  open: boolean
  onClose: () => void
}

export function SettingsPanel({ open, onClose }: SettingsPanelProps) {
  const [settings, setSettings] = useState<SettingsAll | null>(null)
  const [globalPrompt, setGlobalPrompt] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (open) {
      api.settings.get().then(s => {
        setSettings(s)
        setGlobalPrompt(s.global_system_prompt)
      })
    }
  }, [open])

  const handleSave = async () => {
    setSaving(true)
    try {
      await api.settings.update({ global_system_prompt: globalPrompt })
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } finally {
      setSaving(false)
    }
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:justify-end">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative z-10 bg-bg-surface border border-border-subtle rounded-xl shadow-2xl w-full sm:w-96 sm:mr-4 m-4 sm:m-0 sm:mb-4 p-6 animate-fade-up">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2">
            <Settings size={16} className="text-accent-primary" />
            <h2 className="text-text-primary font-semibold">Settings</h2>
          </div>
          <button onClick={onClose} className="text-text-muted hover:text-text-secondary transition-colors p-1 rounded">
            <X size={16} />
          </button>
        </div>

        <div className="space-y-5">
          <div>
            <label className="block text-sm font-medium text-text-secondary mb-2">
              Global System Prompt
            </label>
            <p className="text-xs text-text-muted mb-3">
              Applied to all conversations unless overridden per-conversation.
            </p>
            <textarea
              value={globalPrompt}
              onChange={e => setGlobalPrompt(e.target.value)}
              placeholder="You are a helpful assistant…"
              rows={5}
              className="w-full bg-bg-base border border-border-subtle rounded-lg px-3 py-2 text-sm text-text-primary placeholder:text-text-muted resize-none focus:outline-none focus:border-accent-primary/60 transition-colors font-mono"
            />
          </div>

          <button
            onClick={handleSave}
            disabled={saving}
            className={cn(
              'w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-all',
              saved
                ? 'bg-accent-secondary/20 text-accent-glow border border-accent-secondary/40'
                : 'bg-accent-secondary/80 hover:bg-accent-secondary text-white'
            )}
          >
            <Save size={14} />
            {saved ? 'Saved!' : saving ? 'Saving…' : 'Save settings'}
          </button>
        </div>
      </div>
    </div>
  )
}
