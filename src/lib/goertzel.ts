import { ANALYSIS_TONES, HOP_SECONDS, WINDOW_SECONDS } from './config'

/** Goertzel coefficient for a frequency, which need not sit on an FFT bin. */
export function goertzelCoefficient(frequency: number, sampleRate: number): number {
  return 2 * Math.cos((2 * Math.PI * frequency) / sampleRate)
}

/**
 * Power at each coefficient's frequency in an already windowed block. Runs three
 * tones per pass: each step waits on the previous one, so a lone tone leaves the
 * CPU mostly idle.
 */
export function goertzelPowers(block: Float64Array, coefficients: readonly number[]): Float32Array {
  const powers = new Float32Array(coefficients.length)
  for (let t = 0; t < coefficients.length; t += 3) {
    const ca = coefficients[t]!
    const cb = coefficients[t + 1] ?? 0
    const cc = coefficients[t + 2] ?? 0
    let a1 = 0, a2 = 0, b1 = 0, b2 = 0, c1 = 0, c2 = 0
    for (let i = 0; i < block.length; i++) {
      const x = block[i]!
      const a0 = x + ca * a1 - a2
      const b0 = x + cb * b1 - b2
      const c0 = x + cc * c1 - c2
      a2 = a1
      a1 = a0
      b2 = b1
      b1 = b0
      c2 = c1
      c1 = c0
    }
    // Writes past the end of a typed array are ignored, which covers a partial last group.
    powers[t] = a1 * a1 + a2 * a2 - ca * a1 * a2
    powers[t + 1] = b1 * b1 + b2 * b2 - cb * b1 * b2
    powers[t + 2] = c1 * c1 + c2 * c2 - cc * c1 * c2
  }
  return powers
}

export interface ToneFrame {
  /** Consecutive from 0. The frame's centre is (index * hop + window / 2) samples in. */
  readonly index: number
  /** Power per ANALYSIS_TONES entry. A full-scale sine reads 1. */
  readonly powers: Float32Array
}

export interface AnalyzerTiming {
  readonly sampleRate: number
  readonly hopSamples: number
  readonly windowSamples: number
}

export function analyzerTiming(sampleRate: number): AnalyzerTiming {
  const highest = Math.max(...ANALYSIS_TONES)
  if (!(sampleRate > highest * 2.2)) {
    throw new RangeError(`Sample rate ${sampleRate} Hz is too low for ${highest} Hz tones`)
  }
  return {
    sampleRate,
    hopSamples: Math.round(HOP_SECONDS * sampleRate),
    windowSamples: Math.round(WINDOW_SECONDS * sampleRate),
  }
}

/** Accepts audio in chunks of any size and returns the tone frames they complete. */
export function createToneAnalyzer(sampleRate: number) {
  const timing = analyzerTiming(sampleRate)
  const { hopSamples, windowSamples } = timing
  const hann = Float32Array.from(
    { length: windowSamples },
    (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / windowSamples),
  )
  // A sine of amplitude A gives |X| = A * sum(window) / 2, and the Hann sum is N / 2.
  const scale = 4 / windowSamples
  const coefficients = ANALYSIS_TONES.map((tone) => goertzelCoefficient(tone, sampleRate))
  const buffer = new Float32Array(windowSamples)
  const block = new Float64Array(windowSamples)
  let filled = 0
  let index = 0

  function push(samples: Float32Array): ToneFrame[] {
    const frames: ToneFrame[] = []
    let read = 0
    while (read < samples.length) {
      const take = Math.min(windowSamples - filled, samples.length - read)
      buffer.set(samples.subarray(read, read + take), filled)
      filled += take
      read += take
      if (filled < windowSamples) break
      for (let i = 0; i < windowSamples; i++) block[i] = buffer[i]! * hann[i]! * scale
      frames.push({ index: index++, powers: goertzelPowers(block, coefficients) })
      buffer.copyWithin(0, hopSamples)
      filled = windowSamples - hopSamples
    }
    return frames
  }

  return { timing, push }
}
