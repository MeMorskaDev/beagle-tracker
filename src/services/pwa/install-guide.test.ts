import { describe, expect, it } from 'vitest'
import {
  dismissInstallGuide,
  INSTALL_GUIDE_DISMISSED_KEY,
  isInstallGuideDismissed,
  isStandaloneDisplay,
} from './install-guide'

function memoryStorage() {
  const values = new Map<string, string>()
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value)
    },
  }
}

describe('install guide preferences', () => {
  it('persists guide dismissal and tolerates unavailable storage', () => {
    const storage = memoryStorage()
    expect(isInstallGuideDismissed(storage)).toBe(false)
    expect(dismissInstallGuide(storage)).toBe(true)
    expect(storage.values.get(INSTALL_GUIDE_DISMISSED_KEY)).toBe('true')
    expect(isInstallGuideDismissed(storage)).toBe(true)

    const failing = {
      getItem: () => {
        throw new Error('Synthetic read failure')
      },
      setItem: () => {
        throw new Error('Synthetic write failure')
      },
    }
    expect(isInstallGuideDismissed(failing)).toBe(false)
    expect(dismissInstallGuide(failing)).toBe(false)
    expect(isInstallGuideDismissed(null)).toBe(false)
  })

  it('detects standalone display mode', () => {
    expect(isStandaloneDisplay(() => ({ matches: true }))).toBe(true)
    expect(isStandaloneDisplay(() => ({ matches: false }))).toBe(false)
    expect(
      isStandaloneDisplay(() => {
        throw new Error('Synthetic matchMedia failure')
      }),
    ).toBe(false)
  })
})
