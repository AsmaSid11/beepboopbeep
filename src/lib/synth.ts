import { FADE_SECONDS, SYMBOL_SECONDS } from './config'
import type { ToneSchedule } from './schedule'

/** Render a schedule to samples with continuous phase, as one oscillator would play it. */
export function renderSchedule(
  schedule: ToneSchedule,
  sampleRate: number,
  amplitude = 0.5,
): Float32Array {
  const samples = new Float32Array(Math.round(schedule.durationSeconds * sampleRate))
  const fade = FADE_SECONDS * sampleRate
  let phase = 0
  for (let i = 0; i < samples.length; i++) {
    const symbol = Math.min(
      Math.floor(i / (SYMBOL_SECONDS * sampleRate)),
      schedule.frequencies.length - 1,
    )
    const gain = Math.min(1, i / fade, (samples.length - 1 - i) / fade)
    samples[i] = amplitude * gain * Math.sin(phase)
    phase = (phase + (2 * Math.PI * schedule.frequencies[symbol]!) / sampleRate) % (2 * Math.PI)
  }
  return samples
}
