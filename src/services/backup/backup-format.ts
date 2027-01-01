import {
  APP_NAME,
  APP_VERSION,
  OBSERVATION_FORMAT_VERSION,
} from '../../config/app-meta'
import { parseDateKey } from '../../domain/dates'
import {
  InvalidObservationError,
  validateObservationCollection,
} from '../../domain/observation-validation'
import type { Observation, TagDefinition } from '../../domain/types'
import {
  validateKdfParameters,
  type KdfParameters,
} from '../security/credentials'
import { bufferByteLength } from '../security/encryption'
import { DATABASE_VERSION } from '../storage/database'
import { base64ToBytes } from './backup-crypto'
import { BackupValidationError, UnsupportedBackupVersionError } from './errors'

export const BACKUP_FORMAT = 'beagle-backup'
export const MONTHLY_EXPORT_FORMAT = 'beagle-monthly-export'
export const ENCRYPTED_CONTAINER_FORMAT = 'beagle-encrypted-container'
export const BACKUP_FORMAT_VERSION = 1
export const MAX_BACKUP_NOTE_LENGTH = 10_000
export const MAX_BACKUP_OBSERVATIONS = 100_000
export const MAX_BACKUP_TAG_DEFINITIONS = 500

export type BackupContainerKind = 'full-backup' | 'monthly-export'

export interface AppMetadata {
  name: string
  version: string
}

export interface CompatibilityMetadata {
  sourceDatabaseVersion: number
  observationFormatVersion: typeof OBSERVATION_FORMAT_VERSION
}

export interface BackupData {
  observations: Observation[]
  tagDefinitions: TagDefinition[]
}

export interface FullBackupDocument {
  format: typeof BACKUP_FORMAT
  formatVersion: typeof BACKUP_FORMAT_VERSION
  kind: 'full-backup'
  exportedAt: string
  app: AppMetadata
  compatibility: CompatibilityMetadata
  data: BackupData
}

export interface MonthlyExportDocument {
  format: typeof MONTHLY_EXPORT_FORMAT
  formatVersion: typeof BACKUP_FORMAT_VERSION
  kind: 'monthly-export'
  exportedAt: string
  app: AppMetadata
  compatibility: CompatibilityMetadata
  month: string
  data: BackupData
}

export interface EncryptedBackupContainer {
  format: typeof ENCRYPTED_CONTAINER_FORMAT
  formatVersion: typeof BACKUP_FORMAT_VERSION
  kind: BackupContainerKind
  exportedAt: string
  app: AppMetadata
  kdf: KdfParameters
  salt: string
  encryption: {
    algorithm: 'AES-GCM'
    iv: string
    ciphertext: string
    tagLength: 128
  }
}

export interface ValidatedEncryptedBackupContainer {
  format: typeof ENCRYPTED_CONTAINER_FORMAT
  formatVersion: typeof BACKUP_FORMAT_VERSION
  kind: BackupContainerKind
  exportedAt: string
  app: AppMetadata
  kdf: KdfParameters
  salt: ArrayBuffer
  iv: ArrayBuffer
  ciphertext: ArrayBuffer
}

export interface BackupPreview {
  exportedAt: string
  app: AppMetadata
  observationCount: number
  dayCount: number
  dateFrom?: string
  dateTo?: string
  tagDefinitionCount: number
}

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new BackupValidationError()
  }
  return value as Record<string, unknown>
}

function nonemptyString(value: unknown, maxLength = 500): string {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length > maxLength ||
    value.trim() !== value
  ) {
    throw new BackupValidationError()
  }
  return value
}

function optionalDescription(value: unknown): string {
  if (value === undefined) return ''
  if (
    typeof value !== 'string' ||
    value.length > 500 ||
    value.trim() !== value
  ) {
    throw new BackupValidationError()
  }
  return value
}

function timestamp(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString() !== value
  ) {
    throw new BackupValidationError()
  }
  return value
}

function validateAppMetadata(value: unknown): AppMetadata {
  const app = record(value)
  const name = nonemptyString(app.name, 64)
  const version = nonemptyString(app.version, 64)
  if (name !== APP_NAME) throw new BackupValidationError()
  return { name, version }
}

function validateCompatibility(value: unknown): CompatibilityMetadata {
  const compatibility = record(value)
  if (
    typeof compatibility.sourceDatabaseVersion !== 'number' ||
    !Number.isSafeInteger(compatibility.sourceDatabaseVersion) ||
    compatibility.sourceDatabaseVersion < 1 ||
    compatibility.sourceDatabaseVersion > 1_000_000
  ) {
    throw new BackupValidationError()
  }
  if (compatibility.observationFormatVersion !== OBSERVATION_FORMAT_VERSION) {
    throw new UnsupportedBackupVersionError()
  }
  return {
    sourceDatabaseVersion: compatibility.sourceDatabaseVersion,
    observationFormatVersion: OBSERVATION_FORMAT_VERSION,
  }
}

