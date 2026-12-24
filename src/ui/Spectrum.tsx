import { useCallback, useEffect, useState } from 'react'
import type { Listener } from '../audio/listener'
import { ANALYSIS_TONES, CLEAR_CONTRAST } from '../lib/config'
import { CellGrid, COLUMNS, ROWS } from './CellGrid'

const LOW_HZ = 1000
const HIGH_HZ = 3100
const COLUMN_HZ = (HIGH_HZ - LOW_HZ) / COLUMNS

/** The loudest protocol tone, or null if nothing stands out from the background. */
function strongestTone(powers: Float32Array): number | null {
  const best = powers.indexOf(Math.max(...powers))
  const median = powers.slice().sort()[powers.length >> 1]!
  return powers[best]! > CLEAR_CONTRAST * Math.max(median, 1e-10) ? ANALYSIS_TONES[best]! : null
}

/** Live sound around the protocol's tones, straight from the mic. */
export function Spectrum({ listener }: { listener: Listener | null }) {
  const [tone, setTone] = useState<number | null>(null)

  useEffect(() => {
    setTone(null)
    if (!listener) return
    const timer = setInterval(() => {
      const snapshot = listener.snapshot()
      setTone(snapshot && strongestTone(snapshot.powers))
    }, 100)
    return () => clearInterval(timer)
  }, [listener])

  const frame = useCallback(() => {
    if (!listener) return () => 'ash' as const
    const { levels, binHz } = listener.spectrum()
    const snapshot = listener.snapshot()
    const strongest = snapshot && strongestTone(snapshot.powers)
    const heights = Array.from({ length: COLUMNS }, (_, column) => {
      const from = Math.floor((LOW_HZ + column * COLUMN_HZ) / binHz)
      const to = Math.max(from + 1, Math.floor((LOW_HZ + (column + 1) * COLUMN_HZ) / binHz))
      return Math.round((Math.max(...levels.subarray(from, to)) / 255) * ROWS)
    })
    const lit = strongest === null ? -1 : Math.floor((strongest - LOW_HZ) / COLUMN_HZ)
    return (column: number, row: number) => {
      if (row >= heights[column]!) return 'ash'
      return column === lit ? 'lime' : 'lavender'
    }
  }, [listener])

  return (
    <div>
      <CellGrid frame={frame} running={listener !== null} />
      <p className="mt-2 flex justify-between text-sm text-lavender tabular-nums">
        <span>1 kHz</span>
        <span className={tone === null ? '' : 'font-bold text-lime'}>
          {tone === null ? 'No clear tone' : `${tone} Hz`}
        </span>
        <span>3.1 kHz</span>
      </p>
    </div>
  )
}
