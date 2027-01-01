import 'fake-indexeddb/auto'
import { webcrypto } from 'node:crypto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Observation } from '../../domain/types'
import {
  PBKDF2_ITERATIONS,
  PRODUCTION_KDF_PARAMETERS,
  pinRetryDelayMs,
} from './credentials'
import {
  PinFormatError,
  RetryThrottleError,
  InvalidPinError,
  InvalidRecoveryKeyError,
  RecoveryKeyFormatError,
  CredentialLockedError,
} from './errors'
import { generateRecoveryKey } from './recovery-key'
import { UnlockedVaultSession, VaultService } from './vault-service'
import { openVaultDatabase, type VaultDatabase } from '../storage/database'
import {
  UnsupportedVaultVersionError,
  VaultAlreadyExistsError,
} from '../storage/errors'

const names = new Set<string>()
const sessions: UnlockedVaultSession[] = []

beforeEach(() => {
  vi.stubGlobal('crypto', webcrypto)
})

afterEach(async () => {
  sessions.splice(0).forEach((session) => session.lock())
  for (const name of names) await Dexie.delete(name)
  names.clear()
})

function fixture(note = 'Synthetic encrypted note'): Observation {
  return {
    id: 'synthetic-record',
    date: '2026-01-01',
    period: 'morning',
    status: { kind: 'good' },
    note,
    createdAt: '2026-01-01T12:00:00.000Z',
    updatedAt: '2026-01-01T12:00:00.000Z',
  }
}

function service(now: () => number = () => Date.now()) {
  const name = `synthetic-vault-${crypto.randomUUID()}`
  names.add(name)
  return { name, vault: new VaultService({ dbName: name, now }) }
}

function track(session: UnlockedVaultSession) {
  sessions.push(session)
  return session
}

async function raw(name: string) {
  const db: VaultDatabase = await openVaultDatabase(name)
  try {
    return {
      records: await db.records.toArray(),
      metadata: await db.metadata.toArray(),
      credentials: await db.credentials.toArray(),
      settings: await db.settings.toArray(),
    }
  } finally {
    db.close()
  }
}

function containsText(value: unknown, text: string): boolean {
  if (typeof value === 'string') return value.includes(text)
  if (value instanceof ArrayBuffer) {
    return new TextDecoder().decode(new Uint8Array(value)).includes(text)
  }
  if (ArrayBuffer.isView(value)) {
    return new TextDecoder()
      .decode(new Uint8Array(value.buffer, value.byteOffset, value.byteLength))
      .includes(text)
  }
  if (Array.isArray(value))
    return value.some((item) => containsText(item, text))
  if (typeof value === 'object' && value !== null) {
    return Object.values(value).some((item) => containsText(item, text))
  }
  return false
}

