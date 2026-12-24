import { describe, expect, it } from 'vitest'
import {
  ANALYSIS_TONES,
  dataTones,
  MODES,
  SYNC_THRESHOLD,
  syncPattern,
} from '../src/lib/config'
import { crc16 } from '../src/lib/crc16'
import { decodeFrame, encodeFrame } from '../src/lib/frame'
import { createToneAnalyzer } from '../src/lib/goertzel'
import { buildSchedule } from '../src/lib/schedule'
import { bytesToSymbols, symbolsToBytes } from '../src/lib/symbols'
import { renderSchedule } from '../src/lib/synth'

describe('crc16', () => {
  it('matches the published CCITT-FALSE check value', () => {
    expect(crc16(new TextEncoder().encode('123456789'))).toBe(0x29b1)
    expect(crc16(new Uint8Array())).toBe(0xffff)
  })
})

describe('frame', () => {
  it.each(['a', 'hello', '👋🏽 héllo 世界', '\uFEFFbom', 'x'.repeat(140), '👋'.repeat(35)])(
    'round trips %j',
    (text) => expect(decodeFrame(encodeFrame(text))).toEqual({ ok: true, text }),
  )

  it('lays out length, payload, then big-endian CRC', () => {
    const frame = encodeFrame('hi')
    expect([...frame.subarray(0, 3)]).toEqual([2, 0x68, 0x69])
    expect((frame[3]! << 8) | frame[4]!).toBe(crc16(frame.subarray(0, 3)))
  })

  it('rejects empty and oversized messages, counting bytes', () => {
    expect(() => encodeFrame('')).toThrow(RangeError)
    expect(() => encodeFrame('x'.repeat(141))).toThrow(RangeError)
    expect(() => encodeFrame('👋'.repeat(36))).toThrow(RangeError)
  })

  it('rejects every single-bit error', () => {
    const frame = encodeFrame('hello')
    for (let bit = 0; bit < frame.length * 8; bit++) {
      const damaged = frame.slice()
      damaged[bit >> 3]! ^= 0x80 >> (bit & 7)
      expect(decodeFrame(damaged).ok).toBe(false)
    }
  })

  it('rejects invalid UTF-8 even when the checksum is right', () => {
    const body = [1, 0xff]
    const crc = crc16(Uint8Array.from(body))
    expect(decodeFrame(Uint8Array.from([...body, crc >> 8, crc & 0xff]))).toEqual({
      ok: false,
      reason: 'bad-text',
    })
  })
})

describe.each(MODES)('%i bits per symbol', (bits) => {
  it('round trips every byte value', () => {
    const bytes = Uint8Array.from({ length: 256 }, (_, i) => i)
    const symbols = bytesToSymbols(bytes, bits)
    expect(symbols).toHaveLength(2048 / bits)
    expect(symbolsToBytes(symbols, bits)).toEqual(bytes)
  })

  it('uses tones that the analyzer measures, across the full range', () => {
    const tones = dataTones(bits)
    expect([tones.length, tones[0], tones.at(-1)]).toEqual([2 ** bits, 1500, 3000])
    for (const tone of tones) expect(ANALYSIS_TONES).toContain(tone)
  })
})

describe('sync patterns', () => {
  it('cannot be confused with each other at any time shift', () => {
    const patterns = MODES.map((bits) => syncPattern(bits).map((high) => (high ? 1 : -1)))
    let worst = 0
    patterns.forEach((a, m) =>
      patterns.forEach((b, k) => {
        for (let shift = 1 - a.length; shift < a.length; shift++) {
          if (m === k && shift === 0) continue
          const sum = a.reduce((total, sign, i) => total + sign * (b[i + shift] ?? 0), 0)
          worst = Math.max(worst, sum / a.length)
        }
      }),
    )
    expect(worst).toBeCloseTo(8 / 14)
    expect(worst).toBeLessThan(SYNC_THRESHOLD - 0.1)
  })
})

describe('schedule and synth', () => {
  it.each([
    [1, 15.0, 147.0],
    [2, 8.2, 74.2],
    [4, 4.8, 37.8],
  ] as const)('has the documented airtime at %i bits', (bits, hello, longest) => {
    expect(buildSchedule('hello', bits).durationSeconds).toBeCloseTo(hello)
    expect(buildSchedule('x'.repeat(140), bits).durationSeconds).toBeCloseTo(longest)
  })

  it('has no clicks: no sample jumps more than the fastest tone allows', () => {
    const audio = renderSchedule(buildSchedule('hello', 4), 48000, 0.5)
    const limit = 0.5 * 2 * Math.PI * (3000 / 48000) * 1.01
    let largest = Math.max(Math.abs(audio[0]!), Math.abs(audio.at(-1)!))
    for (let i = 1; i < audio.length; i++) {
      largest = Math.max(largest, Math.abs(audio[i]! - audio[i - 1]!))
    }
    expect(largest).toBeLessThan(limit)
  })
})

describe('tone analyzer', () => {
  it.each([16000, 44100, 48000, 96000])('isolates each tone at %i Hz', (sampleRate) => {
    ANALYSIS_TONES.forEach((tone, toneIndex) => {
      const audio = Float32Array.from(
        { length: sampleRate * 0.07 },
        (_, i) => 0.5 * Math.sin((2 * Math.PI * tone * i) / sampleRate),
      )
      const { powers } = createToneAnalyzer(sampleRate).push(audio)[0]!
      expect(powers[toneIndex]).toBeCloseTo(0.25, 2)
      powers.forEach((power, i) => {
        if (i !== toneIndex) expect(power).toBeLessThan(0.25 / 1000)
      })
    })
  })

  it('gives the same frames whatever the chunk size', () => {
    const audio = renderSchedule(buildSchedule('a', 4), 44100)
    const whole = createToneAnalyzer(44100).push(audio)
    const chunked = createToneAnalyzer(44100)
    const pieces = []
    for (let i = 0; i < audio.length; i += 997) pieces.push(...chunked.push(audio.subarray(i, i + 997)))
    expect(pieces).toEqual(whole)
  })

  it('refuses a sample rate that cannot carry the tones', () => {
    expect(() => createToneAnalyzer(6000)).toThrow(RangeError)
  })
})
