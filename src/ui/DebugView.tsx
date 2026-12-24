import { useEffect, useState } from 'react'
import type { Listener, ListenerSnapshot, MicInfo } from '../audio/listener'
import { toneErrors, type Attempt } from '../lib/attempts'
import { ANALYSIS_TONES, CLEAR_CONTRAST, MAX_PAYLOAD_BYTES, SYNC_THRESHOLD } from '../lib/config'
import { payloadByteLength } from '../lib/frame'

const FLOOR_DB = -90

interface Props {
  listener: Listener | null
  info: MicInfo | null
  attempts: readonly Attempt[]
  expectedText: string
  onClear(): void
}

const decibels = (power: number) => Math.max(FLOOR_DB, 10 * Math.log10(power || 1e-12))

function onOff(value: boolean | string | undefined): string {
  if (value === undefined) return 'not reported'
  return value ? 'ON (may hurt decoding)' : 'off'
}

function micLine(info: MicInfo): string {
  return [
    `${info.device}, ${info.sampleRate} Hz`,
    `echo cancellation ${onOff(info.echoCancellation)}`,
    `noise suppression ${onOff(info.noiseSuppression)}`,
    `auto gain ${onOff(info.autoGainControl)}`,
  ].join('; ')
}

const listStart = (items: readonly (string | number)[]) =>
  items.slice(0, 15).join(', ') + (items.length > 15 ? ', …' : '')

function attemptLine(attempt: Attempt, expectedText: string | null): string {
  const clarity = attempt.symbols.map((symbol) => symbol.clarity)
  const contrast = attempt.symbols.map((symbol) => symbol.contrast)
  const parts = [
    `#${attempt.id}`,
    `${attempt.bits} bit`,
    `sync ${attempt.syncScore.toFixed(2)}`,
    `${attempt.symbols.length}/${attempt.totalSymbols ?? '?'} tones`,
    `lowest clarity ${clarity.length ? Math.min(...clarity).toFixed(2) : 'n/a'}`,
    `quietest tone ${contrast.length ? decibels(Math.min(...contrast)).toFixed(0) : 'n/a'} dB above noise`,
    attempt.outcome === 'decoded'
      ? `decoded, ${attempt.corrected} bytes repaired`
      : attempt.outcome,
  ]
  const unclear = contrast.flatMap((value, i) => (value < CLEAR_CONTRAST ? [i] : []))
  if (unclear.length > 0) {
    parts.push(`${unclear.length} unclear tones at ${listStart(unclear)}`)
  }
  if (expectedText !== null && attempt.totalSymbols !== null) {
    const errors = toneErrors(attempt, expectedText)
    if (!errors) parts.push('not the message in the Send box, so tones are not compared')
    else if (errors.length > 0) {
      const shown = errors.map((e) => `${e.position}: ${e.sent}>${e.heard}`)
      parts.push(`${errors.length} wrong tones (position: sent>heard) ${listStart(shown)}`)
    }
  }
  return parts.join(' | ')
}

export function DebugView({ listener, info, attempts, expectedText, onClear }: Props) {
  const [snapshot, setSnapshot] = useState<ListenerSnapshot | null>(null)
  const [copyState, setCopyState] = useState('Copy report')

  useEffect(() => {
    setSnapshot(null)
    if (!listener) return
    const timer = setInterval(() => setSnapshot(listener.snapshot()), 80)
    return () => clearInterval(timer)
  }, [listener])

  const bytes = payloadByteLength(expectedText)
  const comparable = bytes >= 1 && bytes <= MAX_PAYLOAD_BYTES ? expectedText : null
  const finished = attempts.filter((attempt) => attempt.outcome !== 'reading')
  const decoded = finished.filter((attempt) => attempt.outcome === 'decoded')
  const matching = decoded.filter((attempt) => attempt.text === expectedText)
  const summary =
    `Preambles heard: ${finished.length}. Decoded: ${decoded.length}. ` +
    `Matching the Send box: ${matching.length}.`
  const loudest = snapshot && snapshot.powers.indexOf(Math.max(...snapshot.powers))
  const tones = attempts.at(-1)?.symbols ?? []

  async function copyReport() {
    const report = [
      navigator.userAgent,
      info ? micLine(info) : 'mic not opened',
      `Expected ${bytes} bytes. ${summary}`,
      ...attempts.map((attempt) => attemptLine(attempt, comparable)),
    ].join('\n')
    try {
      await navigator.clipboard.writeText(report)
      setCopyState('Copied')
    } catch {
      setCopyState('Copy failed')
    }
    setTimeout(() => setCopyState('Copy report'), 1500)
  }

  return (
    <div className="space-y-3 font-mono text-xs">
      {info && <p>{micLine(info)}</p>}
      <p>
        Strongest tone: {snapshot ? `${ANALYSIS_TONES[loudest!]} Hz` : 'n/a'} | Mic peak:{' '}
        {snapshot ? snapshot.peak.toFixed(3) : 'n/a'}
        {snapshot && snapshot.peak > 0.98 && ' CLIPPING'} | Sync:{' '}
        {snapshot ? snapshot.syncLevel.toFixed(2) : 'n/a'} (needs {SYNC_THRESHOLD})
      </p>
      <ol aria-label="Tone levels">
        {ANALYSIS_TONES.map((tone, i) => {
          const level = snapshot ? decibels(snapshot.powers[i]!) : FLOOR_DB
          return (
            <li key={tone} className="flex items-center gap-2">
              <span className="w-10 text-right">{tone}</span>
              <span className="h-2 flex-1 bg-ash">
                <span
                  className={`block h-full ${i === loudest ? 'bg-lime' : 'bg-lavender'}`}
                  style={{ width: `${100 * (1 - level / FLOOR_DB)}%` }}
                />
              </span>
              <span className="w-14 text-right">{level.toFixed(0)} dB</span>
            </li>
          )
        })}
      </ol>
      <p className="break-words">
        Tones in latest message: {tones.length ? tones.map((t) => t.frequency).join(' ') : 'none'}
      </p>
      <p>{summary}</p>
      <ul className="space-y-1 break-words">
        {attempts.slice(-12).reverse().map((attempt) => (
          <li key={attempt.id}>{attemptLine(attempt, comparable)}</li>
        ))}
      </ul>
      <div className="flex gap-3">
        <button className="btn-small" onClick={() => void copyReport()}>{copyState}</button>
        <button className="btn-small" onClick={onClear}>Clear log</button>
      </div>
    </div>
  )
}
