import { Repeat, Square, Volume2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { openOutput, startOutput, transmit, type Transmission } from '../audio/transmitter'
import { MAX_PAYLOAD_BYTES, SYMBOL_SECONDS, type BitsPerSymbol } from '../lib/config'
import { payloadByteLength } from '../lib/frame'
import { buildSchedule, type ToneSchedule } from '../lib/schedule'
import { describeError } from './messages'
import { ToneRoll } from './ToneRoll'
import { useWakeLock } from './useWakeLock'

const SPEEDS: readonly { mode: BitsPerSymbol; label: string }[] = [
  { mode: 1, label: 'Slow' },
  { mode: 2, label: 'Steady' },
  { mode: 4, label: 'Fast' },
]
const NO_TONES: readonly number[] = []
const BATCH = 10
const BATCH_GAP_MS = 1000

interface Job {
  /** One output for the whole batch: iOS only unlocks audio opened by a tap. */
  readonly output: AudioContext
  transmission: Transmission | null
}

interface Status {
  run: number
  runs: number
  progress: number
  tone: number | null
}

interface Props {
  /** Sending stops when this turns off, so a device never hears itself. */
  visible: boolean
  text: string
  onTextChange(text: string): void
}

export function SendPanel({ visible, text, onTextChange }: Props) {
  const [bits, setBits] = useState<BitsPerSymbol>(2)
  const [status, setStatus] = useState<Status | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [played, setPlayed] = useState(false)
  const elapsed = useRef<(() => number) | null>(null)
  /** The current job. A job that is no longer here has been cancelled. */
  const job = useRef<Job | null>(null)

  const stop = () => {
    job.current?.transmission?.stop()
    job.current = null
    elapsed.current = null
    setStatus(null)
  }
  useEffect(() => stop, [])
  useEffect(() => {
    if (!visible) stop()
  }, [visible])

  useWakeLock(status !== null)

  const bytes = payloadByteLength(text)
  const tooLong = bytes > MAX_PAYLOAD_BYTES
  const schedule = useMemo(
    () => (bytes === 0 || tooLong ? null : buildSchedule(text, bits)),
    [text, bits, bytes, tooLong],
  )

  async function play(schedule: ToneSchedule, run: number, runs: number, mine: Job) {
    const transmission = transmit(mine.output, schedule)
    mine.transmission = transmission
    elapsed.current = transmission.elapsed
    const timer = setInterval(() => {
      if (job.current !== mine) return
      const seconds = transmission.elapsed()
      const progress = Math.min(1, Math.max(0, seconds / schedule.durationSeconds))
      const tone = schedule.frequencies[Math.floor(seconds / SYMBOL_SECONDS)] ?? null
      setStatus({ run, runs, progress, tone })
    }, 50)
    try {
      await transmission.finished
    } finally {
      clearInterval(timer)
    }
  }

  async function send(runs: number) {
    if (!schedule) return
    setError(null)
    setPlayed(false)
    const mine: Job = { output: openOutput(), transmission: null }
    job.current = mine
    setStatus({ run: 1, runs, progress: 0, tone: null })
    let failure: string | null = null
    try {
      await startOutput(mine.output)
      for (let run = 1; run <= runs && job.current === mine; run++) {
        await play(schedule, run, runs, mine)
        if (run < runs) await new Promise((resolve) => setTimeout(resolve, BATCH_GAP_MS))
      }
    } catch (cause) {
      failure = describeError(cause)
    }
    void mine.output.close()
    if (job.current !== mine) return
    job.current = null
    elapsed.current = null
    setStatus(null)
    setError(failure)
    setPlayed(failure === null)
  }

  return (
    <section hidden={!visible} aria-label="Send" className="space-y-5">
      <div>
        <textarea
          aria-label="Message"
          className="block w-full resize-none rounded-2xl bg-ash p-4 text-xl font-semibold placeholder:text-lavender disabled:text-lavender"
          rows={3}
          placeholder="Say something"
          value={text}
          disabled={status !== null}
          onChange={(event) => onTextChange(event.target.value)}
        />
        <p className="mt-2 flex justify-between text-sm text-lavender tabular-nums">
          <span className={tooLong ? 'font-bold text-coral' : ''}>
            {bytes} of {MAX_PAYLOAD_BYTES} bytes{tooLong && ', too long to send'}
          </span>
          {schedule && <span>About {schedule.durationSeconds.toFixed(1)} s</span>}
        </p>
      </div>

      <fieldset disabled={status !== null} className="disabled:opacity-60">
        <legend className="mb-2 text-sm text-lavender">Speed</legend>
        <div className="grid grid-cols-3 gap-2">
          {SPEEDS.map(({ mode, label }) => (
            <label
              key={mode}
              className="flex min-h-14 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-smoke has-checked:border-lime has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-lime"
            >
              <input
                type="radio"
                name="bits"
                className="sr-only"
                checked={bits === mode}
                onChange={() => setBits(mode)}
              />
              <span className="font-bold">{label}</span>
              <span className="text-xs text-lavender">{2 ** mode} tones</span>
            </label>
          ))}
        </div>
      </fieldset>

      <ToneRoll
        frequencies={schedule?.frequencies ?? NO_TONES}
        elapsed={elapsed}
        playing={status !== null}
      />

      {status ? (
        <div className="space-y-4">
          <div>
            <progress aria-label="Sending" className="sr-only" value={status.progress} />
            <div aria-hidden="true" className="h-3 overflow-hidden rounded-full bg-ash">
              <div className="h-full bg-lime" style={{ width: `${100 * status.progress}%` }} />
            </div>
            <p className="mt-2 flex justify-between text-sm text-lavender tabular-nums">
              <span>{status.tone === null ? 'Getting ready' : `${status.tone} Hz`}</span>
              {status.runs > 1 && <span>Send {status.run} of {status.runs}</span>}
              <span>{Math.round(100 * status.progress)}%</span>
            </p>
          </div>
          <button className="btn-stop" onClick={stop}>
            <Square aria-hidden="true" size={18} />
            Stop
          </button>
        </div>
      ) : (
        <button className="btn-main" disabled={!schedule} onClick={() => void send(1)}>
          <Volume2 aria-hidden="true" size={20} />
          Transmit
        </button>
      )}

      {error && <p role="alert" className="text-coral">{error}</p>}
      <p role="status" className="text-sm text-lavender">
        {status === null &&
          !error &&
          (played
            ? 'Played. This device can’t tell if it arrived, so check the other one.'
            : 'Hold the devices close together and turn the volume up to about 70%.')}
      </p>

      <details className="text-sm">
        <summary className="min-h-11 cursor-pointer py-3 text-lavender">Reliability test</summary>
        <p className="mb-3 text-lavender">
          Sends the message {BATCH} times. Count how many arrive under Signal details on the other
          device.
        </p>
        <button
          className="btn-small"
          disabled={!schedule || status !== null}
          onClick={() => void send(BATCH)}
        >
          <Repeat aria-hidden="true" size={16} />
          Send {BATCH} times
        </button>
      </details>
    </section>
  )
}
