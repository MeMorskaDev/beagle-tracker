import type { Observation, TagConfiguration } from '../../domain/types'
import {
  credentialContext,
  createCredentialSetup,
  createWrappedCredential,
  pinRetryDelayMs,
  unwrapCredentialKey,
  validateCredentialMetadata,
  validatePin,
  type CredentialMetadata,
} from './credentials'
import { generateDataEncryptionKey } from './encryption'
import {
  CredentialLockedError,
  InvalidPinError,
  InvalidRecoveryKeyError,
  RetryThrottleError,
} from './errors'
import {
  generateRecoveryKey,
  normalizeRecoveryKey,
  recoveryKeyKdfInput,
} from './recovery-key'
import {
  openVaultDatabase,
  type VaultDatabase,
  type VaultMetadata,
} from '../storage/database'
import {
  EncryptedObservationRepository,
  validateVaultMetadata,
} from '../storage/encrypted-observation-repository'
import {
  storageError,
  VaultIntegrityError,
  VaultNotInitializedError,
  UnsupportedVaultVersionError,
} from '../storage/errors'

export interface VaultServiceOptions {
  dbName?: string
  now?: () => number
}

interface VaultState {
  vault: VaultMetadata
  credentials: CredentialMetadata
}

async function readRows(db: VaultDatabase) {
  try {
    return await db.transaction(
      'r',
      db.records,
      db.metadata,
      db.credentials,
      db.settings,
      async () => ({
        vaults: await db.metadata.toArray(),
        credentials: await db.credentials.toArray(),
        recordCount: await db.records.count(),
        settingCount: await db.settings.count(),
      }),
    )
  } catch (error) {
    throw storageError(error)
  }
}

async function readVaultState(db: VaultDatabase): Promise<VaultState> {
  const rows = await readRows(db)
  if (rows.vaults.length === 0 && rows.credentials.length === 0) {
    if (rows.recordCount || rows.settingCount) throw new VaultIntegrityError()
    throw new VaultNotInitializedError()
  }
  if (
    rows.vaults.length !== 1 ||
    rows.vaults[0].id !== 'vault' ||
    rows.credentials.length !== 1 ||
    rows.credentials[0].id !== 'credentials' ||
    rows.settingCount > 1
  ) {
    throw new VaultIntegrityError()
  }
  const vault = rows.vaults[0]
  validateVaultMetadata(vault)
  const credentials = validateCredentialMetadata(rows.credentials[0])
  if (credentials.vaultId !== vault.vaultId) throw new VaultIntegrityError()
  return { vault, credentials }
}

async function updateCredentials(
  db: VaultDatabase,
  vaultId: string,
  update: (current: CredentialMetadata) => CredentialMetadata,
): Promise<void> {
  try {
    await db.transaction('rw', db.credentials, async () => {
      const current = await db.credentials.get('credentials')
      if (!current) throw new VaultIntegrityError()
      const validated = validateCredentialMetadata(current)
      if (validated.vaultId !== vaultId) throw new VaultIntegrityError()
      const next = validateCredentialMetadata(update(validated))
      if (next.vaultId !== vaultId) throw new VaultIntegrityError()
      await db.credentials.put(next)
    })
  } catch (error) {
    if (
      error instanceof VaultIntegrityError ||
      error instanceof UnsupportedVaultVersionError
    ) {
      throw error
    }
    throw storageError(error)
  }
}

function withoutNextAllowed(metadata: CredentialMetadata): CredentialMetadata {
  const next = { ...metadata }
  delete next.nextAllowedAttemptAt
  return next
}

async function authenticatePinForRewrap(
  db: VaultDatabase,
  vault: VaultMetadata,
  credentials: CredentialMetadata,
  pin: string,
  now: number,
): Promise<CryptoKey> {
  if (
    credentials.nextAllowedAttemptAt !== undefined &&
    now < credentials.nextAllowedAttemptAt
  ) {
    throw new RetryThrottleError(credentials.nextAllowedAttemptAt - now)
  }
  try {
    return await unwrapCredentialKey(
      credentials.pin,
      pin,
      credentials.kdf,
      credentialContext(vault.vaultId, 'pin'),
      'rewrap',
    )
  } catch (error) {
    if (!(error instanceof VaultIntegrityError)) throw error
    const failedAttempts = credentials.failedAttempts + 1
    const delay = pinRetryDelayMs(failedAttempts)
    const nextAllowedAttemptAt = delay ? now + delay : undefined
    await updateCredentials(db, vault.vaultId, (current) => ({
      ...current,
      failedAttempts,
      nextAllowedAttemptAt,
    }))
    throw new InvalidPinError(failedAttempts, nextAllowedAttemptAt)
  }
}

