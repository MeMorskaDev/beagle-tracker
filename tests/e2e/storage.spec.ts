import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import type { Observation } from '../../src/domain/types'

interface SyntheticStorageHarness {
  save(note: string): Promise<string>
  read(): Promise<Observation[]>
  inspect(): Promise<{
    fields: string[][]
    plaintextPresent: boolean
    revision: number
  }>
  close(): void
}

declare global {
  interface Window {
    syntheticStorageHarness?: SyntheticStorageHarness
  }
}

// Test-only harness runs in the browser using Vite's source-module URLs. It is
// not an application route, debug endpoint or production unlock mechanism.
async function installHarness(
  page: Page,
  name: string,
  initialize: boolean,
  navigate = true,
) {
  if (navigate) await page.goto('/')
  const modules = {
    encryption: new URL('src/services/security/encryption.ts', page.url()).href,
    database: new URL('src/services/storage/database.ts', page.url()).href,
    repository: new URL(
      'src/services/storage/encrypted-observation-repository.ts',
      page.url(),
    ).href,
  }
  await page.evaluate(
    async ({ name, initialize, modules }) => {
      const { generateDataEncryptionKey } = await import(modules.encryption)
      const { openVaultDatabase } = await import(modules.database)
      const { EncryptedObservationRepository } = await import(
        modules.repository
      )
      const channel = new BroadcastChannel(`${name}:synthetic-test-key`)
      let key: CryptoKey
      if (initialize) {
        key = await generateDataEncryptionKey()
        // Structured-clone a synthetic runtime key between test tabs without
        // saving it to browser storage or returning it to the test runner.
        channel.onmessage = (event) => {
          if (event.data === 'synthetic-key-request') channel.postMessage(key)
        }
      } else {
        key = await new Promise<CryptoKey>((resolve, reject) => {
          const timer = setTimeout(
            () => reject(new Error('Synthetic key channel timed out')),
            5000,
          )
          channel.onmessage = (event) => {
            clearTimeout(timer)
            resolve(event.data as CryptoKey)
          }
          channel.postMessage('synthetic-key-request')
        })
        channel.close()
      }
      const db = await openVaultDatabase(name)
      const repository = initialize
        ? await EncryptedObservationRepository.create(db, key)
        : (await EncryptedObservationRepository.open(db, key)).repository
      window.syntheticStorageHarness = {
        async save(note) {
          try {
            await repository.replaceAll([
              {
                id: 'synthetic-logical-id',
                date: '2026-01-01',
                period: 'morning',
                status: { kind: 'good' },
                note,
                createdAt: '2026-01-01T12:00:00.000Z',
                updatedAt: '2026-01-01T12:00:00.000Z',
              },
            ])
            return 'committed'
          } catch (error) {
            return error instanceof Error ? error.name : 'UnknownError'
          }
        },
        async read() {
          return (await EncryptedObservationRepository.open(db, key))
            .observations
        },
        async inspect() {
          const rows: {
            id: string
            iv: ArrayBuffer
            ciphertext: ArrayBuffer
          }[] = await db.records.toArray()
          return {
            fields: rows.map((row) => Object.keys(row).sort()),
            plaintextPresent: rows.some(
              (row) =>
                row.id === 'synthetic-logical-id' ||
                new TextDecoder()
                  .decode(row.ciphertext)
                  .includes('Synthetic browser note') ||
                new TextDecoder().decode(row.ciphertext).includes('2026-01-01'),
            ),
            revision: (await db.metadata.get('vault')).revision,
          }
        },
        close() {
          channel.close()
          db.close()
          delete window.syntheticStorageHarness
        },
      }
    },
    { name, initialize, modules },
  )
}

test('native IndexedDB rejects stale writes across tabs and decrypts committed records after reload', async ({
  page,
  context,
}) => {
  const name = `phase3-synthetic-${randomUUID()}`
  const second = await context.newPage()
  try {
    await installHarness(page, name, true)
    await installHarness(second, name, false)
    expect(
      await page.evaluate(() =>
        window.syntheticStorageHarness!.save(
          'Synthetic browser note, first tab',
        ),
      ),
    ).toBe('committed')
    expect(
      await second.evaluate(() =>
        window.syntheticStorageHarness!.save(
          'Synthetic browser note, stale tab',
        ),
      ),
    ).toBe('VaultConflictError')
    const stored = await page.evaluate(() =>
      window.syntheticStorageHarness!.inspect(),
    )
    expect(stored).toEqual({
      fields: [['ciphertext', 'formatVersion', 'id', 'iv']],
      plaintextPresent: false,
      revision: 1,
    })
    await second.reload()
    await installHarness(second, name, false, false)
    expect(
      (await second.evaluate(() => window.syntheticStorageHarness!.read()))[0]
        .note,
    ).toBe('Synthetic browser note, first tab')
    expect(
      await second.evaluate(() =>
        window.syntheticStorageHarness!.save(
          'Synthetic browser note, reopened tab',
        ),
      ),
    ).toBe('committed')
    expect(
      await page.evaluate(() =>
        window.syntheticStorageHarness!.save(
          'Synthetic browser note, now stale first tab',
        ),
      ),
    ).toBe('VaultConflictError')
    expect(
      (await second.evaluate(() => window.syntheticStorageHarness!.read()))[0]
        .note,
    ).toBe('Synthetic browser note, reopened tab')
  } finally {
    await second.evaluate(() => window.syntheticStorageHarness?.close())
    await page.evaluate(() => window.syntheticStorageHarness?.close())
    await second.close()
    await page.evaluate(
      (name) =>
        new Promise<void>((resolve, reject) => {
          const request = indexedDB.deleteDatabase(name)
          request.onsuccess = () => resolve()
          request.onerror = () =>
            reject(new Error('Synthetic database cleanup failed'))
          request.onblocked = () =>
            reject(new Error('Synthetic database cleanup blocked'))
        }),
      name,
    )
  }
})
