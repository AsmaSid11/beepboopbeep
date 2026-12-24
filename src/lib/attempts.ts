import { syncPattern, type BitsPerSymbol } from './config'
import type { FailureReason, ReceiverEvent } from './receiver'
import { buildSchedule } from './schedule'

export interface HeardSymbol {
  readonly frequency: number
  readonly clarity: number
  readonly contrast: number
}

/** One detected preamble and everything that followed it. */
export interface Attempt {
  readonly id: number
  readonly bits: BitsPerSymbol
  readonly syncScore: number
  readonly symbols: readonly HeardSymbol[]
  readonly totalSymbols: number | null
  /** 'reading' until finished; 'interrupted' if another preamble arrived first. */
  readonly outcome: 'reading' | 'decoded' | 'interrupted' | FailureReason
  readonly text: string | null
  /** Bytes repaired by error correction, once decoded. */
  readonly corrected: number
}

/** Fold a receiver event into the attempt log, newest last. */
export function recordEvent(attempts: readonly Attempt[], event: ReceiverEvent): Attempt[] {
  const last = attempts.at(-1)
  if (event.type === 'sync') {
    const earlier = attempts.map((attempt) =>
      attempt.outcome === 'reading' ? { ...attempt, outcome: 'interrupted' as const } : attempt,
    )
    const fresh: Attempt = {
      id: (last?.id ?? 0) + 1,
      bits: event.bits,
      syncScore: event.score,
      symbols: [],
      totalSymbols: null,
      outcome: 'reading',
      text: null,
      corrected: 0,
    }
    return [...earlier, fresh]
  }
  if (!last) return [...attempts]

  const updated = ((): Attempt => {
    switch (event.type) {
      case 'symbol': {
        const { frequency, clarity, contrast } = event
        return { ...last, symbols: [...last.symbols, { frequency, clarity, contrast }] }
      }
      case 'length':
        return { ...last, totalSymbols: event.totalSymbols }
      case 'message':
        return { ...last, outcome: 'decoded', text: event.text, corrected: event.corrected }
      case 'failure':
        return { ...last, outcome: event.reason }
    }
  })()
  return [...attempts.slice(0, -1), updated]
}

export interface ToneError {
  readonly position: number
  readonly sent: number
  readonly heard: number
}

/**
 * Debugging aid: tones that differ from what a known test message should sound like.
 * Never feeds back into decoding. Null if the message has a different length, because
 * then it was not the test message and comparing tones would mean nothing.
 */
export function toneErrors(attempt: Attempt, expectedText: string): ToneError[] | null {
  const sent = buildSchedule(expectedText, attempt.bits).frequencies.slice(
    syncPattern(attempt.bits).length,
  )
  if (attempt.totalSymbols !== sent.length) return null
  return attempt.symbols.flatMap(({ frequency }, position) => {
    const expected = sent[position]
    return expected !== undefined && expected !== frequency
      ? [{ position, sent: expected, heard: frequency }]
      : []
  })
}
