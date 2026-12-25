import { validateObservationCollection } from '../../domain/observation-validation'
import type { Observation } from '../../domain/types'
import type { ObservationRepository } from '../observation-store'
import type { CredentialMetadata } from '../security/credentials'
import { decryptJson, encryptJson } from '../security/encryption'
import {
  VAULT_FORMAT_VERSION,
  type EncryptedObservationRecord,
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
    return await db.transaction('r', db.records, db.metadata, async () => ({
      metadata: await db.metadata.get('vault'),
      records: await db.records.toArray(),
      metadataCount: await db.metadata.count(),
    }))
  } catch (error) {
    throw storageError(error)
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
        async () => {
          if (
            (await db.metadata.count()) ||
            (await db.records.count()) ||
            (await db.credentials.count())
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
  }> {
    const { metadata, records, metadataCount } = await readSnapshot(db)
    if (!metadata) {
      if (records.length || metadataCount) throw new VaultIntegrityError()
      throw new VaultNotInitializedError()
    }
    if (metadataCount !== 1) throw new VaultIntegrityError()
    validateVaultMetadata(metadata)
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
    return {
      repository: new EncryptedObservationRepository(
        db,
        key,
        metadata.vaultId,
        metadata.revision,
      ),
      observations,
    }
  }

  async replaceAll(observations: readonly Observation[]): Promise<void> {
    // Validation and encryption are outside the IDB transaction. Awaiting Web
    // Crypto inside an IDB transaction risks premature auto-commit.
    const candidate = validateObservationCollection(observations)
    const operation = this.queue.then(() => this.replace(candidate))
    this.queue = operation.catch(() => {
      /* Keep the queue usable after failure. */
    })
    return operation
  }

  private async replace(observations: Observation[]) {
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
    try {
      await this.db.transaction(
        'rw',
        this.db.records,
        this.db.metadata,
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
}
