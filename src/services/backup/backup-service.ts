import type { Observation, TagDefinition } from '../../domain/types'
import {
  decryptJson,
  encryptJson,
  type EncryptedPayload,
} from '../security/encryption'
import {
  BACKUP_FORMAT,
  BACKUP_FORMAT_VERSION,
  ENCRYPTED_CONTAINER_FORMAT,
  MONTHLY_EXPORT_FORMAT,
  buildFullBackupDocument,
  buildMonthlyExportDocument,
  createBackupPreview,
  formatMonthKey,
  validateEncryptedBackupContainer,
  validateFullBackupDocument,
  validateMonthlyExportDocument,
  type BackupPreview,
  type EncryptedBackupContainer,
  type FullBackupDocument,
  type MonthlyExportDocument,
  type ValidatedEncryptedBackupContainer,
} from './backup-format'
import {
  BACKUP_KDF_PARAMETERS,
  bytesToBase64,
  deriveBackupKey,
  randomBackupSalt,
  requireImportPassword,
  validateNewBackupPassword,
} from './backup-crypto'
import {
  BackupDecryptionError,
  BackupValidationError,
  UnsupportedBackupVersionError,
} from './errors'

export interface ExportFile {
  blob: Blob
  filename: string
}

export type InspectedBackupFile =
  | {
      type: 'plaintext'
      document: FullBackupDocument
      preview: BackupPreview
    }
  | {
      type: 'encrypted'
      container: ValidatedEncryptedBackupContainer
    }

function compactTimestamp(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z')
}

function jsonBlob(value: unknown): Blob {
  return new Blob([JSON.stringify(value, null, 2)], {
    type: 'application/json',
  })
}

async function encryptBackupDocument(
  document: FullBackupDocument | MonthlyExportDocument,
  kind: 'full-backup' | 'monthly-export',
  password: string,
): Promise<Blob> {
  validateNewBackupPassword(password)
  const kdf = { ...BACKUP_KDF_PARAMETERS }
  const salt = randomBackupSalt()
  const key = await deriveBackupKey(password, salt, kdf)
  const payload = await encryptJson(key, document, [
    'backup-container',
    BACKUP_FORMAT_VERSION,
    kind,
  ])
  const container: EncryptedBackupContainer = {
    format: ENCRYPTED_CONTAINER_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    kind,
    exportedAt: document.exportedAt,
    app: document.app,
    kdf,
    salt: bytesToBase64(salt),
    encryption: {
      algorithm: 'AES-GCM',
      iv: bytesToBase64(payload.iv),
      ciphertext: bytesToBase64(payload.ciphertext),
      tagLength: 128,
    },
  }
  return jsonBlob(container)
}

export async function createFullBackupExport({
  observations,
  tagDefinitions,
  encrypted,
  password = '',
  now = new Date(),
}: {
  observations: readonly Observation[]
  tagDefinitions: readonly TagDefinition[]
  encrypted: boolean
  password?: string
  now?: Date
}): Promise<ExportFile> {
  const exportedAt = now.toISOString()
  const document = buildFullBackupDocument({
    observations,
    tagDefinitions,
    exportedAt,
  })
  const stamp = compactTimestamp(now)
  if (encrypted) {
    return {
      blob: await encryptBackupDocument(document, 'full-backup', password),
      filename: `beagle-backup-${stamp}.encrypted.json`,
    }
  }
  return {
    blob: jsonBlob(document),
    filename: `beagle-backup-${stamp}.plaintext.json`,
  }
}

export async function createMonthlyJsonExport({
  observations,
  tagDefinitions,
  year,
  month,
  encrypted,
  password = '',
  now = new Date(),
}: {
  observations: readonly Observation[]
  tagDefinitions: readonly TagDefinition[]
  year: number
  month: number
  encrypted: boolean
  password?: string
  now?: Date
}): Promise<ExportFile> {
  const exportedAt = now.toISOString()
  const monthKey = formatMonthKey(year, month)
  const document = buildMonthlyExportDocument({
    observations,
    tagDefinitions,
    year,
    month,
    exportedAt,
  })
  if (encrypted) {
    return {
      blob: await encryptBackupDocument(document, 'monthly-export', password),
      filename: `beagle-monthly-${monthKey}.encrypted.json`,
    }
  }
  return {
    blob: jsonBlob(document),
    filename: `beagle-monthly-${monthKey}.plaintext.json`,
  }
}

function parseJsonFile(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch {
    throw new BackupValidationError(
      'This file is not valid JSON. No data was changed.',
    )
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function monthlyExportRejected(): never {
  throw new BackupValidationError(
    'This file is a monthly export, not a full backup. No data was changed.',
  )
}

export function inspectBackupFile(text: string): InspectedBackupFile {
  const parsed = parseJsonFile(text)
  if (!isRecord(parsed)) throw new BackupValidationError()

  if (parsed.format === ENCRYPTED_CONTAINER_FORMAT) {
    const container = validateEncryptedBackupContainer(parsed)
    if (container.kind !== 'full-backup') monthlyExportRejected()
    return { type: 'encrypted', container }
  }

  if (parsed.format === BACKUP_FORMAT) {
    const document = validateFullBackupDocument(parsed)
    return {
      type: 'plaintext',
      document,
      preview: createBackupPreview(document),
    }
  }

  if (parsed.format === MONTHLY_EXPORT_FORMAT) {
    if (parsed.formatVersion !== BACKUP_FORMAT_VERSION) {
      throw new UnsupportedBackupVersionError()
    }
    monthlyExportRejected()
  }

  if (
    typeof parsed.format === 'string' &&
    parsed.format.startsWith('beagle-') &&
    parsed.formatVersion !== undefined &&
    parsed.formatVersion !== BACKUP_FORMAT_VERSION
  ) {
    throw new UnsupportedBackupVersionError()
  }

  throw new BackupValidationError(
    'This is not a recognised Beagle backup file. No data was changed.',
  )
}

async function decryptContainerPayload(
  container: ValidatedEncryptedBackupContainer,
  password: string,
): Promise<unknown> {
  requireImportPassword(password)
  const key = await deriveBackupKey(password, container.salt, container.kdf)
  const payload: EncryptedPayload = {
    formatVersion: 1,
    iv: container.iv,
    ciphertext: container.ciphertext,
  }
  try {
    return await decryptJson(key, payload, [
      'backup-container',
      container.formatVersion,
      container.kind,
    ])
  } catch {
    throw new BackupDecryptionError()
  }
}

function sameEnvelopeMetadata(
  document: FullBackupDocument | MonthlyExportDocument,
  container: ValidatedEncryptedBackupContainer,
): boolean {
  return (
    document.exportedAt === container.exportedAt &&
    document.app.name === container.app.name &&
    document.app.version === container.app.version
  )
}

export async function decryptFullBackup(
  container: ValidatedEncryptedBackupContainer,
  password: string,
): Promise<FullBackupDocument> {
  if (container.kind !== 'full-backup') monthlyExportRejected()
  const decoded = await decryptContainerPayload(container, password)
  const document = validateFullBackupDocument(decoded)
  if (!sameEnvelopeMetadata(document, container)) {
    throw new BackupDecryptionError()
  }
  return document
}

export async function decryptMonthlyJsonExport(
  container: ValidatedEncryptedBackupContainer,
  password: string,
): Promise<MonthlyExportDocument> {
  if (container.kind !== 'monthly-export') throw new BackupValidationError()
  const decoded = await decryptContainerPayload(container, password)
  const document = validateMonthlyExportDocument(decoded)
  if (!sameEnvelopeMetadata(document, container)) {
    throw new BackupDecryptionError()
  }
  return document
}
