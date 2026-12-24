import { defaultCodec, type Codec } from './codec'
import {
  ANALYSIS_TONES,
  CLEAR_CONTRAST,
  dataTones,
  ECHO_SUBTRACTION,
  LOST_MAX_CLEAR,
  LOST_WINDOW,
  MODES,
  PILOT_COUNT,
  SYMBOL_SECONDS,
  SYNC_THRESHOLD,
  syncPattern,
  WEAK_SHARE,
  type BitsPerSymbol,
} from './config'
import { decodeFrame, type FrameError } from './frame'
import type { AnalyzerTiming, ToneFrame } from './goertzel'
import { symbolsToBytes } from './symbols'

/**
 * signal-lost: the tones stopped partway. weak-signal: tones barely above the noise.
 * uncorrectable, bad-checksum: tones were clear, but too many were wrong.
 */
export type FailureReason = FrameError | 'uncorrectable' | 'signal-lost' | 'weak-signal'

export type ReceiverEvent =
  | { type: 'sync'; bits: BitsPerSymbol; score: number }
  /** clarity: 0 is a guess, 1 means the winning tone was completely alone. */
  /** contrast: the winning tone's power over the median of all other tones. */
  | { type: 'symbol'; value: number; frequency: number; clarity: number; contrast: number }
  | { type: 'length'; totalSymbols: number }
  /** corrected: bytes repaired by error correction. */
  | { type: 'message'; text: string; corrected: number }
  | { type: 'failure'; reason: FailureReason }

interface Candidate {
  peak: number
  bits: BitsPerSymbol
  /** Frames above threshold, with the score for each mode. */
  hits: { index: number; scores: number[] }[]
}

interface Reading {
  bits: BitsPerSymbol
  /** Fractional frame index at the centre of the first data symbol. */
  firstSymbol: number
  symbols: number[]
  /** Whether each symbol stood out from the noise. */
  clear: boolean[]
  /** Unknown until the header is read. */
  total: number | null
}

const PATTERNS = MODES.map((bits) => ({
  bits,
  signs: syncPattern(bits).map((high) => (high ? 1 : -1)),
}))
const PATTERN_LENGTH = PATTERNS[0]!.signs.length

/** Position of each mode's data tones within ANALYSIS_TONES. */
const TONE_INDEXES = Object.fromEntries(
  MODES.map((bits) => [bits, dataTones(bits).map((tone) => ANALYSIS_TONES.indexOf(tone))]),
) as Record<BitsPerSymbol, number[]>

/**
 * How strongly a frame leans to the high (+1) or low (-1) pilot. The loudest data
 * tone is in the denominator, so noise and data both score near zero.
 */
function pilotLean(powers: Float32Array): number {
  const low = powers[0]!
  const high = powers[1]!
  let loudestData = 0
  for (let i = PILOT_COUNT; i < powers.length; i++) loudestData = Math.max(loudestData, powers[i]!)
  const total = low + high + loudestData
  return total > 0 ? (high - low) / total : 0
}

/** Pick the winner from echo-free powers, then compare it with the raw background. */
function readSymbol(clean: Float32Array, raw: Float32Array, bits: BitsPerSymbol) {
  let value = 0
  let best = -1
  let second = 0
  TONE_INDEXES[bits].forEach((toneIndex, i) => {
    const power = clean[toneIndex]!
    if (power > best) {
      second = Math.max(best, 0)
      best = power
      value = i
    } else if (power > second) {
      second = power
    }
  })
  const toneIndex = TONE_INDEXES[bits][value]!
  // Comparing against every measured tone makes this mean the same thing in all modes.
  const others = raw.filter((_, i) => i !== toneIndex).sort()
  const median = others[others.length >> 1]!
  return {
    value,
    frequency: ANALYSIS_TONES[toneIndex]!,
    clarity: best > 0 ? 1 - second / best : 0,
    contrast: best > 0 ? best / Math.max(median, 1e-12) : 0,
  }
}

/**
 * Turns tone frames into messages. Holds state but has no side effects: the same
 * frames always give the same events. Frames must be pushed in order, with no gaps.
 */
