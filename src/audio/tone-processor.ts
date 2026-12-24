import { createToneAnalyzer, type ToneFrame } from '../lib/goertzel'

/** Runs on the audio thread. TypeScript has no built-in types for this scope. */
declare const sampleRate: number
declare class AudioWorkletProcessor {
  readonly port: MessagePort
}
declare function registerProcessor(name: string, processor: new () => AudioWorkletProcessor): void

export interface ToneMessage {
  readonly frame: ToneFrame
  /** Loudest raw sample since the previous frame. 1 means the mic is clipping. */
  readonly peak: number
}

const SILENCE = new Float32Array(128)

class ToneProcessor extends AudioWorkletProcessor {
  private readonly analyzer = createToneAnalyzer(sampleRate)
  private peak = 0

  process(inputs: Float32Array[][]): boolean {
    // A missing input still takes up time, so count it as silence to keep the timing right.
    const samples = inputs[0]?.[0] ?? SILENCE
    for (const sample of samples) this.peak = Math.max(this.peak, Math.abs(sample))
    for (const frame of this.analyzer.push(samples)) {
      const message: ToneMessage = { frame, peak: this.peak }
      this.port.postMessage(message)
      this.peak = 0
    }
    return true
  }
}

registerProcessor('tone-processor', ToneProcessor)
