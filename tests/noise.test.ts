import { expect, it } from 'vitest'
import { channel, receive } from './helpers'

const RATE = 48000

it('never syncs on two minutes of noise', () => {
  const noise = channel(new Float32Array(120 * RATE), RATE, { seed: 11, snrDb: 0 })
  expect(receive(noise, RATE)).toEqual([])
})
