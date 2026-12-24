import type { BitsPerSymbol } from '../src/lib/config'
import { createToneAnalyzer } from '../src/lib/goertzel'
import { createReceiver, type ReceiverEvent } from '../src/lib/receiver'
import { buildSchedule } from '../src/lib/schedule'
import { renderSchedule } from '../src/lib/synth'

/** Seeded generator (mulberry32), so every "random" test is repeatable. */
export function random(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
  }
}

export const AMPLITUDE = 0.5

/** Surround the signal with silence, then add white noise at a full-band SNR. */
export function channel(
  signal: Float32Array,
  sampleRate: number,
  options: { seed?: number; snrDb?: number; tailSeconds?: number } = {},
): Float32Array {
  const { seed = 1, snrDb = Infinity, tailSeconds = 0.3 } = options
  const next = random(seed)
  const lead = Math.floor((0.05 + next()) * sampleRate)
  const out = new Float32Array(lead + signal.length + Math.floor(tailSeconds * sampleRate))
  out.set(signal, lead)
  if (snrDb !== Infinity) {
    const rms = AMPLITUDE / Math.SQRT2 / 10 ** (snrDb / 20)
    for (let i = 0; i < out.length; i++) {
      out[i]! += rms * Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next())
    }
  }
  return out
}

export function transmit(text: string, bits: BitsPerSymbol, sampleRate: number): Float32Array {
  return renderSchedule(buildSchedule(text, bits), sampleRate, AMPLITUDE)
}

/** Run audio through the real receive path in 128-sample blocks, as an AudioWorklet does. */
export function receive(audio: Float32Array, sampleRate: number): ReceiverEvent[] {
  const analyzer = createToneAnalyzer(sampleRate)
  const receiver = createReceiver(analyzer.timing)
  const events: ReceiverEvent[] = []
  for (let i = 0; i < audio.length; i += 128) {
    for (const frame of analyzer.push(audio.subarray(i, i + 128))) {
      events.push(...receiver.push(frame))
    }
  }
  return events
}

export function messages(events: ReceiverEvent[]): string[] {
  return events.flatMap((event) => (event.type === 'message' ? [event.text] : []))
}

export function failures(events: ReceiverEvent[]): string[] {
  return events.flatMap((event) => (event.type === 'failure' ? [event.reason] : []))
}