export function validateTagDefinitions(value: unknown): TagDefinition[] {
  if (!Array.isArray(value) || value.length > MAX_BACKUP_TAG_DEFINITIONS) {
    throw new BackupValidationError()
  }
  const ids = new Set<string>()
  const activeCodes = new Set<string>()
  return value.map((item) => {
    const tag = record(item)
    const id = nonemptyString(tag.id, 64)
    const code = nonemptyString(tag.code, 3)
    const name = nonemptyString(tag.name, 120)
    const description = optionalDescription(tag.description)
    const colour = nonemptyString(tag.colour, 7)
    if (
      !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(id) ||
      !/^[A-Z0-9]{1,3}$/.test(code) ||
      !/^#[0-9A-Fa-f]{6}$/.test(colour) ||
      typeof tag.active !== 'boolean'
    ) {
      throw new BackupValidationError()
    }
    if (ids.has(id)) throw new BackupValidationError()
    ids.add(id)
    if (tag.active) {
      if (activeCodes.has(code)) throw new BackupValidationError()
      activeCodes.add(code)
    }
    return { id, code, name, description, colour, active: tag.active }
  })
}

export function validateBackupObservations(value: unknown): Observation[] {
  if (!Array.isArray(value) || value.length > MAX_BACKUP_OBSERVATIONS) {
    throw new BackupValidationError()
  }
  let observations: Observation[]
  try {
    observations = validateObservationCollection(value)
  } catch (error) {
    if (error instanceof InvalidObservationError) {
      throw new BackupValidationError()
    }
    throw error
  }
  for (const observation of observations) {
    if (
      observation.note !== undefined &&
      (observation.note.length > MAX_BACKUP_NOTE_LENGTH ||
        observation.note.includes('\u0000'))
    ) {
      throw new BackupValidationError()
    }
  }
  return observations
}

function validateData(value: unknown): BackupData {
  const data = record(value)
  return {
    observations: validateBackupObservations(data.observations),
    tagDefinitions: validateTagDefinitions(data.tagDefinitions),
  }
}

export function validateFullBackupDocument(value: unknown): FullBackupDocument {
  const doc = record(value)
  if (doc.format !== BACKUP_FORMAT) throw new BackupValidationError()
  if (doc.formatVersion !== BACKUP_FORMAT_VERSION) {
    throw new UnsupportedBackupVersionError()
  }
  if (doc.kind !== 'full-backup') throw new BackupValidationError()
  return {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    kind: 'full-backup',
    exportedAt: timestamp(doc.exportedAt),
    app: validateAppMetadata(doc.app),
    compatibility: validateCompatibility(doc.compatibility),
    data: validateData(doc.data),
  }
}

