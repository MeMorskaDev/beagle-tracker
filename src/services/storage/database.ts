import Dexie, { type EntityTable } from 'dexie'
import type { CredentialMetadata } from '../security/credentials'
import type { EncryptedPayload } from '../security/encryption'
import { UnsupportedVaultVersionError, VaultStorageError } from './errors'

export const DATABASE_VERSION = 3
export const VAULT_FORMAT_VERSION = 1

export interface EncryptedObservationRecord extends EncryptedPayload {
  // Fresh physical identifiers; never use a date/period or another domain key.
  id: string
}

export interface EncryptedSettingRecord extends EncryptedPayload {
  id: string
}

export interface VaultMetadata {
  id: 'vault'
  formatVersion: typeof VAULT_FORMAT_VERSION
  vaultId: string
  revision: number
  manifest: EncryptedPayload
}

export class VaultDatabase extends Dexie {
  records!: EntityTable<EncryptedObservationRecord, 'id'>
  metadata!: EntityTable<VaultMetadata, 'id'>
  credentials!: EntityTable<CredentialMetadata, 'id'>
  settings!: EntityTable<EncryptedSettingRecord, 'id'>

  constructor(name = 'beagle-vault') {
    super(name, { autoOpen: false })
    // Append future migrations with version(...).upgrade(...). Never reset or
    // delete an existing database when open, decryption or migration fails.
    this.version(1).stores({ records: '&id', metadata: '&id' })
    this.version(2).stores({
      records: '&id',
      metadata: '&id',
      credentials: '&id',
    })
    this.version(DATABASE_VERSION).stores({
      records: '&id',
      metadata: '&id',
      credentials: '&id',
      settings: '&id',
    })
  }
}

export async function openVaultDatabase(name?: string): Promise<VaultDatabase> {
  const db = new VaultDatabase(name)
  try {
    await db.open()
    // Dexie permits opening a newer compatible schema and `verno` may still
    // reflect our declaration. Check the actual IDB version (Dexie uses ×10).
    if (db.backendDB().version !== DATABASE_VERSION * 10)
      throw new UnsupportedVaultVersionError()
    return db
  } catch (error) {
    db.close()
    if (
      error instanceof UnsupportedVaultVersionError ||
      (typeof error === 'object' &&
        error !== null &&
        'name' in error &&
        error.name === 'VersionError')
    ) {
      throw new UnsupportedVaultVersionError()
    }
    throw new VaultStorageError('unavailable')
  }
}
