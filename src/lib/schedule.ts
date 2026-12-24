import { defaultCodec, type Codec } from './codec'
import {
  dataTones,
  PILOT_HIGH_HZ,
  PILOT_LOW_HZ,
  SYMBOL_SECONDS,
  syncPattern,
  type BitsPerSymbol,
} from './config'
import { encodeFrame } from './frame'
import { bytesToSymbols } from './symbols'

export interface ToneSchedule {
  /** One frequency per symbol, each lasting SYMBOL_SECONDS. */
  readonly frequencies: readonly number[]
  readonly durationSeconds: number
}

/** Turn text into the exact tones to play. Throws RangeError if the size is invalid. */
export function buildSchedule(
  text: string,
  bits: BitsPerSymbol,
  codec: Codec = defaultCodec,
): ToneSchedule {
  const tones = dataTones(bits)
  const symbols = bytesToSymbols(codec.encode(encodeFrame(text)), bits)
  const frequencies = [
    ...syncPattern(bits).map((high) => (high ? PILOT_HIGH_HZ : PILOT_LOW_HZ)),
    ...symbols.map((symbol) => tones[symbol]!),
  ]
  return { frequencies, durationSeconds: frequencies.length * SYMBOL_SECONDS }
}