export function formatMonthKey(year: number, month: number): string {
  if (
    !Number.isInteger(year) ||
    year < 1 ||
    year > 9999 ||
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12
  ) {
    throw new RangeError('Month is outside the supported range.')
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`
}

function validateMonthKey(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-(?:0[1-9]|1[0-2])$/.test(value)) {
    throw new BackupValidationError()
  }
  const [year, month] = value.split('-').map(Number)
  if (
    parseDateKey(
      `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`,
    ) === null
  ) {
    throw new BackupValidationError()
  }
  return value
}

export function validateMonthlyExportDocument(
  value: unknown,
): MonthlyExportDocument {
  const doc = record(value)
  if (doc.format !== MONTHLY_EXPORT_FORMAT) {
    throw new BackupValidationError()
  }
  if (doc.formatVersion !== BACKUP_FORMAT_VERSION) {
    throw new UnsupportedBackupVersionError()
  }
  if (doc.kind !== 'monthly-export') throw new BackupValidationError()
  const month = validateMonthKey(doc.month)
  const data = validateData(doc.data)
  if (data.observations.some((item) => !item.date.startsWith(`${month}-`))) {
    throw new BackupValidationError()
  }
  return {
    format: MONTHLY_EXPORT_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    kind: 'monthly-export',
    exportedAt: timestamp(doc.exportedAt),
    app: validateAppMetadata(doc.app),
    compatibility: validateCompatibility(doc.compatibility),
    month,
    data,
  }
}

function validateEncryptedPayloadField(
  value: unknown,
  kind: 'salt' | 'iv' | 'ciphertext',
): ArrayBuffer {
  const decoded = base64ToBytes(value)
  const length = decoded ? bufferByteLength(decoded) : null
  if (kind === 'salt' && length !== 16) throw new BackupValidationError()
  if (kind === 'iv' && length !== 12) throw new BackupValidationError()
  if (kind === 'ciphertext' && (length === null || length < 16)) {
    throw new BackupValidationError()
  }
  return decoded as ArrayBuffer
}

export function validateEncryptedBackupContainer(
  value: unknown,
): ValidatedEncryptedBackupContainer {
  const container = record(value)
  if (container.format !== ENCRYPTED_CONTAINER_FORMAT) {
    throw new BackupValidationError()
  }
  if (container.formatVersion !== BACKUP_FORMAT_VERSION) {
    throw new UnsupportedBackupVersionError()
  }
  if (container.kind !== 'full-backup' && container.kind !== 'monthly-export') {
    throw new BackupValidationError()
  }
  let kdf: KdfParameters
  try {
    kdf = validateKdfParameters(container.kdf)
  } catch {
    throw new BackupValidationError()
  }
  const encryption = record(container.encryption)
  if (encryption.algorithm !== 'AES-GCM' || encryption.tagLength !== 128) {
    throw new BackupValidationError()
  }
  return {
    format: ENCRYPTED_CONTAINER_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    kind: container.kind,
    exportedAt: timestamp(container.exportedAt),
    app: validateAppMetadata(container.app),
    kdf,
    salt: validateEncryptedPayloadField(container.salt, 'salt'),
    iv: validateEncryptedPayloadField(encryption.iv, 'iv'),
    ciphertext: validateEncryptedPayloadField(
      encryption.ciphertext,
      'ciphertext',
    ),
  }
}

function defaultAppMetadata(): AppMetadata {
  return { name: APP_NAME, version: APP_VERSION }
}

function defaultCompatibility(): CompatibilityMetadata {
  return {
    sourceDatabaseVersion: DATABASE_VERSION,
    observationFormatVersion: OBSERVATION_FORMAT_VERSION,
  }
}

export function buildFullBackupDocument({
  observations,
  tagDefinitions,
  exportedAt,
}: {
  observations: readonly Observation[]
  tagDefinitions: readonly TagDefinition[]
  exportedAt: string
}): FullBackupDocument {
  const document: FullBackupDocument = {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    kind: 'full-backup',
    exportedAt,
    app: defaultAppMetadata(),
    compatibility: defaultCompatibility(),
    data: {
      observations: [...observations],
      tagDefinitions: [...tagDefinitions],
    },
  }
  return validateFullBackupDocument(document)
}

export function buildMonthlyExportDocument({
  observations,
  tagDefinitions,
  year,
  month,
  exportedAt,
}: {
  observations: readonly Observation[]
  tagDefinitions: readonly TagDefinition[]
  year: number
  month: number
  exportedAt: string
}): MonthlyExportDocument {
  const monthKey = formatMonthKey(year, month)
  const prefix = `${monthKey}-`
  const document: MonthlyExportDocument = {
    format: MONTHLY_EXPORT_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    kind: 'monthly-export',
    exportedAt,
    app: defaultAppMetadata(),
    compatibility: defaultCompatibility(),
    month: monthKey,
    data: {
      observations: observations.filter((item) => item.date.startsWith(prefix)),
      tagDefinitions: [...tagDefinitions],
    },
  }
  return validateMonthlyExportDocument(document)
}

export function createBackupPreview(
  document: FullBackupDocument | MonthlyExportDocument,
): BackupPreview {
  const dates = [
    ...new Set(document.data.observations.map((item) => item.date)),
  ].sort()
  return {
    exportedAt: document.exportedAt,
    app: document.app,
    observationCount: document.data.observations.length,
    dayCount: dates.length,
    dateFrom: dates[0],
    dateTo: dates.at(-1),
    tagDefinitionCount: document.data.tagDefinitions.length,
  }
}

/** Fallback when the public tag YAML is unavailable; snapshots still preserve meaning. */
export function deriveTagDefinitionsFromObservations(
  observations: readonly Observation[],
): TagDefinition[] {
  const byId = new Map<string, TagDefinition>()
  const sorted = [...observations].sort((a, b) =>
    a.updatedAt.localeCompare(b.updatedAt),
  )
  for (const observation of sorted) {
    if (observation.status?.kind !== 'symptoms') continue
    for (const tag of observation.status.tags) {
      byId.set(tag.id, {
        id: tag.id,
        code: tag.code,
        name: tag.name,
        description: tag.name,
        colour: tag.colour,
        active: true,
      })
    }
  }
  return [...byId.values()]
}
