import { describe, expect, it } from 'vitest'
import type { BitsPerSymbol } from '../src/lib/config'
import { channel, failures, messages, random, receive, transmit } from './helpers'

const LONGEST = 'The quick brown fox jumps over 13 lazy dogs. '.repeat(4).slice(0, 140)

/** Shared by one test file per mode and rate, so Vitest runs them in parallel. */
export function describeRoundTrips(bits: BitsPerSymbol, rate: 44100 | 48000) {
  describe(`${bits} bits at ${rate} Hz`, () => {
    // SNR is signal against white noise across the whole band.
    it.each([Infinity, 10, 0, -6])('decodes at %f dB SNR from random offsets', (snrDb) => {
      const signal = transmit('hello', bits, rate)
      for (let seed = 1; seed <= 8; seed++) {
        const events = receive(channel(signal, rate, { seed, snrDb }), rate)
        expect(messages(events), `seed ${seed}`).toEqual(['hello'])
        expect(failures(events), `seed ${seed}`).toEqual([])
      }
    })

    it('decodes emoji and accents', () => {
      const text = '👋🏽 héllo 世界'
      expect(messages(receive(channel(transmit(text, bits, rate), rate), rate))).toEqual([text])
    })

    it.each([-100, 100])('decodes the longest message with %i ppm clock drift', (ppm) => {
      const signal = transmit(LONGEST, bits, rate * (1 + ppm / 1e6))
      const audio = channel(signal, rate, { seed: 3, snrDb: 0 })
      expect(messages(receive(audio, rate))).toEqual([LONGEST])
    })

    it('decodes through echoes and uneven tone loudness', () => {
      const signal = transmit('hello', bits, rate)
      // Echo taps out to 90 ms, then a filter that favours high tones as small speakers do.
      const echoed = signal.slice()
      const next = random(9)
      for (let tap = 0; tap < 12; tap++) {
        const delay = Math.floor((0.004 + 0.086 * next()) * rate)
        const gain = 0.5 * Math.exp((-3 * delay) / rate / 0.05) * (next() < 0.5 ? -1 : 1)
        for (let i = delay; i < echoed.length; i++) echoed[i]! += gain * signal[i - delay]!
      }
      const filtered = echoed.map((sample, i) => (sample - 0.9 * (echoed[i - 1] ?? 0)) * 2)
      const audio = channel(filtered, rate, { seed: 5, snrDb: 10 })
      expect(messages(receive(audio, rate))).toEqual(['hello'])
    })

    it('decodes audio from a device running at the other rate', () => {
      const from = rate === 44100 ? 48000 : 44100
      const to = rate
      const source = transmit('hello', bits, from)
      const resampled = new Float32Array(Math.floor(((source.length - 1) * to) / from))
      for (let i = 0; i < resampled.length; i++) {
        const at = (i * from) / to
        const left = Math.floor(at)
        resampled[i] = source[left]! * (left + 1 - at) + source[left + 1]! * (at - left)
      }
      expect(messages(receive(channel(resampled, to), to))).toEqual(['hello'])
    })
  })
}
