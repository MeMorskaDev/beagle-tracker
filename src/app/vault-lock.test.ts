import { describe, expect, it, vi } from 'vitest'
import { ObservationStore } from '../services/observation-store'
import { lockAfterPendingWrites } from './vault-lock'

function deferred() {
  let resolve!: () => void
  let reject!: (error: Error) => void
  const promise = new Promise<void>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

describe('session locking', () => {
  it('waits for an in-flight encrypted write before clearing session state', async () => {
    const write = deferred()
    const store = new ObservationStore(
      { replaceAll: () => write.promise },
      [],
      'encrypted',
    )
    store.edit('2026-01-01', 'morning', { kind: 'good' })
    const lock = vi.fn()
    const result = lockAfterPendingWrites({ store, lock })
    await Promise.resolve()
    expect(lock).not.toHaveBeenCalled()
    expect(store.getSnapshot().saveState).toBe('saving')

    write.resolve()
    expect(await result).toBe(true)
    expect(lock).toHaveBeenCalledTimes(1)
    expect(store.getSnapshot().saveState).toBe('saved')
  })

  it('refuses to lock and preserves unsaved edits after a write failure', async () => {
    const store = new ObservationStore(
      {
        replaceAll: vi.fn().mockRejectedValue(
          Object.assign(new Error('Storage failed'), {
            name: 'VaultStorageError',
          }),
        ),
      },
      [],
      'encrypted',
    )
    store.edit('2026-01-01', 'morning', undefined, 'Synthetic draft')
    await vi.waitFor(() => expect(store.getSnapshot().saveState).toBe('error'))
    const lock = vi.fn()
    expect(await lockAfterPendingWrites({ store, lock })).toBe(false)
    expect(lock).not.toHaveBeenCalled()
    expect(store.getSnapshot().observations[0].note).toBe('Synthetic draft')
    expect(store.getSnapshot().saveError).toContain('Storage failed')
  })
})
