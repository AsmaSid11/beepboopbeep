import { Mic, Square } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { listen, type Listener, type MicInfo } from '../audio/listener'
import { recordEvent, type Attempt } from '../lib/attempts'
import { LISTEN_HINT_SECONDS } from '../lib/config'
import { DebugView } from './DebugView'
import { DecodedMessage } from './DecodedMessage'
import { describeError, describeFailure, describeSilence } from './messages'
import { Spectrum } from './Spectrum'
import { useWakeLock } from './useWakeLock'

interface Props {
  /** Listening stops when this turns off, so a device never hears itself. */
  visible: boolean
  /** The message in the Send box, compared with failed attempts in the debug view. */
  expectedText: string
}

export function ReceivePanel({ visible, expectedText }: Props) {
  const [active, setActive] = useState(false)
  const [listener, setListener] = useState<Listener | null>(null)
  const [info, setInfo] = useState<MicInfo | null>(null)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [attempts, setAttempts] = useState<Attempt[]>([])
  const [error, setError] = useState<string | null>(null)
  /** Whether a preamble has been heard since Listen was pressed. */
  const [heard, setHeard] = useState(false)
  const [hint, setHint] = useState<string | null>(null)
  /** Changes whenever listening starts or stops, so a slow start can tell it is stale. */
  const session = useRef(0)
  const current = useRef<Listener | null>(null)

  const release = () => {
    session.current++
    current.current?.stop()
    current.current = null
  }
  const stop = () => {
    release()
    setListener(null)
    setActive(false)
  }
  useEffect(() => release, [])
  useEffect(() => {
    if (!visible) stop()
  }, [visible])

  useWakeLock(active)
  useEffect(() => {
    setHint(null)
    if (!listener || heard) return
    const timer = setTimeout(
      () => setHint(describeSilence(listener.snapshot()?.peakSoFar ?? 0)),
      LISTEN_HINT_SECONDS * 1000,
    )
    return () => clearTimeout(timer)
  }, [listener, heard])

  async function start() {
    release()
    const mine = session.current
    setError(null)
    setHeard(false)
    setActive(true)
    try {
      const opened = await listen({
        onEvent: (event) => {
          if (session.current !== mine) return
          setHeard(true)
          setAttempts((log) => recordEvent(log, event))
        },
        onEnded: (reason) => {
          if (session.current !== mine) return
          setError(reason)
          stop()
        },
      })
      if (session.current !== mine) return opened.stop()
      current.current = opened
      setListener(opened)
      setInfo(opened.info)
    } catch (cause) {
      if (session.current !== mine) return
      setError(describeError(cause))
      stop()
    }
  }

  const last = heard ? attempts.at(-1) : undefined
  const decoded = attempts.findLast((attempt) => attempt.outcome === 'decoded')
  return (
    <section hidden={!visible} aria-label="Receive" className="space-y-5">
      <Spectrum listener={listener} />
      {active ? (
        <button className="btn-stop" onClick={stop}>
          <Square aria-hidden="true" size={18} />
          Stop
        </button>
      ) : (
        <button className="btn-main" onClick={() => void start()}>
          <Mic aria-hidden="true" size={20} />
          Listen
        </button>
      )}
      {error && <p role="alert" className="text-coral">{error}</p>}
      <p role="status" className="text-lavender tabular-nums">
        {statusText(active, listener !== null, last)}
      </p>
      {hint && <p role="alert" className="text-coral">{hint}</p>}
      <div aria-live="polite">
        {decoded && <DecodedMessage key={decoded.id} text={decoded.text!} />}
      </div>
      <details className="text-sm" onToggle={(event) => setDetailsOpen(event.currentTarget.open)}>
        <summary className="min-h-11 cursor-pointer py-3 text-lavender">Signal details</summary>
        {detailsOpen && (
          <DebugView
            listener={listener}
            info={info}
            attempts={attempts}
            expectedText={expectedText}
            onClear={() => setAttempts([])}
          />
        )}
      </details>
    </section>
  )
}

function statusText(active: boolean, ready: boolean, last: Attempt | undefined): string {
  if (!active) return 'Press Listen, then transmit from the other device.'
  if (!ready) return 'Opening the mic. Allow access if your browser asks.'
  if (!last) return 'Listening for beeps…'
  if (last.outcome === 'reading') {
    return last.totalSymbols === null
      ? 'Heard a message starting…'
      : `Receiving tone ${last.symbols.length} of ${last.totalSymbols}`
  }
  if (last.outcome === 'decoded') return 'Still listening for more.'
  return `${describeFailure(last.outcome)} Still listening.`
}
