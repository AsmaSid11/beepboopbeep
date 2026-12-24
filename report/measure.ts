import { it } from 'vitest'
import type { BitsPerSymbol } from '../src/lib/config'
import { channel, messages, receive, transmit } from '../tests/helpers'

const RATE = 48000
// Everything decodes above this range, so only the breaking point is measured.
const SNRS = [-16, -18, -20]

/** Decode rate for one mode as white noise rises. One file per mode, run in parallel. */
export function reportNoise(bits: BitsPerSymbol) {
  it(`${bits} bits`, () => {
    const cases = [
      ['hello', 'hello', 20],
      ['140 bytes', 'x7'.repeat(70), 4 * bits],
    ] as const
    for (const [name, text, trials] of cases) {
      const signal = transmit(text, bits, RATE)
      const cells = SNRS.map((snrDb) => {
        let passed = 0
        for (let seed = 1; seed <= trials; seed++) {
          const events = receive(channel(signal, RATE, { seed: seed * 101, snrDb }), RATE)
          if (messages(events)[0] === text) passed++
        }
        return `${snrDb} dB: ${passed}/${trials}`
      })
      console.log(`${bits} bits, ${name}  |  ${cells.join('  ')}`)
    }
  })
}
