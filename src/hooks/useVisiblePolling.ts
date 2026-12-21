import { useEffect, useRef } from 'react'

export function useVisiblePolling(
  callback: () => void | Promise<void>,
  intervalMs = 20000,
  enabled = true,
) {
  const saved = useRef(callback)

  useEffect(() => {
    saved.current = callback
  }, [callback])

  useEffect(() => {
    if (!enabled) return
    let active = true
    const tick = () => {
      if (!active || document.visibilityState !== 'visible') return
      void saved.current()
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') tick()
    }
    const timer = window.setInterval(tick, intervalMs)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      active = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [enabled, intervalMs])
}