export function createReceiver(
  timing: AnalyzerTiming,
  codec: Codec = defaultCodec,
  echoSubtraction = ECHO_SUBTRACTION,
) {
  const symbolFrames = (SYMBOL_SECONDS * timing.sampleRate) / timing.hopSamples
  const span = (PATTERN_LENGTH - 1) * symbolFrames
  /** Pilot lean per frame, as a ring just long enough to hold one pattern. */
  const leans = new Float32Array(Math.ceil(span) + 1)
  /** Raw powers over the last symbol, as a ring. The oldest is one symbol ago. */
  const recent: Float32Array[] = Array(Math.round(symbolFrames))
  let candidate: Candidate | null = null
  let lastSync = { index: -Infinity, peak: 0 }
  let reading: Reading | null = null
  let level = 0

  /** Match score per mode, if the last pattern symbol were centred on this frame. */
  function patternScores(index: number): number[] {
    return PATTERNS.map(({ signs }) => {
      let sum = 0
      signs.forEach((sign, i) => {
        const at = Math.round(index - (PATTERN_LENGTH - 1 - i) * symbolFrames)
        if (at >= 0) sum += sign * leans[at % leans.length]!
      })
      return sum / PATTERN_LENGTH
    })
  }

  /** Scores plateau around the true position, so lock to the middle of the plateau. */
  function lock({ hits, bits, peak }: Candidate): Reading {
    const mode = MODES.indexOf(bits)
    const floor = peak * 0.85
    let weight = 0
    let moment = 0
    for (const { index, scores } of hits) {
      const excess = Math.max(0, scores[mode]! - floor)
      weight += excess
      moment += excess * index
    }
    return { bits, firstSymbol: moment / weight + symbolFrames, symbols: [], clear: [], total: null }
  }

  function search(index: number, events: ReceiverEvent[]): void {
    const scores = patternScores(index)
    level = Math.max(...scores)
    if (level >= SYNC_THRESHOLD) {
      const bits = MODES[scores.indexOf(level)]!
      candidate ??= { peak: 0, bits, hits: [] }
      candidate.hits.push({ index, scores })
      if (level > candidate.peak) {
        candidate.peak = level
        candidate.bits = bits
      }
    } else if (candidate) {
      const { bits, peak } = candidate
      // A real preamble cannot follow another this soon, so the weaker one is an echo.
      const tooSoon = index - lastSync.index < PATTERN_LENGTH * symbolFrames
      if (!tooSoon || peak > lastSync.peak) {
        // Otherwise a fresh preamble always wins: data cannot imitate one.
        reading = lock(candidate)
        lastSync = { index, peak }
        events.push({ type: 'sync', bits, score: peak })
      }
      candidate = null
    }
  }

  function finish(event: ReceiverEvent, events: ReceiverEvent[]): void {
    events.push(event)
    reading = null
  }

  /** End with a failure, blaming a weak signal if too many tones were unclear. */
  function fail(reason: FailureReason, { clear }: Reading, events: ReceiverEvent[]): void {
    const unclear = clear.filter((isClear) => !isClear).length
    const weak = unclear > clear.length * WEAK_SHARE
    finish({ type: 'failure', reason: weak ? 'weak-signal' : reason }, events)
  }

  function isLost({ clear }: Reading): boolean {
    const recent = clear.slice(-LOST_WINDOW)
    return recent.length === LOST_WINDOW && recent.filter(Boolean).length <= LOST_MAX_CLEAR
  }

  function withoutEcho({ index, powers }: ToneFrame): Float32Array {
    const slot = index % recent.length
    const earlier = recent[slot]
    recent[slot] = powers
    if (!earlier) return powers
    return powers.map((power, i) => Math.max(0, power - echoSubtraction * earlier[i]!))
  }

  function read(
    current: Reading,
    { index, powers }: ToneFrame,
    clean: Float32Array,
    events: ReceiverEvent[],
  ): void {
    const { bits, symbols } = current
    if (index !== Math.round(current.firstSymbol + symbols.length * symbolFrames)) return

    const symbol = readSymbol(clean, powers, bits)
    symbols.push(symbol.value)
    current.clear.push(symbol.contrast >= CLEAR_CONTRAST)
    events.push({ type: 'symbol', ...symbol })

    if (current.total === null) {
      if (symbols.length * bits < codec.headerLength * 8) return
      const bytes = codec.totalLength(symbolsToBytes(symbols, bits))
      if (bytes === null) return fail('bad-length', current, events)
      current.total = (bytes * 8) / bits
      events.push({ type: 'length', totalSymbols: current.total })
    }
    if (symbols.length < current.total) {
      if (isLost(current)) finish({ type: 'failure', reason: 'signal-lost' }, events)
      return
    }

    const decoded = codec.decode(symbolsToBytes(symbols, bits))
    if (!decoded) return fail('uncorrectable', current, events)
    const result = decodeFrame(decoded.frame)
    if (result.ok) {
      const { corrected } = decoded
      finish({ type: 'message', text: result.text, corrected }, events)
    } else fail(result.reason, current, events)
  }

  function push(frame: ToneFrame): ReceiverEvent[] {
    const events: ReceiverEvent[] = []
    const clean = withoutEcho(frame)
    leans[frame.index % leans.length] = pilotLean(clean)
    search(frame.index, events)
    if (reading) read(reading, frame, clean, events)
    return events
  }

  return {
    push,
    /** Sync score of the latest frame, for the debug view. */
    syncLevel: () => level,
    isReading: () => reading !== null,
  }
}
