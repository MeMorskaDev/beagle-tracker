import type { ObservationStore } from '../services/observation-store'

/**
 * Lock only after pending writes settle; a failed write keeps the session
 * unlocked so the draft is not silently discarded.
 */
export async function lockAfterPendingWrites({
  store,
  lock,
}: {
  store: ObservationStore
  lock: () => void | Promise<void>
}): Promise<boolean> {
  await store.waitForPendingWrites()
  if (store.getSnapshot().saveState === 'error') return false
  await lock()
  return true
}
