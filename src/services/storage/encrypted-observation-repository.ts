import { validateObservationCollection } from '../../domain/observation-validation'
import type { Observation, TagConfiguration } from '../../domain/types'
import { validateTagConfiguration } from '../../config/tag-config'
import type { ObservationRepository } from '../observation-store'
import type { CredentialMetadata } from '../security/credentials'
import { decryptJson, encryptJson } from '../security/encryption'
import {
  VAULT_FORMAT_VERSION,
  type EncryptedObservationRecord,
  type EncryptedSettingRecord,
  type VaultDatabase,
  type VaultMetadata,
} from './database'
import {
  storageError,
  UnsupportedVaultVersionError,
  VaultAlreadyExistsError,
  VaultConflictError,
  VaultIntegrityError,
  VaultNotInitializedError,
} from './errors'

const opaqueId =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const TAG_CONFIGURATION_SETTING_ID = 'tag-configuration'

type TagConfigurationUpdate =
  | { action: 'keep' }
  | { action: 'clear' }
  | { action: 'set'; config: TagConfiguration }

export function validateVaultMetadata(metadata: VaultMetadata) {
  if (metadata.formatVersion !== VAULT_FORMAT_VERSION)
    throw new UnsupportedVaultVersionError()
  if (
    metadata.id !== 'vault' ||
    typeof metadata.vaultId !== 'string' ||
    !opaqueId.test(metadata.vaultId) ||
    !Number.isSafeInteger(metadata.revision) ||
    metadata.revision < 0
  )
    throw new VaultIntegrityError()
}

async function readSnapshot(db: VaultDatabase) {
  try {
    return await db.transaction(
      'r',
      db.records,
      db.metadata,
      db.settings,
      async () => ({
        metadata: await db.metadata.get('vault'),
        records: await db.records.toArray(),
        settings: await db.settings.toArray(),
        metadataCount: await db.metadata.count(),
      }),
    )
  } catch (error) {
    throw storageError(error)
  }
}

function settingContext(vaultId: string) {
  return [TAG_CONFIGURATION_SETTING_ID, vaultId] as const
}

async function decryptTagConfiguration(
  payload: EncryptedSettingRecord,
  key: CryptoKey,
  vaultId: string,
): Promise<TagConfiguration> {
  try {
    return validateTagConfiguration(
      await decryptJson(key, payload, settingContext(vaultId)),
      { allowEmpty: true },
    )
  } catch {
    throw new VaultIntegrityError()
  }
}

/** Used by an unlocked encrypted session; setup/unlock owns this lifecycle. */
export class EncryptedObservationRepository implements ObservationRepository {
  private queue: Promise<void> = Promise.resolve()

  private constructor(
    private db: VaultDatabase,
    private key: CryptoKey,
    private vaultId: string,
    private revision: number,
  ) {}

  static async create(
    db: VaultDatabase,
    key: CryptoKey,
    options: { vaultId?: string; credentials?: CredentialMetadata } = {},
  ): Promise<EncryptedObservationRepository> {
    const vaultId = options.vaultId ?? crypto.randomUUID()
    if (options.credentials && options.credentials.vaultId !== vaultId)
      throw new VaultIntegrityError()
    const revision = 0
    const manifest = await encryptJson(key, { recordIds: [] }, [
      'manifest',
      vaultId,
      revision,
    ])
    try {
      await db.transaction(
        'rw',
        db.records,
        db.metadata,
        db.credentials,
        db.settings,
        async () => {
          if (
            (await db.metadata.count()) ||
            (await db.records.count()) ||
            (await db.credentials.count()) ||
            (await db.settings.count())
          )
            throw new VaultAlreadyExistsError()
          await db.metadata.add({
            id: 'vault',
            formatVersion: VAULT_FORMAT_VERSION,
            vaultId,
            revision,
            manifest,
          })
          if (options.credentials) await db.credentials.add(options.credentials)
        },
      )
    } catch (error) {
      if (error instanceof VaultAlreadyExistsError) throw error
      throw storageError(error)
    }
    return new EncryptedObservationRepository(db, key, vaultId, revision)
  }

  static async open(
    db: VaultDatabase,
    key: CryptoKey,
  ): Promise<{
    repository: EncryptedObservationRepository
    observations: Observation[]
    tagConfiguration: TagConfiguration | null
  }> {
    const { metadata, records, settings, metadataCount } =
      await readSnapshot(db)
    if (!metadata) {
      if (records.length || metadataCount || settings.length)
        throw new VaultIntegrityError()
      throw new VaultNotInitializedError()
    }
    if (metadataCount !== 1) throw new VaultIntegrityError()
    validateVaultMetadata(metadata)
    if (
      settings.length > 1 ||
      (settings.length === 1 && settings[0].id !== TAG_CONFIGURATION_SETTING_ID)
    )
      throw new VaultIntegrityError()
    const manifest = await decryptJson(key, metadata.manifest, [
      'manifest',
      metadata.vaultId,
      metadata.revision,
    ])
    if (
      typeof manifest !== 'object' ||
      manifest === null ||
      !('recordIds' in manifest) ||
      !Array.isArray(manifest.recordIds) ||
      manifest.recordIds.some(
        (id) => typeof id !== 'string' || !opaqueId.test(id),
      ) ||
      new Set(manifest.recordIds).size !== manifest.recordIds.length ||
      manifest.recordIds.length !== records.length
    )
      throw new VaultIntegrityError()
    const ids = new Set(manifest.recordIds)
    if (records.some((record) => !ids.has(record.id)))
      throw new VaultIntegrityError()
    const decrypted = await Promise.all(
      records.map((record) =>
        decryptJson(key, record, ['observation', metadata.vaultId, record.id]),
      ),
    )
    let observations: Observation[]
    try {
      observations = validateObservationCollection(decrypted)
    } catch {
      throw new VaultIntegrityError()
    }
    const tagConfiguration = settings.length
      ? await decryptTagConfiguration(settings[0], key, metadata.vaultId)
      : null
    return {
      repository: new EncryptedObservationRepository(
        db,
        key,
        metadata.vaultId,
        metadata.revision,
      ),
      observations,
      tagConfiguration,
    }
  }

