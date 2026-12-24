import { expect, it } from 'vitest'
import { recordEvent, toneErrors, type Attempt } from '../src/lib/attempts'
import { dataTones, syncPattern } from '../src/lib/config'
import { buildSchedule } from '../src/lib/schedule'
import { renderSchedule } from '../src/lib/synth'
import { channel, receive } from './helpers'

function log(frequencies: readonly number[]): Attempt[] {
  const audio = renderSchedule({ frequencies, durationSeconds: frequencies.length * 0.1 }, 48000)
  return receive(channel(audio, 48000), 48000).reduce<Attempt[]>(recordEvent, [])
}

it('logs a decoded message with no tone errors', () => {
  const [attempt, ...rest] = log(buildSchedule('hello', 4).frequencies)
  expect(rest).toEqual([])
  expect(attempt).toMatchObject({ bits: 4, outcome: 'decoded', text: 'hello', totalSymbols: 34, corrected: 0 })
  expect(toneErrors(attempt!, 'hello')).toEqual([])
})

it('pinpoints a wrong tone that error correction repaired', () => {
  const frequencies = [...buildSchedule('hello', 4).frequencies]
  const at = syncPattern(4).length + 5
  const sent = frequencies[at]!
  const heard = dataTones(4).find((tone) => tone !== sent)!
  frequencies[at] = heard
  const [attempt] = log(frequencies)
  expect(attempt).toMatchObject({ outcome: 'decoded', text: 'hello' })
  expect(toneErrors(attempt!, 'hello')).toEqual([{ position: 5, sent, heard }])
})

it('does not compare tones with a message of another length', () => {
  const [attempt] = log(buildSchedule('something else', 4).frequencies)
  expect(toneErrors(attempt!, 'hello')).toBeNull()
})

it('marks a message as interrupted when another preamble arrives', () => {
  const { frequencies } = buildSchedule('hello', 2)
  const attempts = log([...frequencies.slice(0, 30), ...frequencies])
  expect(attempts.map((attempt) => attempt.outcome)).toEqual(['interrupted', 'decoded'])
})
