/**
 * Reed-Solomon over GF(256), polynomial 0x11D, generator roots 2^0, 2^1, and so on.
 * N parity bytes repair any N / 2 wrong bytes, wherever they are.
 * Codewords are at most 255 bytes, parity last. Polynomials are highest power first,
 * except where noted.
 */

const EXP = new Uint8Array(510)
const LOG = new Uint8Array(256)
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x
  EXP[i + 255] = x
  LOG[x] = i
  x <<= 1
  if (x & 0x100) x ^= 0x11d
}

const multiply = (a: number, b: number) => (a && b ? EXP[LOG[a]! + LOG[b]!]! : 0)
const divide = (a: number, b: number) => (a ? EXP[LOG[a]! + 255 - LOG[b]!]! : 0)

/** Evaluate a lowest-power-first polynomial. */
function evaluate(polynomial: readonly number[], x: number): number {
  return polynomial.reduceRight((sum, coefficient) => multiply(sum, x) ^ coefficient, 0)
}

export function rsEncode(data: Uint8Array, parityBytes: number): Uint8Array {
  if (data.length + parityBytes > 255) throw new RangeError('Reed-Solomon codeword is too long')
  let generator = [1]
  for (let root = 0; root < parityBytes; root++) {
    const next = [...generator, 0]
    generator.forEach((g, i) => (next[i + 1]! ^= multiply(g, EXP[root]!)))
    generator = next
  }
  const work = new Uint8Array(data.length + parityBytes)
  work.set(data)
  for (let i = 0; i < data.length; i++) {
    const factor = work[i]!
    if (factor) generator.forEach((g, j) => (work[i + j]! ^= multiply(g, factor)))
  }
  work.set(data)
  return work
}

/** Repair a codeword. Returns null if there are too many errors. */
export function rsDecode(
  codeword: Uint8Array,
  parityBytes: number,
): { data: Uint8Array; corrected: number } | null {
  const dataLength = codeword.length - parityBytes
  const syndromesOf = (bytes: Uint8Array) =>
    Array.from({ length: parityBytes }, (_, i) =>
      bytes.reduce((sum, byte) => multiply(sum, EXP[i]!) ^ byte, 0),
    )
  const syndromes = syndromesOf(codeword)
  if (syndromes.every((s) => s === 0)) return { data: codeword.slice(0, dataLength), corrected: 0 }

  // Berlekamp-Massey: find the polynomial (lowest power first) whose roots locate the errors.
  let locator = [1]
  let previous = [1]
  let errors = 0
  let gap = 1
  let scale = 1
  for (let n = 0; n < parityBytes; n++) {
    let discrepancy = 0
    for (let i = 0; i <= errors; i++) {
      discrepancy ^= multiply(locator[i] ?? 0, syndromes[n - i] ?? 0)
    }
    if (discrepancy === 0) {
      gap++
      continue
    }
    const before = locator
    const factor = divide(discrepancy, scale)
    locator = Array.from(
      { length: Math.max(locator.length, previous.length + gap) },
      (_, i) => (before[i] ?? 0) ^ multiply(factor, previous[i - gap] ?? 0),
    )
    if (2 * errors <= n) {
      errors = n + 1 - errors
      previous = before
      scale = discrepancy
      gap = 1
    } else {
      gap++
    }
  }
  if (errors > parityBytes / 2) return null

  // Forney: the evaluator and the locator's derivative give the size of each error.
  const evaluator = Array.from({ length: parityBytes }, (_, power) => {
    let sum = 0
    for (let i = 0; i <= power; i++) sum ^= multiply(locator[i] ?? 0, syndromes[power - i]!)
    return sum
  })
  const derivative = locator.slice(1).map((c, i) => (i % 2 === 0 ? c : 0))
  const repaired = codeword.slice()
  let found = 0
  for (let i = 0; i < codeword.length; i++) {
    const power = codeword.length - 1 - i
    const inverse = EXP[(255 - power) % 255]!
    if (evaluate(locator, inverse) !== 0) continue
    const slope = evaluate(derivative, inverse)
    if (slope === 0) return null
    repaired[i]! ^= multiply(EXP[power]!, divide(evaluate(evaluator, inverse), slope))
    found++
  }
  if (found !== errors || syndromesOf(repaired).some((s) => s !== 0)) return null
  return { data: repaired.slice(0, dataLength), corrected: found }
}
