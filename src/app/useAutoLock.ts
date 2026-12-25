import { useEffect, useRef } from 'react'

export const AUTO_LOCK_OPTIONS = [1, 5, 10, 15, 30] as const
export type AutoLockMinutes = (typeof AUTO_LOCK_OPTIONS)[number]
export const DEFAULT_AUTO_LOCK_MINUTES: AutoLockMinutes = 5
const AUTO_LOCK_STORAGE_KEY = 'beagle-auto-lock-minutes'

export function isAutoLockMinutes(value: unknown): value is AutoLockMinutes {
  return (
    typeof value === 'number' &&
    AUTO_LOCK_OPTIONS.includes(value as AutoLockMinutes)
  )
}

export function readAutoLockMinutes(): AutoLockMinutes {
  try {
    const stored = Number(window.localStorage.getItem(AUTO_LOCK_STORAGE_KEY))
    if (isAutoLockMinutes(stored)) return stored
  } catch {
    // Auto-lock preference falls back to the documented default.
  }
  return DEFAULT_AUTO_LOCK_MINUTES
}

export function writeAutoLockMinutes(minutes: AutoLockMinutes): void {
  try {
    window.localStorage.setItem(AUTO_LOCK_STORAGE_KEY, String(minutes))
  } catch {
    // A failed preference write should not disable auto-lock for this session.
  }
}

export function useAutoLock({
  enabled,
  timeoutMs,
  onTimeout,
  now = () => Date.now(),
}: {
  enabled: boolean
  timeoutMs: number
  onTimeout: () => void | Promise<unknown>
  now?: () => number
}) {
  const onTimeoutRef = useRef(onTimeout)
  const nowRef = useRef(now)
  useEffect(() => {
    onTimeoutRef.current = onTimeout
  }, [onTimeout])
  useEffect(() => {
    nowRef.current = now
  }, [now])

  useEffect(() => {
    if (!enabled || timeoutMs <= 0) return
    let lastInteraction = nowRef.current()
    let timer: number | undefined
    let disposed = false

    const clearTimer = () => {
      if (timer !== undefined) {
        window.clearTimeout(timer)
        timer = undefined
      }
    }
    const remaining = () =>
      Math.max(0, timeoutMs - (nowRef.current() - lastInteraction))
    const check = () => {
      if (disposed) return
      clearTimer()
      const delay = remaining()
      if (delay <= 0) {
        void onTimeoutRef.current()
        return
      }
      timer = window.setTimeout(check, delay)
    }
    const onActivity = () => {
      lastInteraction = nowRef.current()
      check()
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') check()
    }
    const events: (keyof WindowEventMap)[] = [
      'pointerdown',
      'keydown',
      'touchstart',
    ]
    events.forEach((event) =>
      window.addEventListener(event, onActivity, { passive: true }),
    )
    document.addEventListener('visibilitychange', onVisibility)
    check()
    return () => {
      disposed = true
      clearTimer()
      events.forEach((event) => window.removeEventListener(event, onActivity))
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [enabled, timeoutMs])
}
