import { useEffect } from 'react'

/** Keep the screen on while active. A locked phone cuts off its mic and speaker. */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let done = false

    async function acquire() {
      if (document.visibilityState !== 'visible') return
      try {
        const next = await navigator.wakeLock.request('screen')
        if (done) await next.release()
        else lock = next
      } catch {
        // Refused, for example in battery saver. Audio still works while the screen is on.
      }
    }
    // The browser drops the lock whenever the page is hidden.
    document.addEventListener('visibilitychange', acquire)
    void acquire()
    return () => {
      done = true
      document.removeEventListener('visibilitychange', acquire)
      void lock?.release()
    }
  }, [active])
}
