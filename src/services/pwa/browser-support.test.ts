import { describe, expect, it } from 'vitest'
import {
  assessBrowserSupport,
  detectBrowser,
  RECOMMENDED_BROWSER_MESSAGE,
} from './browser-support'

const chromeCapabilities = {
  userAgent:
    'Mozilla/5.0 (Linux; Android 13; moto g82 5G) AppleWebKit/537.36 Chrome/159.0.8154.112 Mobile Safari/537.36',
  secureContext: true,
  cryptoSubtle: {} as SubtleCrypto,
  indexedDB: {} as IDBFactory,
  webLocks: {} as LockManager,
  serviceWorker: {} as ServiceWorkerContainer,
}

describe('browser support assessment', () => {
  it('accepts supported Chrome capabilities', () => {
    expect(assessBrowserSupport(chromeCapabilities)).toEqual({
      supported: true,
      browser: 'chrome',
      blockingReasons: [],
      notices: [],
    })
  })

  it('detects Firefox and Samsung Internet as unsupported with a friendly message', () => {
    expect(
      detectBrowser(
        'Mozilla/5.0 (Android 13; Mobile; rv:159.0) Gecko/159.0 Firefox/159.0',
      ),
    ).toBe('firefox')
    expect(
      detectBrowser(
        'Mozilla/5.0 (Linux; Android 13) SamsungBrowser/29.0 Chrome/159.0 Mobile Safari/537.36',
      ),
    ).toBe('samsung-internet')

    for (const userAgent of [
      'Mozilla/5.0 (Android 13; Mobile; rv:159.0) Gecko/159.0 Firefox/159.0',
      'Mozilla/5.0 (Linux; Android 13) SamsungBrowser/29.0 Chrome/159.0 Mobile Safari/537.36',
    ]) {
      const result = assessBrowserSupport({
        ...chromeCapabilities,
        userAgent,
      })
      expect(result.supported).toBe(false)
      expect(result.blockingReasons[0]).toMatch(/not supported/)
      expect(result.blockingReasons[0]).toContain(RECOMMENDED_BROWSER_MESSAGE)
    }
  })

  it('blocks when required encryption, storage or session capabilities are missing', () => {
    const result = assessBrowserSupport({
      ...chromeCapabilities,
      secureContext: true,
      cryptoSubtle: null,
      indexedDB: null,
      webLocks: null,
    })
    expect(result.supported).toBe(false)
    expect(result.browser).toBe('chrome')
    expect(result.blockingReasons).toEqual([
      expect.stringMatching(/Web Crypto/),
      expect.stringMatching(/IndexedDB/),
      expect.stringMatching(/Web Locks/),
    ])
  })

  it('requires a secure context and explains the HTTPS requirement', () => {
    const result = assessBrowserSupport({
      ...chromeCapabilities,
      secureContext: false,
    })
    expect(result.supported).toBe(false)
    expect(result.blockingReasons).toEqual([expect.stringMatching(/HTTPS/)])
  })

  it('reports missing Service Workers as a non-blocking offline notice', () => {
    const result = assessBrowserSupport({
      ...chromeCapabilities,
      serviceWorker: null,
    })
    expect(result.supported).toBe(true)
    expect(result.blockingReasons).toEqual([])
    expect(result.notices).toEqual([expect.stringMatching(/Offline app/)])
  })
})