async function resetPinFailures(
  db: VaultDatabase,
  vaultId: string,
): Promise<void> {
  await updateCredentials(db, vaultId, (current) =>
    withoutNextAllowed({ ...current, failedAttempts: 0 }),
  )
}

export class UnlockedVaultSession {
  private db: VaultDatabase | null

  tagConfiguration: TagConfiguration | null

  constructor(
    db: VaultDatabase,
    readonly repository: EncryptedObservationRepository,
    readonly observations: readonly Observation[],
    readonly vaultId: string,
    private readonly now: () => number,
    tagConfiguration: TagConfiguration | null = null,
  ) {
    this.db = db
    this.tagConfiguration = tagConfiguration
  }

  async saveTagConfiguration(config: TagConfiguration): Promise<void> {
    this.requireDb()
    await this.repository.saveTagConfiguration(config)
    this.tagConfiguration = config
  }

  async resetTagConfiguration(): Promise<void> {
    this.requireDb()
    await this.repository.resetTagConfiguration()
    this.tagConfiguration = null
  }

  async reloadTagConfiguration(): Promise<TagConfiguration | null> {
    this.requireDb()
    this.tagConfiguration = await this.repository.readTagConfiguration()
    return this.tagConfiguration
  }

  private requireDb(): VaultDatabase {
    if (!this.db) throw new CredentialLockedError()
    return this.db
  }

  lock(): void {
    this.db?.close()
    this.db = null
  }

  async changePin(currentPin: string, newPin: string): Promise<void> {
    validatePin(currentPin)
    validatePin(newPin)
    const db = this.requireDb()
    const { vault, credentials } = await readVaultState(db)
    if (vault.vaultId !== this.vaultId) throw new VaultIntegrityError()
    const now = this.now()
    const dek = await authenticatePinForRewrap(
      db,
      vault,
      credentials,
      currentPin,
      now,
    )
    const pin = await createWrappedCredential(
      dek,
      newPin,
      credentials.kdf,
      credentialContext(vault.vaultId, 'pin'),
    )
    await updateCredentials(db, vault.vaultId, (current) =>
      withoutNextAllowed({ ...current, pin, failedAttempts: 0 }),
    )
  }

  async prepareRecoveryKeyReplacement(
    currentPin: string,
  ): Promise<PreparedRecoveryKeyReplacement> {
    validatePin(currentPin)
    const db = this.requireDb()
    const { vault, credentials } = await readVaultState(db)
    if (vault.vaultId !== this.vaultId) throw new VaultIntegrityError()
    const now = this.now()
    const dek = await authenticatePinForRewrap(
      db,
      vault,
      credentials,
      currentPin,
      now,
    )
    await resetPinFailures(db, vault.vaultId)
    const recoveryKey = generateRecoveryKey()
    const recovery = await createWrappedCredential(
      dek,
      recoveryKeyKdfInput(recoveryKey),
      credentials.kdf,
      credentialContext(vault.vaultId, 'recovery'),
    )
    let active = true
    return {
      recoveryKey,
      cancel: () => {
        active = false
      },
      commit: async () => {
        if (!active) throw new CredentialLockedError()
        const currentDb = this.requireDb()
        await updateCredentials(currentDb, vault.vaultId, (current) =>
          withoutNextAllowed({ ...current, recovery, failedAttempts: 0 }),
        )
        active = false
      },
    }
  }
}

export interface PreparedRecoveryKeyReplacement {
  recoveryKey: string
  commit: () => Promise<void>
  cancel: () => void
}

export class VaultService {
  private readonly dbName: string
  private readonly now: () => number

  constructor(options: VaultServiceOptions = {}) {
    this.dbName = options.dbName ?? 'beagle-vault'
    this.now = options.now ?? (() => Date.now())
  }

  async inspect(): Promise<'uninitialized' | 'initialized'> {
    const db = await openVaultDatabase(this.dbName)
    try {
      const rows = await readRows(db)
      if (
        rows.vaults.length === 0 &&
        rows.credentials.length === 0 &&
        rows.recordCount === 0 &&
        rows.settingCount === 0
      ) {
        return 'uninitialized'
      }
      if (
        rows.vaults.length !== 1 ||
        rows.credentials.length !== 1 ||
        rows.vaults[0].id !== 'vault' ||
        rows.credentials[0].id !== 'credentials' ||
        rows.settingCount > 1
      ) {
        throw new VaultIntegrityError()
      }
      const vault = rows.vaults[0]
      validateVaultMetadata(vault)
      const credentials = validateCredentialMetadata(rows.credentials[0])
      if (credentials.vaultId !== vault.vaultId) {
        throw new VaultIntegrityError()
      }
      return 'initialized'
    } finally {
      db.close()
    }
  }

