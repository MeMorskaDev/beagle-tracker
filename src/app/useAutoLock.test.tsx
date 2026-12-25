import { act, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAutoLock } from './useAutoLock'

function Harness({
  onTimeout,
  timeoutMs = 60_000,
}: {
  onTimeout: () => void | Promise<unknown>
  timeoutMs?: number
}) {
  useAutoLock({ enabled: true, timeoutMs, onTimeout })
  return null
}

const originalVisibility = Object.getOwnPropertyDescriptor(
  document,
  'visibilityState',
)

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value: state,
  })
  document.dispatchEvent(new Event('visibilitychange'))
}

afterEach(() => {
  vi.useRealTimers()
  if (originalVisibility) {
    Object.defineProperty(document, 'visibilityState', originalVisibility)
  } else {
    delete (document as { visibilityState?: DocumentVisibilityState })
      .visibilityState
  }
  document.dispatchEvent(new Event('visibilitychange'))
})

describe('inactivity auto-lock clock', () => {
  it('locks after the configured timeout and resets on meaningful input', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'))
    const onTimeout = vi.fn()
    render(<Harness onTimeout={onTimeout} />)

    act(() => {
      vi.advanceTimersByTime(30_000)
    })
    fireEvent.keyDown(window, { key: 'Tab' })
    act(() => {
      vi.advanceTimersByTime(59_000)
    })
    expect(onTimeout).not.toHaveBeenCalled()
    act(() => {
      vi.advanceTimersByTime(1_000)
    })
    expect(onTimeout).toHaveBeenCalledTimes(1)
  })

  it('does not lock immediately on backgrounding but locks on resume after elapsed time', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'))
    const onTimeout = vi.fn()
    render(<Harness onTimeout={onTimeout} />)

    act(() => {
      setVisibility('hidden')
    })
    expect(onTimeout).not.toHaveBeenCalled()

    // Simulate a suspended mobile timer: wall-clock time advances without
    // firing the pending timer, then the tab becomes visible again.
    vi.setSystemTime(new Date('2026-01-01T00:01:01.000Z'))
    act(() => {
      setVisibility('visible')
    })
    expect(onTimeout).toHaveBeenCalledTimes(1)
  })

  it('locks on a delayed timer when the timeout has already elapsed', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'))
    const onTimeout = vi.fn()
    render(<Harness onTimeout={onTimeout} />)
    vi.setSystemTime(new Date('2026-01-01T00:00:45.000Z'))
    act(() => {
      vi.advanceTimersByTime(60_000)
    })
    expect(onTimeout).toHaveBeenCalledTimes(1)
  })
})
