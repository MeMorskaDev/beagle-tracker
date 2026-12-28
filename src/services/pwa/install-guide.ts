export const INSTALL_GUIDE_DISMISSED_KEY =
  'beagle:pwa-install-guide-dismissed:v1'

export interface InstallGuideStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

function browserStorage(): InstallGuideStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

export function isInstallGuideDismissed(
  storage: InstallGuideStorage | null = browserStorage(),
): boolean {
  try {
    return storage?.getItem(INSTALL_GUIDE_DISMISSED_KEY) === 'true'
  } catch {
    return false
  }
}

export function dismissInstallGuide(
  storage: InstallGuideStorage | null = browserStorage(),
): boolean {
  try {
    if (!storage) return false
    storage.setItem(INSTALL_GUIDE_DISMISSED_KEY, 'true')
    return true
  } catch {
    return false
  }
}

export function isStandaloneDisplay(
  matchMedia:
    ((query: string) => { matches: boolean }) | undefined = typeof window !==
  'undefined'
    ? window.matchMedia?.bind(window)
    : undefined,
): boolean {
  try {
    return Boolean(matchMedia?.('(display-mode: standalone)').matches)
  } catch {
    return false
  }
}
