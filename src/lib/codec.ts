import { LENGTH_BYTES, LENGTH_COPIES, MIN_PARITY_BYTES, PARITY_SHARE } from './config'
import { frameLength } from './frame'
import { rsDecode, rsEncode } from './reedSolomon'

/** Sits between the frame and the symbols, so error correction can change on its own. */
export interface Codec {
  /** Coded bytes needed before the total length is known. */
  readonly headerLength: number
  encode(frame: Uint8Array): Uint8Array
  /** Total coded length, or null if the header is invalid. */
  totalLength(header: Uint8Array): number | null
  /** The frame and how many bytes were repaired, or null if there were too many errors. */
  decode(coded: Uint8Array): { frame: Uint8Array; corrected: number } | null
}

/** No error correction. Kept for comparison in reports. */
export const plainCodec: Codec = {
  headerLength: LENGTH_BYTES,
  encode: (frame) => frame,
  totalLength: (header) => frameLength(header[0]!),
  decode: (coded) => ({ frame: coded, corrected: 0 }),
}

function parityFor(frameBytes: number): number {
  return Math.max(MIN_PARITY_BYTES, 2 * Math.ceil((frameBytes * PARITY_SHARE) / 2))
}

/** Bit-by-bit majority of the length copies. */
function votedLength(header: Uint8Array): number {
  const [a = 0, b = 0, c = 0] = header
  return (a & b) | (a & c) | (b & c)
}

/**
 * The length three times, then the unchanged frame with Reed-Solomon parity. The length
 * needs its own protection, because it says where the parity is. The frame's CRC still
 * has the final say, so a wrong repair is not shown.
 */
export const reedSolomonCodec: Codec = {
  headerLength: LENGTH_COPIES,
  encode(frame) {
    const codeword = rsEncode(frame, parityFor(frame.length))
    const coded = new Uint8Array(LENGTH_COPIES + codeword.length)
    coded.fill(frame[0]!, 0, LENGTH_COPIES)
    coded.set(codeword, LENGTH_COPIES)
    return coded
  },
  totalLength(header) {
    const size = frameLength(votedLength(header))
    return size === null ? null : LENGTH_COPIES + size + parityFor(size)
  },
  decode(coded) {
    const size = frameLength(votedLength(coded))
    if (size === null) return null
    const result = rsDecode(coded.subarray(LENGTH_COPIES), parityFor(size))
    return result && { frame: result.data, corrected: result.corrected }
  },
}

/** What both devices use. */
export const defaultCodec = reedSolomonCodec
