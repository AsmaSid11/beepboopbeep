import { random } from './helpers'

export interface Room {
  /** Seconds for the echo to fade by 60 dB. Bedrooms are about 0.4, bare rooms 0.8. */
  rt60: number
  /** Echo energy relative to the direct sound, in dB. Rises with distance. */
  echoDb: number
  /** Second-harmonic distortion as a fraction of amplitude. */
  distortion: number
}

/** A crude speaker, room and mic: distortion, then loss of low tones, then echo. */
export function throughRoom(
  signal: Float32Array,
  sampleRate: number,
  { rt60, echoDb, distortion }: Room,
  seed: number,
): Float32Array {
  const next = random(seed)
  const driven = signal.map((x) => x + distortion * 2 * x * x)
  // Small speakers lose low tones: a one-pole high-pass near 2.5 kHz.
  const pole = Math.exp((-2 * Math.PI * 2500) / sampleRate)
  const speaker = new Float32Array(signal.length)
  for (let i = 1; i < speaker.length; i++) {
    speaker[i] = pole * (speaker[i - 1]! + driven[i]! - driven[i - 1]!)
  }
  // Sparse random echoes with exponential decay sound and measure like a diffuse room.
  const taps = Array.from({ length: Math.ceil(rt60 * 200) }, () => {
    const seconds = 0.002 + next() * rt60
    const gain = 10 ** ((-3 * seconds) / rt60) * (next() < 0.5 ? -1 : 1)
    return { delay: Math.round(seconds * sampleRate), gain }
  })
  const energy = taps.reduce((sum, { gain }) => sum + gain * gain, 0)
  const scale = Math.sqrt(10 ** (echoDb / 10) / energy)
  const out = new Float32Array(signal.length + Math.ceil(rt60 * sampleRate))
  out.set(speaker)
  for (const { delay, gain } of taps) {
    for (let i = 0; i < speaker.length; i++) out[i + delay]! += gain * scale * speaker[i]!
  }
  return out
}
