import 'fake-indexeddb/auto'
import { webcrypto } from 'node:crypto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Observation } from '../../domain/types'
import { InvalidObservationError } from '../../domain/observation-validation'
import { generateDataEncryptionKey } from '../security/encryption'
import { openVaultDatabase, type VaultDatabase } from './database'
import { EncryptedObservationRepository } from './encrypted-observation-repository'
import {
  UnsupportedVaultVersionError,
  VaultAlreadyExistsError,
  VaultConflictError,
  VaultIntegrityError,
  VaultNotInitializedError,
  VaultStorageError,
} from './errors'

const connections: VaultDatabase[] = []
const names = new Set<string>()

beforeEach(() => {
  vi.stubGlobal('crypto', webcrypto)
})
afterEach(async () => {
  connections.splice(0).forEach((db) => db.close())
  for (const name of names) await Dexie.delete(name)
  names.clear()
})

async function database(name = `synthetic-${crypto.randomUUID()}`) {
  names.add(name)
  const db = await openVaultDatabase(name)
  connections.push(db)
  return db
}

function fixture(
  note = 'Synthetic private note',
  period: 'morning' | 'evening' = 'morning',
): Observation {
  return {
    id: `synthetic-${period}`,
    date: '2026-01-01',
    period,
    note,
    status: {
      kind: 'symptoms',
      tags: [
        {
          id: 'c',
          code: 'C',
          name: 'Synthetic historical tag',
          colour: '#aabbcc',
        },
      ],
    },
    createdAt: '2026-01-01T12:00:00.000Z',
    updatedAt: '2026-01-01T12:00:00.000Z',
  }
}

async function raw(db: VaultDatabase) {
  return {
    records: await db.records.toArray(),
    metadata: await db.metadata.toArray(),
    settings: await db.settings.toArray(),
  }
}

