import { describe, expect, it } from 'vitest'
import { dataTones, MODES, SYMBOL_SECONDS, syncPattern } from '../src/lib/config'
import { buildSchedule } from '../src/lib/schedule'
import { renderSchedule } from '../src/lib/synth'
import { channel, failures, messages, receive, transmit } from './helpers'
import { throughRoom } from './room'

const RATE = 48000

describe.each(MODES)('%i bits: never shows unverified text', (bits) => {
  it.each([
    [3, true],
    [6, false],
  ])('with %i wrong bytes, repaired: %s', (wrongBytes, repairable) => {
    const { frequencies, durationSeconds } = buildSchedule('hello', bits)
    const damaged = [...frequencies]
    for (let byte = 0; byte < wrongBytes; byte++) {
      // One tone in every other byte, starting after the three length copies.
      const at = syncPattern(bits).length + ((3 + 2 * byte) * 8) / bits
      damaged[at] = dataTones(bits).find((tone) => tone !== damaged[at])!
    }
    const audio = renderSchedule({ frequencies: damaged, durationSeconds }, RATE)
    const events = receive(channel(audio, RATE), RATE)
    expect(messages(events)).toEqual(repairable ? ['hello'] : [])
    expect(failures(events)).toEqual(repairable ? [] : ['uncorrectable'])
  })

  it.each([10, Infinity])('stops early when the audio is cut off, at %f dB SNR', (snrDb) => {
    const text = 'hello out there everyone'
    const signal = transmit(text, bits, RATE)
    const cut = signal.slice(0, Math.floor(3 * RATE))
    const tailSeconds = 2.5
    const events = receive(channel(cut, RATE, { snrDb, tailSeconds }), RATE)
    expect(messages(events)).toEqual([])
    expect(failures(events)).toEqual(['signal-lost'])
  })

  it('blames a weak signal when the tones sink into the noise', () => {
    // 16 tones lasts longest here: its repairs cover more airtime per wrong tone.
    const fadeDb = bits === 4 ? 11 : 10
    const signal = transmit('a slightly longer message to lose', bits, RATE)
    const data = syncPattern(bits).length * SYMBOL_SECONDS * RATE
    const faded = signal.map((x, i) => (i < data ? x : x * 10 ** (-fadeDb / 20)))
    const events = receive(channel(faded, RATE, { snrDb: -11, seed: 2 }), RATE)
    expect(messages(events)).toEqual([])
    expect(failures(events)).toEqual(['weak-signal'])
  })

  it('recovers from an interrupted message when a new one starts', () => {
    const first = transmit('interrupted', bits, RATE).slice(0, Math.floor(3.05 * RATE))
    const second = transmit('hello', bits, RATE)
    const both = new Float32Array(first.length + second.length)
    both.set(first)
    both.set(second, first.length)
    expect(messages(receive(channel(both, RATE, { snrDb: 10 }), RATE))).toEqual(['hello'])
  })
})

it('decodes two messages in a row, in different modes', () => {
  const parts = [transmit('one', 4, RATE), transmit('two', 2, RATE)]
  const audio = new Float32Array(parts[0]!.length + parts[1]!.length)
  audio.set(parts[0]!)
  audio.set(parts[1]!, parts[0]!.length)
  expect(messages(receive(channel(audio, RATE), RATE))).toEqual(['one', 'two'])
})

it('stays quiet through silence and a steady tone', () => {
  expect(receive(new Float32Array(5 * RATE), RATE)).toEqual([])
  const hum = Float32Array.from({ length: 5 * RATE }, (_, i) =>
    Math.sin((2 * Math.PI * 1300 * i) / RATE),
  )
  expect(receive(hum, RATE)).toEqual([])
})

it.each([8, 10, 12])('does not mistake an echo of the preamble for a new one (room %i)', (seed) => {
  const room = { rt60: 0.4, echoDb: 0, distortion: 0.05 }
  const audio = throughRoom(transmit('abc', 1, 16000), 16000, room, seed)
  expect(messages(receive(channel(audio, 16000, { seed, snrDb: 10 }), 16000))).toEqual(['abc'])
})
