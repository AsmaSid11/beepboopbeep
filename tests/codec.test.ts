import { describe, expect, it } from 'vitest'
import { reedSolomonCodec } from '../src/lib/codec'
import { encodeFrame } from '../src/lib/frame'
import { rsDecode, rsEncode } from '../src/lib/reedSolomon'
import { random } from './helpers'

/** Change `count` different bytes, each to a different value. */
function damage(bytes: Uint8Array, count: number, next: () => number, from = 0): Uint8Array {
  const out = bytes.slice()
  const positions = new Set<number>()
  while (positions.size < count) positions.add(from + Math.floor(next() * (out.length - from)))
  for (const at of positions) out[at]! ^= 1 + Math.floor(next() * 255)
  return out
}

describe('Reed-Solomon', () => {
  it('matches the published QR code example', () => {
    // "HELLO WORLD" as a version 1-M QR code: 16 data bytes, 10 parity bytes.
    const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17]
    const parity = [196, 35, 39, 119, 235, 215, 231, 226, 93, 23]
    expect([...rsEncode(Uint8Array.from(data), 10)]).toEqual([...data, ...parity])
  })

  it.each([
    [8, 6],
    [40, 10],
    [143, 36],
  ])('repairs up to half the parity count (%i data, %i parity)', (length, parity) => {
    const next = random(length)
    for (let trial = 0; trial < 200; trial++) {
      const data = Uint8Array.from({ length }, () => Math.floor(next() * 256))
      const errors = trial % (parity / 2 + 1)
      const received = damage(rsEncode(data, parity), errors, next)
      expect(rsDecode(received, parity)).toEqual({ data, corrected: errors })
    }
  })

  it('refuses hopeless codewords', () => {
    const next = random(5)
    const codeword = rsEncode(new Uint8Array(143), 36)
    for (let trial = 0; trial < 100; trial++) {
      expect(rsDecode(damage(codeword, 60, next), 36)).toBeNull()
    }
  })
})

describe('Reed-Solomon codec', () => {
  it('survives any one damaged copy of the length', () => {
    const frame = encodeFrame('hello')
    const coded = reedSolomonCodec.encode(frame)
    for (let copy = 0; copy < 3; copy++) {
      const received = coded.slice()
      received[copy]! ^= 0xff
      expect(reedSolomonCodec.totalLength(received.subarray(0, 3))).toBe(coded.length)
      expect(reedSolomonCodec.decode(received)).toEqual({ frame, corrected: 0 })
    }
  })

  it('repairs a burst in the longest message', () => {
    const frame = encodeFrame('x'.repeat(140))
    const received = reedSolomonCodec.encode(frame)
    for (let i = 50; i < 68; i++) received[i]! ^= 0x5a
    expect(reedSolomonCodec.decode(received)).toEqual({ frame, corrected: 18 })
  })
})