describe('encrypted vault credentials and session lifecycle', () => {
  it('sets up credentials atomically with only ciphertext and wrapped-key metadata at rest', async () => {
    const { name, vault } = service()
    const pin = '123456'
    const recoveryKey = generateRecoveryKey()
    await expect(vault.inspect()).resolves.toBe('uninitialized')

    const session = track(await vault.setup(pin, recoveryKey))
    expect(session.observations).toEqual([])
    await session.repository.replaceAll([fixture()])
    await expect(vault.inspect()).resolves.toBe('initialized')

    const stored = await raw(name)
    expect(stored.metadata).toHaveLength(1)
    expect(stored.metadata[0]).toMatchObject({
      id: 'vault',
      formatVersion: 1,
      revision: 1,
    })
    expect(stored.credentials).toHaveLength(1)
    expect(stored.credentials[0]).toMatchObject({
      id: 'credentials',
      formatVersion: 1,
      kdf: PRODUCTION_KDF_PARAMETERS,
      failedAttempts: 0,
    })
    expect(stored.credentials[0].kdf.iterations).toBe(PBKDF2_ITERATIONS)
    expect(containsText(stored, pin)).toBe(false)
    expect(containsText(stored, recoveryKey)).toBe(false)
    expect(containsText(stored, recoveryKey.replaceAll('-', ''))).toBe(false)
    expect(containsText(stored, 'Synthetic encrypted note')).toBe(false)
    expect(containsText(stored, '2026-01-01')).toBe(false)
    expect(JSON.stringify(stored)).not.toContain(pin)
    expect(JSON.stringify(stored)).not.toContain(recoveryKey)

    await expect(
      vault.setup('654321', generateRecoveryKey()),
    ).rejects.toBeInstanceOf(VaultAlreadyExistsError)
  })

  it('persists and resets user tag configuration only inside the encrypted vault', async () => {
    const { name, vault } = service()
    const config = {
      version: 1,
      tags: [
        {
          id: 'synthetic-tag',
          code: 'X',
          name: 'Synthetic private tag',
          description: '',
          colour: '#123456',
          active: true,
        },
      ],
    }
    const session = track(await vault.setup('123456', generateRecoveryKey()))
    expect(session.tagConfiguration).toBeNull()
    await session.saveTagConfiguration(config)
    expect(session.tagConfiguration).toEqual(config)
    session.lock()

    const stored = await raw(name)
    expect(stored.settings).toHaveLength(1)
    expect(containsText(stored, 'Synthetic private tag')).toBe(false)
    const unlocked = track(await vault.unlockWithPin('123456'))
    expect(unlocked.tagConfiguration).toEqual(config)
    await unlocked.resetTagConfiguration()
    expect(unlocked.tagConfiguration).toBeNull()
    unlocked.lock()

    const afterReset = track(await vault.unlockWithPin('123456'))
    expect(afterReset.tagConfiguration).toBeNull()
  })

  it('unlocks the same encrypted data with PIN or recovery key and sets a new PIN on recovery', async () => {
    const { vault } = service()
    const recoveryKey = generateRecoveryKey()
    const first = track(await vault.setup('123456', recoveryKey))
    await first.repository.replaceAll([fixture()])
    first.lock()

    const withPin = track(await vault.unlockWithPin('123456'))
    expect(withPin.observations).toEqual([fixture()])
    withPin.lock()

    const recovered = track(await vault.recoverWithKey(recoveryKey, '654321'))
    expect(recovered.observations).toEqual([fixture()])
    recovered.lock()

    await expect(vault.unlockWithPin('123456')).rejects.toBeInstanceOf(
      InvalidPinError,
    )
    const newPin = track(await vault.unlockWithPin('654321'))
    expect(newPin.observations).toEqual([fixture()])
    newPin.lock()
  })

  it('progressive PIN throttling persists across reloads and resets only after success', async () => {
    let now = 1_000_000
    const { name, vault } = service(() => now)
    const recoveryKey = generateRecoveryKey()
    const session = track(await vault.setup('123456', recoveryKey))
    await session.repository.replaceAll([fixture()])
    session.lock()
    const beforeFailure = await raw(name)
    const expectedDelays = [
      0, 0, 0, 5_000, 15_000, 30_000, 60_000, 300_000, 300_000,
    ]
    expect(
      Array.from({ length: 9 }, (_, index) => pinRetryDelayMs(index + 1)),
    ).toEqual(expectedDelays)

    for (let attempt = 1; attempt <= 3; attempt++) {
      await expect(vault.unlockWithPin('000000')).rejects.toMatchObject({
        name: 'InvalidPinError',
        attempts: attempt,
        nextAllowedAttemptAt: undefined,
      })
    }

    await expect(vault.unlockWithPin('000000')).rejects.toMatchObject({
      name: 'InvalidPinError',
      attempts: 4,
      nextAllowedAttemptAt: now + 5_000,
    })
    const afterFourth = await raw(name)
    expect(afterFourth.metadata).toEqual(beforeFailure.metadata)
    expect(afterFourth.records).toEqual(beforeFailure.records)
    expect(afterFourth.credentials[0]).toMatchObject({
      failedAttempts: 4,
      nextAllowedAttemptAt: now + 5_000,
    })

    const reloaded = new VaultService({ dbName: name, now: () => now })
    await expect(reloaded.unlockWithPin('123456')).rejects.toBeInstanceOf(
      RetryThrottleError,
    )
    await expect(reloaded.unlockWithPin('000000')).rejects.toMatchObject({
      retryAfterMs: 5_000,
    })
    expect((await raw(name)).credentials[0].failedAttempts).toBe(4)

    now += 5_000
    await expect(reloaded.unlockWithPin('000000')).rejects.toMatchObject({
      attempts: 5,
      nextAllowedAttemptAt: now + 15_000,
    })
    const afterFifth = await raw(name)
    expect(afterFifth.metadata).toEqual(beforeFailure.metadata)
    expect(afterFifth.records).toEqual(beforeFailure.records)

    now += 15_000
    const unlocked = track(await reloaded.unlockWithPin('123456'))
    expect(unlocked.observations).toEqual([fixture()])
    expect((await raw(name)).credentials[0]).toMatchObject({
      failedAttempts: 0,
    })
    expect(
      (await raw(name)).credentials[0].nextAllowedAttemptAt,
    ).toBeUndefined()
  })

  it('rejects malformed or wrong recovery keys without mutating security metadata or records', async () => {
    const { name, vault } = service()
    const recoveryKey = generateRecoveryKey()
    const session = track(await vault.setup('123456', recoveryKey))
    await session.repository.replaceAll([fixture()])
    session.lock()
    const before = await raw(name)

    const corrupted =
      (recoveryKey[0] === '0' ? '1' : '0') + recoveryKey.slice(1)
    await expect(
      vault.recoverWithKey(corrupted, '654321'),
    ).rejects.toBeInstanceOf(RecoveryKeyFormatError)
    await expect(
      vault.recoverWithKey('not-a-key', '654321'),
    ).rejects.toBeInstanceOf(RecoveryKeyFormatError)
    await expect(
      vault.recoverWithKey(generateRecoveryKey(), '654321'),
    ).rejects.toBeInstanceOf(InvalidRecoveryKeyError)
    await expect(
      vault.recoverWithKey(recoveryKey, '12345'),
    ).rejects.toBeInstanceOf(PinFormatError)
    expect(await raw(name)).toEqual(before)
  })

  it('changes the PIN only after authenticating the current PIN and preserves observations and recovery access', async () => {
    const { name, vault } = service()
    const recoveryKey = generateRecoveryKey()
    const setup = track(await vault.setup('123456', recoveryKey))
    await setup.repository.replaceAll([fixture()])
    const recordsBefore = (await raw(name)).records

    await expect(setup.changePin('000000', '654321')).rejects.toBeInstanceOf(
      InvalidPinError,
    )
    expect((await raw(name)).records).toEqual(recordsBefore)
    await expect(setup.changePin('123456', '12345')).rejects.toBeInstanceOf(
      PinFormatError,
    )

    await setup.changePin('123456', '654321')
    expect((await raw(name)).records).toEqual(recordsBefore)
    setup.lock()

    await expect(vault.unlockWithPin('123456')).rejects.toBeInstanceOf(
      InvalidPinError,
    )
    const withNewPin = track(await vault.unlockWithPin('654321'))
    expect(withNewPin.observations).toEqual([fixture()])
    withNewPin.lock()

    const recovered = track(await vault.recoverWithKey(recoveryKey, '111111'))
    expect(recovered.observations).toEqual([fixture()])
  })

  it('regenerates the recovery key only on explicit commit and invalidates the previous key', async () => {
    const { name, vault } = service()
    const oldKey = generateRecoveryKey()
    const setup = track(await vault.setup('123456', oldKey))
    await setup.repository.replaceAll([fixture()])
    const recordsBefore = (await raw(name)).records
    const credentialsBefore = (await raw(name)).credentials[0]

    const cancelled = await setup.prepareRecoveryKeyReplacement('123456')
    expect(cancelled.recoveryKey).not.toBe(oldKey)
    cancelled.cancel()
    await expect(cancelled.commit()).rejects.toBeInstanceOf(
      CredentialLockedError,
    )
    expect((await raw(name)).credentials[0].recovery).toEqual(
      credentialsBefore.recovery,
    )

    const prepared = await setup.prepareRecoveryKeyReplacement('123456')
    expect(prepared.recoveryKey).not.toBe(oldKey)
    await prepared.commit()
    expect((await raw(name)).records).toEqual(recordsBefore)
    setup.lock()

    await expect(vault.recoverWithKey(oldKey, '654321')).rejects.toBeInstanceOf(
      InvalidRecoveryKeyError,
    )
    const withPin = track(await vault.unlockWithPin('123456'))
    expect(withPin.observations).toEqual([fixture()])
    withPin.lock()
    const recovered = track(
      await vault.recoverWithKey(prepared.recoveryKey, '654321'),
    )
    expect(recovered.observations).toEqual([fixture()])
    recovered.lock()
    const afterRecovery = track(await vault.unlockWithPin('654321'))
    expect(afterRecovery.observations).toEqual([fixture()])
  })

  it('fails closed on inconsistent or future credential metadata without deleting data', async () => {
    const { name, vault } = service()
    const session = track(await vault.setup('123456', generateRecoveryKey()))
    await session.repository.replaceAll([fixture()])
    const before = await raw(name)
    const db = await openVaultDatabase(name)
    await db.credentials.update('credentials', { formatVersion: 2 as 1 })
    db.close()
    await session.lock()
    await expect(vault.inspect()).rejects.toBeInstanceOf(
      UnsupportedVaultVersionError,
    )
    const after = await raw(name)
    expect(after.records).toEqual(before.records)
    expect(after.metadata).toEqual(before.metadata)
    expect(after.credentials[0].formatVersion).toBe(2)
  })

  it('rejects credential operations after the session is locked', async () => {
    const { vault } = service()
    const session = track(await vault.setup('123456', generateRecoveryKey()))
    session.lock()
    await expect(session.changePin('123456', '654321')).rejects.toBeInstanceOf(
      CredentialLockedError,
    )
    await expect(
      session.prepareRecoveryKeyReplacement('123456'),
    ).rejects.toBeInstanceOf(CredentialLockedError)
  })
})
