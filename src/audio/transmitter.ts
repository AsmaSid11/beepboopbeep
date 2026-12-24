import { FADE_SECONDS, OUTPUT_LEVEL, SYMBOL_SECONDS } from '../lib/config'
import type { ToneSchedule } from '../lib/schedule'
import { setAudioSession } from './session'

/** Gives the output time to wake up before the first tone. */
const LEAD_SECONDS = 0.2

export interface Transmission {
  /** Resolves when the sound ends or is stopped. Rejects if the system cuts it off. */
  readonly finished: Promise<void>
  /** Seconds since the first tone, from the audio clock. Negative before it starts. */
  elapsed(): number
  stop(): void
}

/** Open the speaker. Call directly from a tap handler, then await resume(). */
export function openOutput(): AudioContext {
  setAudioSession('playback')
  return new AudioContext()
}

const START_TIMEOUT_MS = 8000

/** Wait for the speaker. Some browsers never answer when audio is blocked. */
export async function startOutput(context: AudioContext): Promise<void> {
  await Promise.race([
    context.resume(),
    new Promise((_, reject) => {
      setTimeout(
        () => reject(new Error('The speaker did not start. Close other audio apps, then try again.')),
        START_TIMEOUT_MS,
      )
    }),
  ])
}

/** Play a schedule on a running context. */
export function transmit(context: AudioContext, schedule: ToneSchedule): Transmission {
  // One oscillator whose frequency steps on the audio clock keeps its phase continuous.
  const oscillator = new OscillatorNode(context, { type: 'sine' })
  const gain = new GainNode(context, { gain: 0 })
  oscillator.connect(gain).connect(context.destination)

  const start = context.currentTime + LEAD_SECONDS
  const end = start + schedule.durationSeconds
  schedule.frequencies.forEach((frequency, i) => {
    oscillator.frequency.setValueAtTime(frequency, start + i * SYMBOL_SECONDS)
  })
  gain.gain.setValueAtTime(0, start)
  gain.gain.linearRampToValueAtTime(OUTPUT_LEVEL, start + FADE_SECONDS)
  gain.gain.setValueAtTime(OUTPUT_LEVEL, end - FADE_SECONDS)
  gain.gain.linearRampToValueAtTime(0, end)

  const finished = new Promise<void>((resolve, reject) => {
    // A call, a locked screen or another app can suspend audio mid-message.
    const onStateChange = () => {
      if (context.state === 'running') return
      context.removeEventListener('statechange', onStateChange)
      reject(new Error('Sending was interrupted by the device. Transmit again.'))
    }
    context.addEventListener('statechange', onStateChange)
    oscillator.onended = () => {
      context.removeEventListener('statechange', onStateChange)
      gain.disconnect()
      resolve()
    }
  })
  oscillator.start(start)
  oscillator.stop(end)

  return {
    finished,
    elapsed: () => context.currentTime - start,
    stop() {
      if (context.state === 'closed') return
      const now = context.currentTime
      const level = gain.gain.value
      gain.gain.cancelScheduledValues(now)
      gain.gain.setValueAtTime(level, now)
      gain.gain.linearRampToValueAtTime(0, now + FADE_SECONDS)
      oscillator.stop(Math.max(now + FADE_SECONDS, start))
    },
  }
}