  async replaceAll(observations: readonly Observation[]): Promise<void> {
    // Validation and encryption are outside the IDB transaction. Awaiting Web
    // Crypto inside an IDB transaction risks premature auto-commit.
    const candidate = validateObservationCollection(observations)
    return this.enqueueReplacement(candidate, { action: 'keep' })
  }

  async restoreBackup(
    observations: readonly Observation[],
    tagConfiguration: TagConfiguration,
  ): Promise<void> {
    const candidate = validateObservationCollection(observations)
    const config = validateTagConfiguration(tagConfiguration, {
      allowEmpty: true,
    })
    return this.enqueueReplacement(candidate, {
      action: 'set',
      config,
    })
  }

  private enqueueReplacement(
    observations: Observation[],
    tagUpdate: TagConfigurationUpdate,
  ): Promise<void> {
    const operation = this.queue.then(() =>
      this.replace(observations, tagUpdate),
    )
    this.queue = operation.catch(() => {
      /* Keep the queue usable after failure. */
    })
    return operation
  }

  private async replace(
    observations: Observation[],
    tagUpdate: TagConfigurationUpdate,
  ) {
    if (this.revision >= Number.MAX_SAFE_INTEGER)
      throw new UnsupportedVaultVersionError()
    const revision = this.revision + 1
    const records: EncryptedObservationRecord[] = await Promise.all(
      observations.map(async (observation) => {
        const id = crypto.randomUUID()
        return {
          id,
          ...(await encryptJson(this.key, observation, [
            'observation',
            this.vaultId,
            id,
          ])),
        }
      }),
    )
    const manifest = await encryptJson(
      this.key,
      { recordIds: records.map((record) => record.id) },
      ['manifest', this.vaultId, revision],
    )
    const encryptedSetting =
      tagUpdate.action === 'set'
        ? {
            id: TAG_CONFIGURATION_SETTING_ID,
            ...(await encryptJson(
              this.key,
              tagUpdate.config,
              settingContext(this.vaultId),
            )),
          }
        : null
    try {
      await this.db.transaction(
        'rw',
        this.db.records,
        this.db.metadata,
        this.db.settings,
        async () => {
          const current = await this.db.metadata.get('vault')
          if (
            !current ||
            current.vaultId !== this.vaultId ||
            current.revision !== this.revision
          )
            throw new VaultConflictError()
          validateVaultMetadata(current)
          // Compare-and-swap is checked under the same IDB readwrite transaction
          // as replacement, so independent tabs cannot silently lose updates.
          await this.db.records.clear()
          await this.db.records.bulkAdd(records)
          if (tagUpdate.action === 'set' && encryptedSetting) {
            await this.db.settings.put(encryptedSetting)
          } else if (tagUpdate.action === 'clear') {
            await this.db.settings.delete(TAG_CONFIGURATION_SETTING_ID)
          }
          await this.db.metadata.put({
            id: 'vault',
            formatVersion: VAULT_FORMAT_VERSION,
            vaultId: this.vaultId,
            revision,
            manifest,
          })
        },
      )
    } catch (error) {
      if (
        error instanceof VaultConflictError ||
        error instanceof UnsupportedVaultVersionError ||
        error instanceof VaultIntegrityError
      )
        throw error
      throw storageError(error)
    }
    // Resolve only after Dexie's complete transaction promise, not a put().
    this.revision = revision
  }

  async readTagConfiguration(): Promise<TagConfiguration | null> {
    const row = await this.readSetting()
    if (!row) return null
    return decryptTagConfiguration(row, this.key, this.vaultId)
  }

  async saveTagConfiguration(value: TagConfiguration): Promise<void> {
    const config = validateTagConfiguration(value, { allowEmpty: true })
    const encrypted: EncryptedSettingRecord = {
      id: TAG_CONFIGURATION_SETTING_ID,
      ...(await encryptJson(this.key, config, settingContext(this.vaultId))),
    }
    await this.writeSetting(encrypted)
  }

  async resetTagConfiguration(): Promise<void> {
    await this.writeSetting(null)
  }

  private async readSetting(): Promise<EncryptedSettingRecord | null> {
    try {
      const rows = await this.db.settings.toArray()
      if (rows.length === 0) return null
      if (rows.length !== 1 || rows[0].id !== TAG_CONFIGURATION_SETTING_ID) {
        throw new VaultIntegrityError()
      }
      return rows[0]
    } catch (error) {
      if (error instanceof VaultIntegrityError) throw error
      throw storageError(error)
    }
  }

  private async writeSetting(
    encrypted: EncryptedSettingRecord | null,
  ): Promise<void> {
    try {
      await this.db.transaction(
        'rw',
        this.db.settings,
        this.db.metadata,
        async () => {
          const current = await this.db.metadata.get('vault')
          if (!current || current.vaultId !== this.vaultId)
            throw new VaultIntegrityError()
          validateVaultMetadata(current)
          if (encrypted) {
            await this.db.settings.put(encrypted)
          } else {
            await this.db.settings.delete(TAG_CONFIGURATION_SETTING_ID)
          }
        },
      )
    } catch (error) {
      if (
        error instanceof VaultIntegrityError ||
        error instanceof UnsupportedVaultVersionError
      )
        throw error
      throw storageError(error)
    }
  }
}
