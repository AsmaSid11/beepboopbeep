import { Check, Copy } from 'lucide-react'
import { useState } from 'react'

/** Mount with a new key per message, so the animation plays each time. */
export function DecodedMessage({ text }: { text: string }) {
  const [copyLabel, setCopyLabel] = useState('Copy')
  const pieces = text.split(/(\s+)/)
  // Long messages share the same total time, so the ending never drags.
  const stagger = Math.min(70, 700 / pieces.length)

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopyLabel('Copied')
    } catch {
      setCopyLabel('Copy failed')
    }
    setTimeout(() => setCopyLabel('Copy'), 1500)
  }

  return (
    <div className="animate-stamp rounded-2xl bg-lime p-5 text-coal">
      <p className="flex items-center gap-2 text-sm font-bold">
        <Check aria-hidden="true" size={18} strokeWidth={3} />
        Got it. Checksum matches.
      </p>
      <p
        data-testid="decoded"
        className="mt-3 text-2xl leading-snug font-bold wrap-anywhere whitespace-pre-wrap"
      >
        {pieces.map((piece, i) =>
          piece.trim() ? (
            <span
              key={i}
              className="inline-block max-w-full animate-hop"
              style={{ animationDelay: `${200 + i * stagger}ms` }}
            >
              {piece}
            </span>
          ) : (
            piece
          ),
        )}
      </p>
      <button
        className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-coal px-4 text-sm font-semibold text-paper focus-visible:outline-coal"
        onClick={() => void copy()}
      >
        <Copy aria-hidden="true" size={16} />
        {copyLabel}
      </button>
    </div>
  )
}
