import { describe, expect, it, vi } from 'vitest'
import { readStorageHealth, requestPersistentStorage } from './storage-health'

describe('storage health helpers', () => {
  it('reports persistent storage and finite byte estimates', async () => {
    await expect(
      readStorageHealth({
        persisted: async () => true,
        estimate: async () => ({ usage: 1024, quota: 8192 }),
      }),
    ).resolves.toEqual({
      persistence: 'persistent',
      usageBytes: 1024,
      quotaBytes: 8192,
    })
  })

  it('reports best-effort and unsupported persistence without pretending to be durable', async () => {
    await expect(
      readStorageHealth({
        persisted: async () => false,
        estimate: async () => ({ usage: 0, quota: 0 }),
      }),
    ).resolves.toMatchObject({
      persistence: 'best-effort',
      usageBytes: 0,
      quotaBytes: 0,
    })
    await expect(readStorageHealth(undefined)).resolves.toEqual({
      persistence: 'unsupported',
      usageBytes: undefined,
      quotaBytes: undefined,
    })
    await expect(readStorageHealth({})).resolves.toEqual({
      persistence: 'unsupported',
      usageBytes: undefined,
      quotaBytes: undefined,
    })
  })

  it('drops negative and non-finite storage estimates', async () => {
    await expect(
      readStorageHealth({
        persisted: async () => false,
        estimate: async () => ({
          usage: Number.NaN,
          quota: -1,
        }),
      }),
    ).resolves.toEqual({
      persistence: 'best-effort',
      usageBytes: undefined,
      quotaBytes: undefined,
    })
    await expect(
      readStorageHealth({
        persisted: async () => true,
        estimate: async () => ({
          usage: Number.POSITIVE_INFINITY,
          quota: undefined,
        }),
      }),
    ).resolves.toEqual({
      persistence: 'persistent',
      usageBytes: undefined,
      quotaBytes: undefined,
    })
  })

  it('requests persistent storage only through an explicit helper call', async () => {
    const unsupported = vi.fn()
    await expect(
      requestPersistentStorage({ persisted: unsupported } as Parameters<
        typeof requestPersistentStorage
      >[0]),
    ).resolves.toBe('unsupported')
    expect(unsupported).not.toHaveBeenCalled()

    await expect(
      requestPersistentStorage({ persist: async () => true }),
    ).resolves.toBe('granted')
    await expect(
      requestPersistentStorage({ persist: async () => false }),
    ).resolves.toBe('not-granted')
  })
})
