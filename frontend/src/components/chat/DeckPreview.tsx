'use client'
import { useState } from 'react'
import { ChevronLeft, ChevronRight, Download, Presentation } from 'lucide-react'
import { cn } from '@/lib/utils'
import { api } from '@/lib/api'

interface DeckSlide {
  title: string
  bullets: string[]
}

interface DeckPreviewProps {
  title: string
  slides: DeckSlide[]
  file_id: string
}

export function DeckPreview({ title, slides, file_id }: DeckPreviewProps) {
  const [current, setCurrent] = useState(0)

  const slide = slides[current]
  const total = slides.length

  const prev = () => setCurrent(i => Math.max(0, i - 1))
  const next = () => setCurrent(i => Math.min(total - 1, i + 1))

  return (
    <div className="flex flex-col gap-3 w-full max-w-xl">
      {/* Header */}
      <div className="flex items-center gap-2 text-xs text-text-muted">
        <Presentation size={12} className="text-accent-primary" />
        <span className="font-medium text-text-secondary truncate">{title}</span>
        <span className="ml-auto flex-shrink-0">{total} slides</span>
      </div>

      {/* Slide card */}
      <div className="rounded-xl border border-border-subtle bg-bg-surface overflow-hidden">
        {/* Slide header bar */}
        <div className="bg-accent-primary/10 border-b border-accent-primary/20 px-4 py-2.5 flex items-center gap-3">
          <span className="text-[10px] text-accent-primary font-mono flex-shrink-0">
            {String(current + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
          </span>
          <span className="text-sm font-semibold text-text-primary truncate">{slide?.title}</span>
        </div>

        {/* Slide body */}
        <div className="px-5 py-4 min-h-[140px]">
          {slide?.bullets && slide.bullets.length > 0 ? (
            <ul className="flex flex-col gap-2">
              {slide.bullets.map((bullet, i) => (
                <li key={i} className="flex items-start gap-2.5 text-sm text-text-secondary">
                  <span className="mt-1.5 w-1 h-1 rounded-full bg-accent-primary flex-shrink-0" />
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-text-muted italic">No bullet points</p>
          )}
        </div>
      </div>

      {/* Controls */}
      <div className="flex items-center justify-between gap-2">
        {/* Navigation */}
        <div className="flex items-center gap-1">
          <button
            onClick={prev}
            disabled={current === 0}
            className={cn(
              'flex items-center justify-center w-7 h-7 rounded-lg border transition-all text-sm',
              current === 0
                ? 'border-border-subtle text-text-muted opacity-40 cursor-not-allowed'
                : 'border-border-subtle text-text-secondary hover:bg-bg-elevated hover:text-text-primary'
            )}
          >
            <ChevronLeft size={14} />
          </button>

          {/* Dot indicators */}
          <div className="flex items-center gap-1 px-2">
            {slides.map((_, i) => (
              <button
                key={i}
                onClick={() => setCurrent(i)}
                className={cn(
                  'rounded-full transition-all',
                  i === current
                    ? 'w-3 h-1.5 bg-accent-primary'
                    : 'w-1.5 h-1.5 bg-border-subtle hover:bg-text-muted'
                )}
              />
            ))}
          </div>

          <button
            onClick={next}
            disabled={current === total - 1}
            className={cn(
              'flex items-center justify-center w-7 h-7 rounded-lg border transition-all',
              current === total - 1
                ? 'border-border-subtle text-text-muted opacity-40 cursor-not-allowed'
                : 'border-border-subtle text-text-secondary hover:bg-bg-elevated hover:text-text-primary'
            )}
          >
            <ChevronRight size={14} />
          </button>
        </div>

        {/* Download */}
        <a
          href={api.decks.downloadUrl(file_id)}
          download="deck.pptx"
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs bg-accent-primary/10 border border-accent-primary/20 text-accent-primary hover:bg-accent-primary/20 transition-colors"
        >
          <Download size={11} />
          Download .pptx
        </a>
      </div>
    </div>
  )
}