describe('encrypted observation repository', () => {
  it('creates only on explicit setup and refuses to overwrite an existing vault', async () => {
    const db = await database()
    const key = await generateDataEncryptionKey()
    await expect(
      EncryptedObservationRepository.open(db, key),
    ).rejects.toBeInstanceOf(VaultNotInitializedError)
    expect(await db.metadata.count()).toBe(0)
    await EncryptedObservationRepository.create(db, key)
    const before = await raw(db)
    await expect(
      EncryptedObservationRepository.create(db, key),
    ).rejects.toBeInstanceOf(VaultAlreadyExistsError)
    expect(await raw(db)).toEqual(before)
  })

  it('round-trips across connections with only ciphertext, opaque IDs and non-health metadata at rest', async () => {
    const db = await database()
    const key = await generateDataEncryptionKey()
    const repository = await EncryptedObservationRepository.create(db, key)
    const observations = [
      fixture(),
      { ...fixture('Synthetic note-only', 'evening'), status: undefined },
    ]
    await repository.replaceAll(observations)
    const stored = await raw(db)
    expect(stored.records).toHaveLength(2)
    for (const record of stored.records) {
      expect(Object.keys(record).sort()).toEqual([
        'ciphertext',
        'formatVersion',
        'id',
        'iv',
      ])
      expect(record.id).not.toContain('synthetic')
      expect(record.iv.byteLength).toBe(12)
      expect(record.ciphertext.byteLength).toBeGreaterThan(16)
      const bytes = new TextDecoder().decode(record.ciphertext)
      expect(bytes).not.toContain('Synthetic private note')
      expect(bytes).not.toContain('2026-01-01')
    }
    expect(Object.keys(stored.metadata[0]).sort()).toEqual([
      'formatVersion',
      'id',
      'manifest',
      'revision',
      'vaultId',
    ])
    expect(db.tables.every((table) => table.schema.indexes.length === 0)).toBe(
      true,
    )
    const anotherConnection = await database(db.name)
    const reopened = await EncryptedObservationRepository.open(
      anotherConnection,
      key,
    )
    expect(
      reopened.observations.sort((a, b) => a.period.localeCompare(b.period)),
    ).toEqual(observations.sort((a, b) => a.period.localeCompare(b.period)))
    await reopened.repository.replaceAll([observations[0]])
    expect(
      (await EncryptedObservationRepository.open(db, key)).observations,
    ).toEqual([observations[0]])
    await reopened.repository.replaceAll([])
    expect(
      (await EncryptedObservationRepository.open(db, key)).observations,
    ).toEqual([])
    expect(await db.metadata.count()).toBe(1)
  })

  it('validates before replacement and leaves current records unchanged on invalid input', async () => {
    const db = await database()
    const key = await generateDataEncryptionKey()
    const repository = await EncryptedObservationRepository.create(db, key)
    await repository.replaceAll([fixture()])
    const before = await raw(db)
    await expect(
      repository.replaceAll([fixture(), { ...fixture(), id: 'other' }]),
    ).rejects.toBeInstanceOf(InvalidObservationError)
    expect(await raw(db)).toEqual(before)
  })

  it('rejects a wrong key without mutating any ciphertext or metadata', async () => {
    const db = await database()
    const key = await generateDataEncryptionKey()
    const repository = await EncryptedObservationRepository.create(db, key)
    await repository.replaceAll([fixture()])
    const before = await raw(db)
    await expect(
      EncryptedObservationRepository.open(
        db,
        await generateDataEncryptionKey(),
      ),
    ).rejects.toBeInstanceOf(VaultIntegrityError)
    expect(await raw(db)).toEqual(before)
  })

  it.each([
    'missing-record',
    'extra-record',
    'changed-record',
    'changed-revision',
  ] as const)(
    'fails closed on %s without resetting the database',
    async (change) => {
      const db = await database()
      const key = await generateDataEncryptionKey()
      const repository = await EncryptedObservationRepository.create(db, key)
      await repository.replaceAll([fixture()])
      const record = (await db.records.toArray())[0]
      if (change === 'missing-record') await db.records.delete(record.id)
      if (change === 'extra-record')
        await db.records.add({ ...record, id: crypto.randomUUID() })
      if (change === 'changed-record') {
        new Uint8Array(record.ciphertext)[0] ^= 1
        await db.records.put(record)
      }
      if (change === 'changed-revision')
        await db.metadata.update('vault', { revision: 100 })
      const before = await raw(db)
      await expect(
        EncryptedObservationRepository.open(db, key),
      ).rejects.toBeInstanceOf(VaultIntegrityError)
      expect(await raw(db)).toEqual(before)
    },
  )

  it('serializes two writes made through the same repository', async () => {
    const db = await database()
    const key = await generateDataEncryptionKey()
    const repository = await EncryptedObservationRepository.create(db, key)
    await Promise.all([
      repository.replaceAll([fixture('Synthetic first')]),
      repository.replaceAll([fixture('Synthetic latest')]),
    ])
    expect(
      (await EncryptedObservationRepository.open(db, key)).observations[0].note,
    ).toBe('Synthetic latest')
    expect((await db.metadata.get('vault'))?.revision).toBe(2)
  })

  it('atomically rejects a stale writer on another connection and never blindly retries over newer data', async () => {
    const db = await database()
    const key = await generateDataEncryptionKey()
    const first = await EncryptedObservationRepository.create(db, key)
    const secondDb = await database(db.name)
    const { repository: second } = await EncryptedObservationRepository.open(
      secondDb,
      key,
    )
    const results = await Promise.allSettled([
      first.replaceAll([fixture('Synthetic first tab')]),
      second.replaceAll([fixture('Synthetic second tab')]),
    ])
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1)
    const failure = results.find(
      (result) => result.status === 'rejected',
    ) as PromiseRejectedResult
    expect(failure.reason).toBeInstanceOf(VaultConflictError)
    const stale = results[0].status === 'rejected' ? first : second
    const before = await raw(db)
    await expect(stale.replaceAll([])).rejects.toBeInstanceOf(
      VaultConflictError,
    )
    expect(await raw(db)).toEqual(before)
  })

  it('rolls back a failed replacement after clear(), reports quota failure and permits an explicit retry', async () => {
    const db = await database()
    const key = await generateDataEncryptionKey()
    const repository = await EncryptedObservationRepository.create(db, key)
    await repository.replaceAll([fixture()])
    const before = await raw(db)
    const fail = () => {
      throw new DOMException('Synthetic quota failure', 'QuotaExceededError')
    }
    db.records.hook('creating', fail)
    await expect(
      repository.replaceAll([fixture('Synthetic changed note')]),
    ).rejects.toMatchObject({ name: 'VaultStorageError', reason: 'quota' })
    expect(await raw(db)).toEqual(before)
    db.records.hook('creating').unsubscribe(fail)
    await repository.replaceAll([fixture('Synthetic retried note')])
    expect(
      (await EncryptedObservationRepository.open(db, key)).observations[0].note,
    ).toBe('Synthetic retried note')
  })

  it('does not acknowledge writes on an unavailable connection', async () => {
    const db = await database()
    const repository = await EncryptedObservationRepository.create(
      db,
      await generateDataEncryptionKey(),
    )
    db.close()
    await expect(repository.replaceAll([fixture()])).rejects.toBeInstanceOf(
      VaultStorageError,
    )
  })

  it('resolves replacement only after the transaction completion event', async () => {
    const db = await database()
    const repository = await EncryptedObservationRepository.create(
      db,
      await generateDataEncryptionKey(),
    )
    const completed = vi.fn()
    db.records.hook('creating', () => {
      Dexie.currentTransaction!.on('complete', completed)
    })
    await repository.replaceAll([fixture()])
    expect(completed).toHaveBeenCalledTimes(1)
  })

  it('rolls back record changes when the final metadata write fails', async () => {
    const db = await database()
    const key = await generateDataEncryptionKey()
    const repository = await EncryptedObservationRepository.create(db, key)
    await repository.replaceAll([fixture()])
    const before = await raw(db)
    const fail = () => {
      throw new Error('Synthetic metadata transaction failure')
    }
    db.metadata.hook('updating', fail)
    await expect(
      repository.replaceAll([fixture('Synthetic replacement')]),
    ).rejects.toBeInstanceOf(VaultStorageError)
    expect(await raw(db)).toEqual(before)
    db.metadata.hook('updating').unsubscribe(fail)
    expect(
      (await EncryptedObservationRepository.open(db, key)).observations,
    ).toEqual([fixture()])
  })

  it('encrypts, reopens and resets custom tag configuration without plaintext labels', async () => {
    const db = await database()
    const key = await generateDataEncryptionKey()
    const repository = await EncryptedObservationRepository.create(db, key)
    await repository.replaceAll([fixture()])
    const config = {
      version: 1,
      tags: [
        {
          id: 'synthetic-tag',
          code: 'X',
          name: 'Synthetic private symptom',
          description: '',
          colour: '#123456',
          active: true,
        },
      ],
    }

    expect(
      (await EncryptedObservationRepository.open(db, key)).tagConfiguration,
    ).toBeNull()
    await repository.saveTagConfiguration(config)
    const stored = await raw(db)
    expect(stored.settings).toHaveLength(1)
    expect(Object.keys(stored.settings[0]).sort()).toEqual([
      'ciphertext',
      'formatVersion',
      'id',
      'iv',
    ])
    expect(stored.settings[0].id).toBe('tag-configuration')
    const bytes = new TextDecoder().decode(stored.settings[0].ciphertext)
    expect(bytes).not.toContain('Synthetic private symptom')
    expect(bytes).not.toContain('synthetic-tag')

    const reopened = await EncryptedObservationRepository.open(db, key)
    expect(reopened.tagConfiguration).toEqual(config)
    const anotherConnection = await database(db.name)
    expect(
      (await EncryptedObservationRepository.open(anotherConnection, key))
        .tagConfiguration,
    ).toEqual(config)

    await repository.resetTagConfiguration()
    expect(
      (await EncryptedObservationRepository.open(db, key)).tagConfiguration,
    ).toBeNull()
    expect((await raw(db)).settings).toEqual([])
  })

  it('restores observations and tags atomically and rejects invalid or failing restores', async () => {
    const db = await database()
    const key = await generateDataEncryptionKey()
    const repository = await EncryptedObservationRepository.create(db, key)
    await repository.replaceAll([fixture('Synthetic before')])
    const config = {
      version: 1,
      tags: [
        {
          id: 'restored-tag',
          code: 'R',
          name: 'Restored symptom',
          description: '',
          colour: '#abcdef',
          active: true,
        },
      ],
    }

    await repository.restoreBackup([fixture('Synthetic restored')], config)
    const opened = await EncryptedObservationRepository.open(db, key)
    expect(opened.observations[0].note).toBe('Synthetic restored')
    expect(opened.tagConfiguration).toEqual(config)

    const before = await raw(db)
    await expect(
      repository.restoreBackup([fixture('Synthetic rejected')], {
        version: 1,
        tags: [
          {
            id: 'a',
            code: 'C',
            name: 'A',
            description: '',
            colour: '#112233',
            active: true,
          },
          {
            id: 'b',
            code: 'C',
            name: 'B',
            description: '',
            colour: '#223344',
            active: true,
          },
        ],
      }),
    ).rejects.toThrow(/code "C" is duplicated/)
    expect(await raw(db)).toEqual(before)

    const fail = () => {
      throw new Error('Synthetic restore transaction failure')
    }
    db.metadata.hook('updating', fail)
    await expect(
      repository.restoreBackup([fixture('Synthetic partial')], {
        version: 1,
        tags: [],
      }),
    ).rejects.toBeInstanceOf(VaultStorageError)
    db.metadata.hook('updating').unsubscribe(fail)
    expect(await raw(db)).toEqual(before)
  })

  it('rejects future payload versions and never resets data', async () => {
    const db = await database()
    const key = await generateDataEncryptionKey()
    await EncryptedObservationRepository.create(db, key)
    await db.metadata.update('vault', { formatVersion: 2 as 1 })
    const before = await raw(db)
    await expect(
      EncryptedObservationRepository.open(db, key),
    ).rejects.toBeInstanceOf(UnsupportedVaultVersionError)
    expect(await raw(db)).toEqual(before)
  })

  it('rejects a future database schema without downgrading or deleting it', async () => {
    const name = `synthetic-future-${crypto.randomUUID()}`
    names.add(name)
    const future = new Dexie(name)
    future.version(4).stores({
      records: '&id',
      metadata: '&id',
      credentials: '&id',
      settings: '&id',
    })
    await future.open()
    await future
      .table('metadata')
      .put({ id: 'future-marker', value: 'Synthetic future format' })
    future.close()
    await expect(openVaultDatabase(name)).rejects.toBeInstanceOf(
      UnsupportedVaultVersionError,
    )
    const verify = new Dexie(name)
    await verify.open()
    try {
      expect(verify.verno).toBe(4)
      expect(await verify.table('metadata').get('future-marker')).toMatchObject(
        { value: 'Synthetic future format' },
      )
    } finally {
      verify.close()
    }
  })

  it('migrates a v1 vault schema to add the credentials and settings tables without losing data', async () => {
    const name = `synthetic-v1-${crypto.randomUUID()}`
    names.add(name)
    const v1 = new Dexie(name)
    v1.version(1).stores({ records: '&id', metadata: '&id' })
    await v1.open()
    const marker = new Uint8Array([1, 2, 3, 4]).buffer
    await v1.table('metadata').put({
      id: 'vault-marker',
      formatVersion: 1,
      vaultId: 'synthetic',
      revision: 0,
      manifest: { formatVersion: 1, iv: marker, ciphertext: marker },
    })
    await v1.table('records').put({
      id: 'record-marker',
      formatVersion: 1,
      iv: marker,
      ciphertext: marker,
    })
    v1.close()

    const migrated = await openVaultDatabase(name)
    connections.push(migrated)
    expect(migrated.verno).toBe(3)
    expect(await migrated.table('metadata').get('vault-marker')).toMatchObject({
      vaultId: 'synthetic',
    })
    expect(await migrated.records.get('record-marker')).toMatchObject({
      formatVersion: 1,
    })
    expect(await migrated.credentials.count()).toBe(0)
    expect(await migrated.settings.count()).toBe(0)
  })

  it('preserves the prior schema and ciphertext if a future transactional migration aborts', async () => {
    const db = await database()
    const key = await generateDataEncryptionKey()
    const repository = await EncryptedObservationRepository.create(db, key)
    await repository.replaceAll([fixture()])
    const before = await raw(db)
    db.close()
    const upgrade = new Dexie(db.name)
    upgrade.version(3).stores({
      records: '&id',
      metadata: '&id',
      credentials: '&id',
      settings: '&id',
    })
    upgrade
      .version(4)
      .stores({
        records: '&id',
        metadata: '&id',
        credentials: '&id',
        settings: '&id',
        future: '&id',
      })
      .upgrade(async (transaction) => {
        await transaction.table('records').clear()
        throw new Error('Synthetic migration failure')
      })
    await expect(upgrade.open()).rejects.toThrow('Synthetic migration failure')
    upgrade.close()
    const reopened = await database(db.name)
    expect(reopened.verno).toBe(3)
    expect(await raw(reopened)).toEqual(before)
    expect(
      (await EncryptedObservationRepository.open(reopened, key)).observations,
    ).toEqual([fixture()])
  })
})
