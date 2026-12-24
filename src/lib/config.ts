/** Every protocol constant lives here. Both devices must run the same values. */

export type BitsPerSymbol = 1 | 2 | 4

export const MODES: readonly BitsPerSymbol[] = [1, 2, 4]

export const SYMBOL_SECONDS = 0.1

/** Pilot tones carry the preamble and sync marker. Data never uses them. */
export const PILOT_LOW_HZ = 1100
export const PILOT_HIGH_HZ = 1300

export const DATA_MIN_HZ = 1500
export const DATA_MAX_HZ = 3000

/** Pilot patterns: 0 is the low tone, 1 is the high tone. */
export const PREAMBLE: readonly number[] = [0, 1, 0, 1, 0, 1, 0, 1]

/**
 * One marker per mode, so the receiver learns the mode from the sound itself.
 * Found by exhaustive search: this set minimises the worst correlation between
 * any two preamble + marker patterns at any time shift (8 of 14 symbols).
 */
export const SYNC_MARKERS: Readonly<Record<BitsPerSymbol, readonly number[]>> = {
  1: [0, 0, 1, 0, 0, 1],
  2: [1, 0, 0, 0, 1, 1],
  4: [1, 0, 1, 1, 0, 0],
}

/** Sync score (0 to 1) needed to accept a preamble. False matches peak at 8/14 = 0.57. */
export const SYNC_THRESHOLD = 0.7

export const MAX_PAYLOAD_BYTES = 140
export const LENGTH_BYTES = 1
export const CRC_BYTES = 2

/**
 * Error correction around the frame. Parity is a quarter of the frame, which repairs any
 * wrong bytes up to an eighth of it. Short messages get at least MIN_PARITY_BYTES.
 */
export const PARITY_SHARE = 0.25
export const MIN_PARITY_BYTES = 6
export const LENGTH_COPIES = 3

/** Fade at the very start and end of a transmission, to avoid clicks. */
export const FADE_SECONDS = 0.008

/** Peak output level. Below full scale, because small speakers distort when pushed. */
export const OUTPUT_LEVEL = 0.8

/** Analysis window. Shorter than a symbol, so mid-symbol readings avoid neighbours. */
export const WINDOW_SECONDS = 0.06
export const HOP_SECONDS = 0.01

/**
 * Share of the previous symbol's power subtracted from each tone, so the echo of a
 * loud tone cannot beat a quieter new one. Tuned with `npm run room-report`.
 */
export const ECHO_SUBTRACTION = 0.25

/** A tone is clear when its power is this many times the median of the other tones. */
export const CLEAR_CONTRAST = 8

/**
 * The signal is lost when at most LOST_MAX_CLEAR of the last LOST_WINDOW tones are clear.
 * The window outlasts a preamble (14) plus those few, so a new message is recognised first.
 */
export const LOST_WINDOW = 20
export const LOST_MAX_CLEAR = 3

/** A failed message is blamed on weak signal when more than this share of tones is unclear. */
export const WEAK_SHARE = 0.05

/** A mic whose loudest sample stays below this is probably muted or blocked. */
export const SILENT_MIC_PEAK = 0.002

/** Listening this long with no preamble shows advice. */
export const LISTEN_HINT_SECONDS = 30

/** Evenly spaced data tones for a mode, lowest first. The index is the symbol value. */
export function dataTones(bits: BitsPerSymbol): number[] {
  const count = 2 ** bits
  const step = (DATA_MAX_HZ - DATA_MIN_HZ) / (count - 1)
  return Array.from({ length: count }, (_, i) => DATA_MIN_HZ + i * step)
}

/** Every frequency the receiver measures: both pilots, then the 16-tone grid. */
export const ANALYSIS_TONES: readonly number[] = [PILOT_LOW_HZ, PILOT_HIGH_HZ, ...dataTones(4)]

export const PILOT_COUNT = 2

/** Pilot pattern (preamble + marker) for a mode. */
export function syncPattern(bits: BitsPerSymbol): number[] {
  return [...PREAMBLE, ...SYNC_MARKERS[bits]]
}
