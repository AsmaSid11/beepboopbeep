import { it } from 'vitest'
import { plainCodec, reedSolomonCodec } from '../src/lib/codec'
import type { BitsPerSymbol } from '../src/lib/config'
import { createToneAnalyzer } from '../src/lib/goertzel'
import { createReceiver } from '../src/lib/receiver'
import { buildSchedule } from '../src/lib/schedule'
import { renderSchedule } from '../src/lib/synth'
import { AMPLITUDE, channel, messages } from '../tests/helpers'
import { throughRoom } from '../tests/room'

// A low rate keeps this quick. The receiver behaves the same at any rate.
const RATE = 16000
const TRIALS = 20
const CODECS = [
  ['plain', plainCodec],
  ['Reed-Solomon', reedSolomonCodec],
] as const

const ROOMS = [
  ['close, distorted', { rt60: 0.4, echoDb: -6, distortion: 0.3 }],
  ['mid bedroom', { rt60: 0.4, echoDb: 0, distortion: 0.05 }],
  ['across a bedroom', { rt60: 0.4, echoDb: 3, distortion: 0.05 }],
  ['across a bare room', { rt60: 0.8, echoDb: 3, distortion: 0.05 }],
] as const

/** Decode rate through simulated rooms, without and with error correction. */
export function reportRooms(bits: BitsPerSymbol) {
  it(`${bits} bits`, () => {
    // Longer text at higher rates, so every mode sends 80 payload tones.
    const text = 'The quick brown fox jumps over 13 lazy dog'.slice(0, 10 * bits)
    for (const [name, room] of ROOMS) {
      const cells = CODECS.map(([codecName, codec]) => {
        const signal = renderSchedule(buildSchedule(text, bits, codec), RATE, AMPLITUDE)
        let decoded = 0
        for (let seed = 1; seed <= TRIALS; seed++) {
          const audio = channel(throughRoom(signal, RATE, room, seed), RATE, { seed, snrDb: 10 })
          const analyzer = createToneAnalyzer(RATE)
          const receiver = createReceiver(analyzer.timing, codec)
          if (messages(analyzer.push(audio).flatMap(receiver.push)).includes(text)) decoded++
        }
        return `${codecName}: ${decoded}/${TRIALS}`
      })
      console.log(`${bits} bits, ${name}  |  ${cells.join('  ')}`)
    }
  })
}
