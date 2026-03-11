'use client'
import { useEffect } from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'

interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  children: React.ReactNode
  className?: string
}

export function Modal({ open, onClose, title, children, className }: ModalProps) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    if (open) document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [open, onClose])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />
      <div
        className={cn(
          'relative z-10 bg-bg-surface border border-border-subtle rounded-xl shadow-2xl w-full max-w-md mx-4 p-6 animate-grow-in',
          className
        )}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-text-primary font-semibold text-base">{title}</h2>
          <button
            onClick={onClose}
            className="text-text-muted hover:text-text-secondary transition-colors p-1 rounded"
          >
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

interface ConfirmDeleteModalProps {
  open: boolean
  onClose: () => void
  onConfirm: () => void
  title: string
}

export function ConfirmDeleteModal({ open, onClose, onConfirm, title }: ConfirmDeleteModalProps) {
  return (
    <Modal open={open} onClose={onClose} title="Delete conversation">
      <p className="text-text-secondary text-sm mb-6">
        Are you sure you want to delete <span className="text-text-primary font-medium">"{title}"</span>?
        This will permanently delete all messages and branches. This cannot be undone.
      </p>
      <div className="flex gap-3 justify-end">
        <button
          onClick={onClose}
          className="px-4 py-2 text-sm text-text-secondary hover:text-text-primary border border-border-subtle rounded-lg transition-colors"
        >
          Cancel
        </button>
        <button
          onClick={() => { onConfirm(); onClose() }}
          className="px-4 py-2 text-sm text-white bg-danger/80 hover:bg-danger rounded-lg transition-colors font-medium"
        >
          Delete
        </button>
      </div>
    </Modal>
  )
}
