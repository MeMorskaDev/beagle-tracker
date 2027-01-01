import { describe, expect, it, vi } from 'vitest'
import {
  ObservationStore,
  type ObservationRepository,
} from './observation-store'
import type { Observation } from '../domain/types'

function deferred() {
  let resolve!: () => void
  let reject!: (error: Error) => void
  const promise = new Promise<void>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

describe('observation write service', () => {
  it('waits for completion and serializes rapid edits and deletes', async () => {
    const first = deferred()
    const second = deferred()
    let committed: readonly Observation[] = []
    const repository: ObservationRepository = {
      replaceAll: vi
        .fn()
        .mockImplementationOnce(async (records: Observation[]) => {
          await first.promise
          committed = records
        })
        .mockImplementationOnce(async (records: Observation[]) => {
          await second.promise
          committed = records
        }),
    }
    const store = new ObservationStore(repository)
    store.edit('2026-01-01', 'morning', { kind: 'good' })
    await Promise.resolve()
    expect(store.getSnapshot().saveState).toBe('saving')
    store.edit('2026-01-01', 'morning', undefined, 'Synthetic latest note')
    store.deleteDay('2026-01-01')
    expect(repository.replaceAll).toHaveBeenCalledTimes(1)
    first.resolve()
    await vi.waitFor(() =>
      expect(repository.replaceAll).toHaveBeenCalledTimes(2),
    )
    expect(store.getSnapshot().saveState).toBe('saving')
    expect(store.getSnapshot().observations).toEqual([])
    second.resolve()
    await vi.waitFor(() =>
      expect(store.getSnapshot().saveState).toBe('session'),
    )
    expect(committed).toEqual([])
  })

  it('retains failed drafts, retries, and preserves identity and the other period', async () => {
    const repository = {
      replaceAll: vi
        .fn()
        .mockRejectedValueOnce(new Error('Synthetic failure'))
        .mockResolvedValue(undefined),
    }
    const store = new ObservationStore(repository)
    store.edit('2026-01-01', 'morning', undefined, 'Synthetic morning')
    await vi.waitFor(() => expect(store.getSnapshot().saveState).toBe('error'))
    const initial = store.getSnapshot().observations[0]
    store.retry()
    await vi.waitFor(() =>
      expect(store.getSnapshot().saveState).toBe('session'),
    )
    store.edit('2026-01-01', 'morning', { kind: 'good' }, 'Synthetic morning')
    store.edit('2026-01-01', 'evening', { kind: 'good' })
    expect(store.getSnapshot().observations[0]).toMatchObject({
      id: initial.id,
      createdAt: initial.createdAt,
    })
    store.edit('2026-01-01', 'morning')
    expect(store.getSnapshot().observations).toHaveLength(1)
    expect(store.getSnapshot().observations[0].period).toBe('evening')
    store.edit('2026-01-01', 'evening', undefined, '   ')
    expect(store.getSnapshot().observations).toEqual([])
  })

  it('does not let a stale failure replace the latest save state', async () => {
    const first = deferred()
    const repository = {
      replaceAll: vi
        .fn()
        .mockReturnValueOnce(first.promise)
        .mockResolvedValue(undefined),
    }
    const store = new ObservationStore(repository)
    store.edit('2026-01-01', 'morning', { kind: 'good' })
    await Promise.resolve()
    store.edit('2026-01-01', 'evening', { kind: 'good' })
    first.reject(new Error('Synthetic failure'))
    await vi.waitFor(() =>
      expect(store.getSnapshot().saveState).toBe('session'),
    )
    expect(store.getSnapshot().observations).toHaveLength(2)
  })

  it('reports Saved in encrypted mode only after the write commits', async () => {
    const first = deferred()
    const store = new ObservationStore(
      { replaceAll: () => first.promise },
      [],
      'encrypted',
    )
    store.edit('2026-01-01', 'morning', { kind: 'good' })
    expect(store.getSnapshot().saveState).toBe('saving')
    const pending = store.waitForPendingWrites()
    let released = false
    void pending.then(() => {
      released = true
    })
    await Promise.resolve()
    expect(released).toBe(false)
    first.resolve()
    await pending
    expect(released).toBe(true)
    expect(store.getSnapshot().saveState).toBe('saved')
  })

  it('replaces all observations only after restore commits and preserves old data on failure', async () => {
    const initial: Observation[] = [
      {
        id: 'old',
        date: '2026-01-01',
        period: 'morning',
        status: { kind: 'good' },
        createdAt: '2026-01-01T08:00:00.000Z',
        updatedAt: '2026-01-01T08:00:00.000Z',
      },
    ]
    const restored: Observation[] = [
      {
        id: 'restored',
        date: '2026-02-02',
        period: 'evening',
        status: { kind: 'good' },
        createdAt: '2026-02-02T20:00:00.000Z',
        updatedAt: '2026-02-02T20:00:00.000Z',
      },
    ]
    const pending = deferred()
    const repository = {
      replaceAll: vi
        .fn()
        .mockRejectedValueOnce(new Error('Synthetic restore failure'))
        .mockImplementationOnce(async () => {
          await pending.promise
        }),
    }
    const store = new ObservationStore(repository, initial, 'encrypted')

    await expect(store.restoreAll(restored)).rejects.toThrow(
      'Synthetic restore failure',
    )
    expect(store.getSnapshot().observations).toEqual(initial)
    expect(store.getSnapshot().saveState).toBe('idle')

    const restoring = store.restoreAll(restored)
    await Promise.resolve()
    expect(store.getSnapshot().observations).toEqual(initial)
    pending.resolve()
    await restoring
    expect(store.getSnapshot().observations).toEqual(restored)
    expect(store.getSnapshot().saveState).toBe('saved')
    expect(store.getSnapshot().observations).not.toBe(restored)
  })

  it('uses the atomic backup restore hook when tag configuration is supplied', async () => {
    const restored: Observation[] = [
      {
        id: 'restored',
        date: '2026-03-03',
        period: 'morning',
        status: { kind: 'good' },
        createdAt: '2026-03-03T08:00:00.000Z',
        updatedAt: '2026-03-03T08:00:00.000Z',
      },
    ]
    const config = {
      version: 1,
      tags: [
        {
          id: 'restored-tag',
          code: 'R',
          name: 'Restored',
          description: '',
          colour: '#123456',
          active: true,
        },
      ],
    }
    const repository = {
      replaceAll: vi.fn(async () => undefined),
      restoreBackup: vi.fn(async () => undefined),
    }
    const store = new ObservationStore(repository, [], 'encrypted')

    await store.restoreAll(restored, config)

    expect(repository.restoreBackup).toHaveBeenCalledWith(restored, config)
    expect(repository.replaceAll).not.toHaveBeenCalled()
    expect(store.getSnapshot().observations).toEqual(restored)
  })

  it('queues restore after earlier writes so a stale write cannot overwrite restored data', async () => {
    const first = deferred()
    const committed: Observation[][] = []
    const repository = {
      replaceAll: vi.fn(async (records: Observation[]) => {
        if (committed.length === 0) await first.promise
        committed.push(records)
      }),
    }
    const store = new ObservationStore(repository, [], 'encrypted')
    const restored: Observation[] = [
      {
        id: 'restored',
        date: '2026-03-03',
        period: 'morning',
        status: { kind: 'good' },
        createdAt: '2026-03-03T08:00:00.000Z',
        updatedAt: '2026-03-03T08:00:00.000Z',
      },
    ]
    store.edit('2026-03-04', 'morning', { kind: 'good' })
    const restoring = store.restoreAll(restored)
    first.resolve()
    await restoring
    expect(committed).toHaveLength(2)
    expect(committed[1]).toEqual(restored)
    expect(store.getSnapshot().observations).toEqual(restored)
  })
})
