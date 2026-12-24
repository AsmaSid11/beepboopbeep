import type { BitsPerSymbol } from './config'

/** Split bytes into symbols, most significant bits first. */
export function bytesToSymbols(bytes: Uint8Array, bits: BitsPerSymbol): number[] {
  const mask = 2 ** bits - 1
  const symbols: number[] = []
  for (const byte of bytes) {
    for (let shift = 8 - bits; shift >= 0; shift -= bits) symbols.push((byte >> shift) & mask)
  }
  return symbols
}

/** Inverse of bytesToSymbols. Trailing symbols that do not fill a byte are dropped. */
export function symbolsToBytes(symbols: readonly number[], bits: BitsPerSymbol): Uint8Array {
  const perByte = 8 / bits
  const bytes = new Uint8Array(Math.floor(symbols.length / perByte))
  for (let i = 0; i < bytes.length * perByte; i++) {
    const index = Math.floor(i / perByte)
    bytes[index] = (bytes[index]! << bits) | symbols[i]!
  }
  return bytes
}
