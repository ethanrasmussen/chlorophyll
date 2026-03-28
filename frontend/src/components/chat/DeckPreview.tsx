'use client'
import { useState } from 'react'
import { ChevronLeft, ChevronRight, Download, Presentation, AlertCircle } from 'lucide-react'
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
  pdf_file_id?: string        // kept for backward compat, unused
  slide_image_ids?: string[]  // one base64url file_id per slide
}

export function DeckPreview({ title, slides, file_id, slide_image_ids = [] }: DeckPreviewProps) {
  const [current, setCurrent] = useState(0)
  const [imgErrors, setImgErrors] = useState<Record<number, boolean>>({})

  const hasImages = slide_image_ids.length > 0
  const total = hasImages
    ? Math.max(slide_image_ids.length, slides.length)
    : slides.length
  const clampedCurrent = Math.min(current, Math.max(0, total - 1))

  const prev = () => setCurrent(i => Math.max(0, i - 1))
  const next = () => setCurrent(i => Math.min(total - 1, i + 1))

  const currentSlide = slides[clampedCurrent]
  const imgFailed = imgErrors[clampedCurrent]

  return (
    <div className="flex flex-col gap-3 w-full max-w-2xl">
      {/* Header */}
      <div className="flex items-center gap-2 text-xs text-text-muted">
        <Presentation size={12} className="text-accent-primary flex-shrink-0" />
        <span className="font-medium text-text-secondary truncate">{title}</span>
        <span className="ml-auto flex-shrink-0">{total} slides</span>
      </div>

      {/* Slide viewer */}
      <div className="rounded-xl border border-border-subtle overflow-hidden bg-bg-surface">
        {/* Slide number bar */}
        <div className="flex items-center gap-2 bg-bg-elevated border-b border-border-subtle px-3 py-1.5">
          <span className="text-[10px] text-text-muted font-mono">
            {String(clampedCurrent + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
          </span>
          {currentSlide && (
            <span className="text-xs text-text-secondary truncate">{currentSlide.title}</span>
          )}
        </div>

        {/* Slide image area */}
        <div className="relative bg-bg-base" style={{ aspectRatio: '16/9' }}>
          {/* Render all slide images at once so they preload; only the current one is visible */}
          {hasImages && slide_image_ids.map((imageId, i) => (
            !imgErrors[i] && (
              <img
                key={imageId}
                src={api.decks.downloadUrl(imageId)}
                alt={`Slide ${i + 1}`}
                className={cn(
                  'absolute inset-0 w-full h-full object-contain transition-opacity duration-150',
                  i === clampedCurrent ? 'opacity-100' : 'opacity-0 pointer-events-none'
                )}
                onError={() => setImgErrors(e => ({ ...e, [i]: true }))}
              />
            )
          ))}

          {/* Text fallback — shown when no images or current image failed */}
          {(!hasImages || imgFailed) && (
            <div className="absolute inset-0 flex flex-col justify-center px-8 py-6">
              {currentSlide ? (
                <>
                  <h3 className="text-base font-semibold text-text-primary mb-3">
                    {currentSlide.title}
                  </h3>
                  {currentSlide.bullets.length > 0 && (
                    <ul className="flex flex-col gap-1.5">
                      {currentSlide.bullets.map((b, i) => (
                        <li key={i} className="flex items-start gap-2 text-sm text-text-secondary">
                          <span className="mt-2 w-1 h-1 rounded-full bg-accent-primary flex-shrink-0" />
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              ) : (
                <div className="flex items-center gap-2 text-text-muted justify-center">
                  <AlertCircle size={14} />
                  <span className="text-xs">Preview unavailable</span>
                </div>
              )}
            </div>
          )}

          {/* Left / right tap zones for quick navigation */}
          {total > 1 && (
            <>
              <button
                onClick={prev}
                disabled={clampedCurrent === 0}
                className="absolute left-0 top-0 h-full w-1/4 flex items-center justify-start pl-2 opacity-0 hover:opacity-100 transition-opacity disabled:pointer-events-none"
              >
                <span className="bg-bg-base/80 rounded-full p-1 shadow">
                  <ChevronLeft size={16} className="text-text-primary" />
                </span>
              </button>
              <button
                onClick={next}
                disabled={clampedCurrent === total - 1}
                className="absolute right-0 top-0 h-full w-1/4 flex items-center justify-end pr-2 opacity-0 hover:opacity-100 transition-opacity disabled:pointer-events-none"
              >
                <span className="bg-bg-base/80 rounded-full p-1 shadow">
                  <ChevronRight size={16} className="text-text-primary" />
                </span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Controls */}
      <div className="flex items-center justify-between gap-2">
        {/* Dot nav + arrow buttons */}
        <div className="flex items-center gap-1">
          <button
            onClick={prev}
            disabled={clampedCurrent === 0}
            className={cn(
              'flex items-center justify-center w-7 h-7 rounded-lg border transition-all',
              clampedCurrent === 0
                ? 'border-border-subtle text-text-muted opacity-40 cursor-not-allowed'
                : 'border-border-subtle text-text-secondary hover:bg-bg-elevated'
            )}
          >
            <ChevronLeft size={14} />
          </button>

          <div className="flex items-center gap-1 px-1.5">
            {Array.from({ length: total }).map((_, i) => (
              <button
                key={i}
                onClick={() => setCurrent(i)}
                className={cn(
                  'rounded-full transition-all',
                  i === clampedCurrent
                    ? 'w-3 h-1.5 bg-accent-primary'
                    : 'w-1.5 h-1.5 bg-border-subtle hover:bg-text-muted'
                )}
              />
            ))}
          </div>

          <button
            onClick={next}
            disabled={clampedCurrent === total - 1}
            className={cn(
              'flex items-center justify-center w-7 h-7 rounded-lg border transition-all',
              clampedCurrent === total - 1
                ? 'border-border-subtle text-text-muted opacity-40 cursor-not-allowed'
                : 'border-border-subtle text-text-secondary hover:bg-bg-elevated'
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
