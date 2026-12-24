import { CRC_BYTES, LENGTH_BYTES, MAX_PAYLOAD_BYTES } from './config'
import { crc16 } from './crc16'

export type FrameError = 'bad-length' | 'bad-checksum' | 'bad-text'
export type FrameResult = { ok: true; text: string } | { ok: false; reason: FrameError }

export function payloadByteLength(text: string): number {
  return new TextEncoder().encode(text).length
}

/** Total frame size for a payload length, or null if the length is not allowed. */
export function frameLength(payloadBytes: number): number | null {
  if (payloadBytes < 1 || payloadBytes > MAX_PAYLOAD_BYTES) return null
  return LENGTH_BYTES + payloadBytes + CRC_BYTES
}

/** Length byte, UTF-8 payload, then a big-endian CRC over both. */
export function encodeFrame(text: string): Uint8Array {
  const payload = new TextEncoder().encode(text)
  const size = frameLength(payload.length)
  if (size === null) {
    throw new RangeError(`Message must be 1 to ${MAX_PAYLOAD_BYTES} bytes, got ${payload.length}`)
  }
  const frame = new Uint8Array(size)
  frame[0] = payload.length
  frame.set(payload, LENGTH_BYTES)
  new DataView(frame.buffer).setUint16(size - CRC_BYTES, crc16(frame.subarray(0, size - CRC_BYTES)))
  return frame
}

export function decodeFrame(frame: Uint8Array): FrameResult {
  if (frame.length === 0 || frameLength(frame[0]!) !== frame.length) {
    return { ok: false, reason: 'bad-length' }
  }
  const body = frame.subarray(0, frame.length - CRC_BYTES)
  const received = (frame[frame.length - 2]! << 8) | frame[frame.length - 1]!
  if (crc16(body) !== received) return { ok: false, reason: 'bad-checksum' }
  try {
    const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
    return { ok: true, text: decoder.decode(body.subarray(LENGTH_BYTES)) }
  } catch {
    return { ok: false, reason: 'bad-text' }
  }
}
