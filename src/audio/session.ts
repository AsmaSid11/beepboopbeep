/**
 * iOS routes audio by session type: 'playback' ignores the silent switch, but blocks
 * the mic. Other browsers do not have this API.
 */
export function setAudioSession(type: 'playback' | 'auto'): void {
  const { audioSession } = navigator as Navigator & { audioSession?: { type: string } }
  if (audioSession) audioSession.type = type
}
