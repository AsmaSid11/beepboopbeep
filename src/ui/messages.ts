import type { Attempt } from '../lib/attempts'
import { LISTEN_HINT_SECONDS, SILENT_MIC_PEAK } from '../lib/config'

const AUDIO_ERRORS: Record<string, string> = {
  NotAllowedError:
    'Mic access was denied. Allow it in the browser’s site settings, and check that your system lets the browser use the mic. Then press Listen again.',
  NotFoundError: 'No mic was found. Connect one, then press Listen again.',
  NotReadableError: 'The mic is busy. Close other apps that use it, then press Listen again.',
}

/** What went wrong with the mic or speaker, and what to do about it. */
export function describeError(error: unknown): string {
  if (error instanceof DOMException && AUDIO_ERRORS[error.name]) return AUDIO_ERRORS[error.name]!
  return error instanceof Error ? error.message : String(error)
}

/** Why a message that started arriving could not be shown. */
export function describeFailure(outcome: Exclude<Attempt['outcome'], 'reading' | 'decoded'>): string {
  switch (outcome) {
    case 'signal-lost':
      return 'The signal stopped partway through. Keep both devices still and send again.'
    case 'weak-signal':
      return 'The signal was too weak to read. Move closer or raise the sender’s volume.'
    case 'interrupted':
      return 'A new message cut off the previous one.'
    case 'bad-length':
    case 'bad-checksum':
    case 'bad-text':
    case 'uncorrectable':
      return 'Bad checksum: too many tones were misheard to repair, so the message is not shown. Move closer or use fewer bits per symbol.'
  }
}

/** Advice when listening has gone on without hearing a message. */
export function describeSilence(loudestSample: number): string {
  return loudestSample < SILENT_MIC_PEAK
    ? 'The mic is picking up almost nothing. Check that it is not muted, covered or set to the wrong device.'
    : `No message heard in ${LISTEN_HINT_SECONDS} seconds. Move closer, raise the sender’s volume, and check it is not playing through Bluetooth.`
}
