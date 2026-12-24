import { analyzerTiming } from '../lib/goertzel'
import { createReceiver, type ReceiverEvent } from '../lib/receiver'
import { setAudioSession } from './session'
import type { ToneMessage } from './tone-processor'
import processorUrl from './tone-processor?worker&url'

export interface MicInfo {
  readonly sampleRate: number
  readonly device: string
  /** What the browser really applied. Undefined means it does not say. */
  readonly echoCancellation: boolean | string | undefined
  readonly noiseSuppression: boolean | undefined
  readonly autoGainControl: boolean | undefined
}

export interface ListenerSnapshot {
  readonly powers: Float32Array
  readonly peak: number
  /** Loudest sample since listening started. */
  readonly peakSoFar: number
  readonly syncLevel: number
}

export interface SpectrumFrame {
  /** Level per frequency bin, 0 to 255. */
  readonly levels: Uint8Array
  readonly binHz: number
}

export interface Listener {
  readonly info: MicInfo
  /** Latest measurements, for drawing. Null until the first audio arrives. */
  snapshot(): ListenerSnapshot | null
  /** The mic's spectrum right now. */
  spectrum(): SpectrumFrame
  stop(): void
}

export interface ListenerCallbacks {
  onEvent(event: ReceiverEvent): void
  /** Audio stopped arriving, with a reason to show. Listening is already over. */
  onEnded(reason: string): void
}

/** No audio for this long means the mic has stalled. */
const STALL_MS = 3000

/** Open the mic and decode until stopped. Call from a tap handler. */
export async function listen({ onEvent, onEnded }: ListenerCallbacks): Promise<Listener> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('This page cannot use the mic. Open it over HTTPS in a current browser.')
  }
  setAudioSession('auto')
  // Created before any await, so the browser still counts it as part of the tap.
  const context = new AudioContext()
  let stream: MediaStream | null = null
  let watchdog: ReturnType<typeof setInterval> | undefined
  const release = () => {
    clearInterval(watchdog)
    stream?.getTracks().forEach((track) => track.stop())
    if (context.state !== 'closed') void context.close()
  }

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: 1,
      },
    })
    await context.audioWorklet.addModule(processorUrl)
    await context.resume()

    const receiver = createReceiver(analyzerTiming(context.sampleRate))
    const source = context.createMediaStreamSource(stream)
    const node = new AudioWorkletNode(context, 'tone-processor', {
      channelCount: 1,
      channelCountMode: 'explicit',
    })
    let latest: ListenerSnapshot | null = null
    let stopped = false
    let lastAudio = performance.now()
    node.port.onmessage = ({ data }: MessageEvent<ToneMessage>) => {
      if (stopped) return
      lastAudio = performance.now()
      const events = receiver.push(data.frame)
      latest = {
        powers: data.frame.powers,
        peak: data.peak,
        peakSoFar: Math.max(latest?.peakSoFar ?? 0, data.peak),
        syncLevel: receiver.syncLevel(),
      }
      events.forEach(onEvent)
    }
    // The worklet outputs silence. Some browsers only run nodes that reach the output.
    source.connect(node).connect(context.destination)

    const analyser = new AnalyserNode(context, {
      fftSize: 4096,
      minDecibels: -100,
      maxDecibels: -30,
      smoothingTimeConstant: 0.5,
    })
    source.connect(analyser)
    const levels = new Uint8Array(analyser.frequencyBinCount)

    const track = stream.getAudioTracks()[0]!
    const end = (reason: string) => {
      if (stopped) return
      stopped = true
      release()
      onEnded(reason)
    }
    track.onended = () => end('The mic was disconnected. Press Listen to try again.')
    let lastCheck = performance.now()
    watchdog = setInterval(() => {
      const now = performance.now()
      // A frozen page delays this timer too, so give audio a chance to catch up first.
      if (now - lastCheck > STALL_MS) lastAudio = now
      lastCheck = now
      if (now - lastAudio > STALL_MS) {
        end('The mic stopped sending audio. A call or another app may be using it. Press Listen to try again.')
      }
    }, 500)
    const settings = track.getSettings()
    return {
      info: {
        sampleRate: context.sampleRate,
        device: track.label || 'unnamed mic',
        echoCancellation: settings.echoCancellation,
        noiseSuppression: settings.noiseSuppression,
        autoGainControl: settings.autoGainControl,
      },
      snapshot: () => latest,
      spectrum() {
        analyser.getByteFrequencyData(levels)
        return { levels, binHz: context.sampleRate / analyser.fftSize }
      },
      stop() {
        stopped = true
        release()
      },
    }
  } catch (error) {
    release()
    throw error
  }
}
