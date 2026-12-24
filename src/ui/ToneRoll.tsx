import { useCallback, type RefObject } from 'react'
import { DATA_MAX_HZ, PILOT_LOW_HZ, SYMBOL_SECONDS } from '../lib/config'
import { CellGrid, ROWS } from './CellGrid'

const PLAYHEAD = 11

interface Props {
  frequencies: readonly number[]
  /** Seconds since the first tone, or null when idle. Read on every frame. */
  elapsed: RefObject<(() => number) | null>
  playing: boolean
}

/** The message as the tones that will be played: time runs across, pitch runs up. */
export function ToneRoll({ frequencies, elapsed, playing }: Props) {
  const frame = useCallback(() => {
    const seconds = elapsed.current?.() ?? null
    const now = seconds === null ? 0 : Math.floor(seconds / SYMBOL_SECONDS)
    const first = Math.max(0, now - PLAYHEAD)
    return (column: number, row: number) => {
      const index = first + column
      const frequency = frequencies[index]
      if (frequency === undefined) return 'ash'
      const pitch = (frequency - PILOT_LOW_HZ) / (DATA_MAX_HZ - PILOT_LOW_HZ)
      if (Math.round(pitch * (ROWS - 1)) !== row) return 'ash'
      if (seconds === null || index > now) return 'lavender'
      return index === now ? 'lime' : 'smoke'
    }
  }, [frequencies, elapsed])
  return <CellGrid frame={frame} running={playing} />
}