  async setup(pin: string, recoveryKey: string): Promise<UnlockedVaultSession> {
    validatePin(pin)
    normalizeRecoveryKey(recoveryKey)
    const db = await openVaultDatabase(this.dbName)
    let keepOpen = false
    try {
      const vaultId = crypto.randomUUID()
      const dek = await generateDataEncryptionKey()
      const { metadata, sessionKey } = await createCredentialSetup({
        vaultId,
        pin,
        recoveryKey,
        dek,
      })
      const repository = await EncryptedObservationRepository.create(
        db,
        sessionKey,
        { vaultId, credentials: metadata },
      )
      keepOpen = true
      return new UnlockedVaultSession(db, repository, [], vaultId, this.now)
    } finally {
      if (!keepOpen) db.close()
    }
  }

  async unlockWithPin(pin: string): Promise<UnlockedVaultSession> {
    validatePin(pin)
    const db = await openVaultDatabase(this.dbName)
    let keepOpen = false
    try {
      const { vault, credentials } = await readVaultState(db)
      const now = this.now()
      if (
        credentials.nextAllowedAttemptAt !== undefined &&
        now < credentials.nextAllowedAttemptAt
      ) {
        throw new RetryThrottleError(credentials.nextAllowedAttemptAt - now)
      }
      let sessionKey: CryptoKey
      try {
        sessionKey = await unwrapCredentialKey(
          credentials.pin,
          pin,
          credentials.kdf,
          credentialContext(vault.vaultId, 'pin'),
          'session',
        )
      } catch (error) {
        if (!(error instanceof VaultIntegrityError)) throw error
        const failedAttempts = credentials.failedAttempts + 1
        const delay = pinRetryDelayMs(failedAttempts)
        const nextAllowedAttemptAt = delay ? now + delay : undefined
        await updateCredentials(db, vault.vaultId, (current) => ({
          ...current,
          failedAttempts,
          nextAllowedAttemptAt,
        }))
        throw new InvalidPinError(failedAttempts, nextAllowedAttemptAt)
      }
      const { repository, observations, tagConfiguration } =
        await EncryptedObservationRepository.open(db, sessionKey)
      if (
        credentials.failedAttempts !== 0 ||
        credentials.nextAllowedAttemptAt !== undefined
      ) {
        await resetPinFailures(db, vault.vaultId)
      }
      keepOpen = true
      return new UnlockedVaultSession(
        db,
        repository,
        observations,
        vault.vaultId,
        this.now,
        tagConfiguration,
      )
    } finally {
      if (!keepOpen) db.close()
    }
  }

  async recoverWithKey(
    recoveryKey: string,
    newPin: string,
  ): Promise<UnlockedVaultSession> {
    validatePin(newPin)
    const normalizedKey = normalizeRecoveryKey(recoveryKey)
    const db = await openVaultDatabase(this.dbName)
    let keepOpen = false
    try {
      const { vault, credentials } = await readVaultState(db)
      let dek: CryptoKey
      try {
        dek = await unwrapCredentialKey(
          credentials.recovery,
          recoveryKeyKdfInput(normalizedKey),
          credentials.kdf,
          credentialContext(vault.vaultId, 'recovery'),
          'rewrap',
        )
      } catch (error) {
        if (error instanceof VaultIntegrityError) {
          throw new InvalidRecoveryKeyError()
        }
        throw error
      }
      const pin = await createWrappedCredential(
        dek,
        newPin,
        credentials.kdf,
        credentialContext(vault.vaultId, 'pin'),
      )
      const sessionKey = await unwrapCredentialKey(
        pin,
        newPin,
        credentials.kdf,
        credentialContext(vault.vaultId, 'pin'),
        'session',
      )
      const { repository, observations, tagConfiguration } =
        await EncryptedObservationRepository.open(db, sessionKey)
      await updateCredentials(db, vault.vaultId, (current) =>
        withoutNextAllowed({ ...current, pin, failedAttempts: 0 }),
      )
      keepOpen = true
      return new UnlockedVaultSession(
        db,
        repository,
        observations,
        vault.vaultId,
        this.now,
        tagConfiguration,
      )
    } finally {
      if (!keepOpen) db.close()
    }
  }
}
