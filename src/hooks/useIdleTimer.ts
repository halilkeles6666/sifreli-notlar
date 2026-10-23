import { useEffect } from 'react'

const EVENTS = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll'] as const

/** Kullanıcı `timeoutMs` boyunca etkileşimde bulunmazsa `onIdle` çağrılır. */
export function useIdleTimer(enabled: boolean, timeoutMs: number, onIdle: () => void) {
  useEffect(() => {
    if (!enabled) return
    let timer = window.setTimeout(onIdle, timeoutMs)
    const reset = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(onIdle, timeoutMs)
    }
    EVENTS.forEach((e) => window.addEventListener(e, reset, { passive: true }))
    return () => {
      window.clearTimeout(timer)
      EVENTS.forEach((e) => window.removeEventListener(e, reset))
    }
  }, [enabled, timeoutMs, onIdle])
}
