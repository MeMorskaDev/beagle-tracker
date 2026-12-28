export type DetectedBrowser =
  'chrome' | 'firefox' | 'samsung-internet' | 'unknown'

export interface BrowserSupportEnvironment {
  userAgent?: string
  secureContext?: boolean
  cryptoSubtle?: SubtleCrypto | null
  indexedDB?: IDBFactory | null
  webLocks?: LockManager | null
  serviceWorker?: ServiceWorkerContainer | null
}

export interface BrowserSupportResult {
  supported: boolean
  browser: DetectedBrowser
  blockingReasons: string[]
  notices: string[]
}

export const RECOMMENDED_BROWSER_MESSAGE =
  'Use Chrome on Android 13+ (Chrome 159+) or desktop Chrome.'

/**
 * Only the two documented unsupported browsers are identified by name.
 * Everything else is governed by required-capability detection.
 */
export function detectBrowser(userAgent: string | undefined): DetectedBrowser {
  const agent = userAgent ?? ''
  if (/SamsungBrowser\//i.test(agent)) return 'samsung-internet'
  if (/(?:Firefox|FxiOS)\//i.test(agent)) return 'firefox'
  if (/(?:Chrome|CriOS|Chromium)\//i.test(agent)) return 'chrome'
  return 'unknown'
}

export function assessBrowserSupport(
  environment: BrowserSupportEnvironment = readBrowserEnvironment(),
): BrowserSupportResult {
  const browser = detectBrowser(environment.userAgent)
  const blockingReasons: string[] = []
  const notices: string[] = []

  if (browser === 'firefox') {
    blockingReasons.push(
      `Beagle is not supported in Firefox. ${RECOMMENDED_BROWSER_MESSAGE}`,
    )
  } else if (browser === 'samsung-internet') {
    blockingReasons.push(
      `Beagle is not supported in Samsung Internet. ${RECOMMENDED_BROWSER_MESSAGE}`,
    )
  }

  if (environment.secureContext === false) {
    blockingReasons.push(
      'Beagle needs a secure HTTPS connection to encrypt and unlock local data.',
    )
  } else if (!environment.cryptoSubtle) {
    blockingReasons.push(
      'This browser does not provide the Web Crypto API needed to encrypt local data.',
    )
  }

  if (!environment.indexedDB) {
    blockingReasons.push(
      'This browser does not provide IndexedDB, which Beagle needs for encrypted local storage.',
    )
  }

  if (!environment.webLocks) {
    blockingReasons.push(
      'This browser does not provide Web Locks, which Beagle needs to prevent unsafe simultaneous sessions across tabs.',
    )
  }

  if (environment.serviceWorker === null) {
    notices.push(
      'Offline app installation and update checks are unavailable in this browser. Beagle still works while online.',
    )
  }

  return {
    supported: blockingReasons.length === 0,
    browser,
    blockingReasons,
    notices,
  }
}

export function readBrowserEnvironment(): BrowserSupportEnvironment {
  if (typeof window === 'undefined') return {}
  return {
    userAgent: navigator.userAgent,
    secureContext:
      typeof window.isSecureContext === 'boolean'
        ? window.isSecureContext
        : undefined,
    cryptoSubtle: globalThis.crypto?.subtle ?? null,
    indexedDB: globalThis.indexedDB ?? null,
    webLocks: navigator.locks ?? null,
    serviceWorker:
      'serviceWorker' in navigator ? navigator.serviceWorker : null,
  }
}
