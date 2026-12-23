export interface StorageManagerAccess {
  persisted?: () => Promise<boolean>
  persist?: () => Promise<boolean>
  estimate?: () => Promise<StorageEstimate>
}

export interface StorageHealth {
  persistence: 'persistent' | 'best-effort' | 'unsupported'
  usageBytes?: number
  quotaBytes?: number
}

function finiteBytes(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : undefined
}

export async function readStorageHealth(
  storage: StorageManagerAccess | undefined = globalThis.navigator?.storage,
): Promise<StorageHealth> {
  const [persisted, estimate] = await Promise.all([
    storage?.persisted ? storage.persisted() : undefined,
    storage?.estimate ? storage.estimate() : undefined,
  ])
  return {
    persistence:
      persisted === undefined
        ? 'unsupported'
        : persisted
          ? 'persistent'
          : 'best-effort',
    usageBytes: finiteBytes(estimate?.usage),
    quotaBytes: finiteBytes(estimate?.quota),
  }
}

/** Call only from a user gesture, never automatically on page load. */
export async function requestPersistentStorage(
  storage: StorageManagerAccess | undefined = globalThis.navigator?.storage,
): Promise<'granted' | 'not-granted' | 'unsupported'> {
  if (!storage?.persist) return 'unsupported'
  return (await storage.persist()) ? 'granted' : 'not-granted'
}
