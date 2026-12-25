import { webcrypto } from 'node:crypto'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { Observation, TagDefinition } from '../../domain/types'
import {
  BACKUP_FORMAT,
  ENCRYPTED_CONTAINER_FORMAT,
  MONTHLY_EXPORT_FORMAT,
  deriveTagDefinitionsFromObservations,
  type EncryptedBackupContainer,
  type FullBackupDocument,
  type MonthlyExportDocument,
} from './backup-format'
import {
  createFullBackupExport,
  createMonthlyJsonExport,
  decryptFullBackup,
  decryptMonthlyJsonExport,
  inspectBackupFile,
} from './backup-service'
import { base64ToBytes } from './backup-crypto'
import {
  BackupDecryptionError,
  BackupPasswordError,
  BackupValidationError,
  UnsupportedBackupVersionError,
} from './errors'

beforeAll(() => {
  vi.stubGlobal('crypto', webcrypto)
})

const tagDefinitions: TagDefinition[] = [
  {
    id: 'constipation',
    code: 'C',
    name: 'Constipation',
    description: 'Constipation',
    colour: '#9E3D32',
    active: true,
  },
  {
    id: 'dyspepsia',
    code: 'D',
    name: 'Dyspepsia',
    description: 'Dyspepsia',
    colour: '#2F6F9F',
    active: true,
  },
]

const observations: Observation[] = [
  {
    id: 'synthetic-morning',
    date: '2026-12-15',
    period: 'morning',
    status: { kind: 'good' },
    note: 'Synthetic confidential morning note',
    createdAt: '2026-12-15T08:00:00.000Z',
    updatedAt: '2026-12-15T08:05:00.000Z',
  },
  {
    id: 'synthetic-evening',
    date: '2026-12-16',
    period: 'evening',
    status: {
      kind: 'symptoms',
      tags: [
        {
          id: 'constipation',
          code: 'C',
          name: 'Constipation',
          colour: '#9E3D32',
        },
      ],
    },
    note: 'Synthetic evening note, with comma',
    createdAt: '2026-12-16T20:00:00.000Z',
    updatedAt: '2026-12-16T20:00:00.000Z',
  },
  {
    id: 'synthetic-previous-month',
    date: '2026-11-30',
    period: 'morning',
    status: { kind: 'good' },
    createdAt: '2026-11-30T08:00:00.000Z',
    updatedAt: '2026-11-30T08:00:00.000Z',
  },
]

const backupPassword = 'synthetic-backup-password-123'

describe('full JSON backup export and import', () => {
  it('exports inspectable plaintext JSON with metadata and no credentials', async () => {
    const exported = await createFullBackupExport({
      observations,
      tagDefinitions,
      encrypted: false,
      now: new Date('2026-12-25T10:11:12.345Z'),
    })
    expect(exported.filename).toBe(
      'beagle-backup-20261225T101112Z.plaintext.json',
    )
    expect(exported.blob.type).toBe('application/json')
    const text = await exported.blob.text()
    const parsed = JSON.parse(text) as FullBackupDocument
    expect(parsed.format).toBe(BACKUP_FORMAT)
    expect(parsed.formatVersion).toBe(1)
    expect(parsed.kind).toBe('full-backup')
    expect(parsed.exportedAt).toBe('2026-12-25T10:11:12.345Z')
    expect(parsed.app).toEqual({ name: 'Beagle', version: '1.0.0' })
    expect(parsed.compatibility.observationFormatVersion).toBe(1)
    expect(parsed.data.tagDefinitions).toEqual(tagDefinitions)
    expect(parsed.data.observations).toEqual(observations)
    expect(text).not.toContain('"pin"')
    expect(text).not.toContain('"recovery"')
    expect(text).not.toContain('"wrappedKey"')
    expect(text).not.toContain('"password"')

    const inspected = inspectBackupFile(text)
    expect(inspected.type).toBe('plaintext')
    if (inspected.type === 'plaintext') {
      expect(inspected.document).toEqual(parsed)
      expect(inspected.preview).toMatchObject({
        exportedAt: '2026-12-25T10:11:12.345Z',
        observationCount: 3,
        dayCount: 3,
        dateFrom: '2026-11-30',
        dateTo: '2026-12-16',
      })
    }
  })

  it('exports encrypted JSON with documented KDF metadata and restores only with the right password', async () => {
    const exported = await createFullBackupExport({
      observations,
      tagDefinitions,
      encrypted: true,
      password: backupPassword,
      now: new Date('2026-12-25T10:11:12.345Z'),
    })
    expect(exported.filename).toBe(
      'beagle-backup-20261225T101112Z.encrypted.json',
    )
    const text = await exported.blob.text()
    expect(text).not.toContain('Synthetic confidential morning note')
    expect(text).not.toContain('2026-12-15')
    expect(text).not.toContain('Constipation')
    expect(text).not.toContain(backupPassword)
    const container = JSON.parse(text) as EncryptedBackupContainer
    expect(container).toMatchObject({
      format: ENCRYPTED_CONTAINER_FORMAT,
      formatVersion: 1,
      kind: 'full-backup',
      exportedAt: '2026-12-25T10:11:12.345Z',
      kdf: {
        algorithm: 'PBKDF2',
        hash: 'SHA-256',
        derivedKey: 'AES-256-GCM',
        iterations: 600000,
      },
      encryption: { algorithm: 'AES-GCM', tagLength: 128 },
    })
    expect(base64ToBytes(container.salt)?.byteLength).toBe(16)
    expect(base64ToBytes(container.encryption.iv)?.byteLength).toBe(12)
    expect(
      base64ToBytes(container.encryption.ciphertext)!.byteLength,
    ).toBeGreaterThanOrEqual(16)

    const second = JSON.parse(
      await (
        await createFullBackupExport({
          observations,
          tagDefinitions,
          encrypted: true,
          password: backupPassword,
        })
      ).blob.text(),
    ) as EncryptedBackupContainer
    expect(second.salt).not.toBe(container.salt)
    expect(second.encryption.iv).not.toBe(container.encryption.iv)
    expect(second.encryption.ciphertext).not.toBe(
      container.encryption.ciphertext,
    )

    const inspected = inspectBackupFile(text)
    expect(inspected.type).toBe('encrypted')
    if (inspected.type !== 'encrypted') throw new Error('Expected encrypted')
    await expect(
      decryptFullBackup(inspected.container, 'wrong-backup-password'),
    ).rejects.toBeInstanceOf(BackupDecryptionError)
    await expect(
      decryptFullBackup(inspected.container, ''),
    ).rejects.toBeInstanceOf(BackupPasswordError)
    const document = await decryptFullBackup(
      inspected.container,
      backupPassword,
    )
    expect(document.data.observations).toEqual(observations)
    expect(document.data.tagDefinitions).toEqual(tagDefinitions)
  })

  it('rejects corrupt ciphertext, unsupported versions and malformed records', async () => {
    const exported = await createFullBackupExport({
      observations,
      tagDefinitions,
      encrypted: true,
      password: backupPassword,
    })
    const container = JSON.parse(
      await exported.blob.text(),
    ) as EncryptedBackupContainer
    const ciphertext = container.encryption.ciphertext
    const replacement = ciphertext.at(-1) === 'A' ? 'B' : 'A'
    container.encryption.ciphertext = ciphertext.slice(0, -1) + replacement
    const invalid = inspectBackupFile(JSON.stringify(container))
    if (invalid.type !== 'encrypted') throw new Error('Expected encrypted')
    await expect(
      decryptFullBackup(invalid.container, backupPassword),
    ).rejects.toBeInstanceOf(BackupDecryptionError)

    const unsupported = {
      ...container,
      formatVersion: 2,
    }
    expect(() => inspectBackupFile(JSON.stringify(unsupported))).toThrow(
      UnsupportedBackupVersionError,
    )

    expect(() => inspectBackupFile('{not json')).toThrow(BackupValidationError)
    expect(() => inspectBackupFile('[]')).toThrow(BackupValidationError)
    expect(() =>
      inspectBackupFile(JSON.stringify({ format: 'unknown' })),
    ).toThrow(BackupValidationError)

    const plain = JSON.parse(
      await (
        await createFullBackupExport({
          observations,
          tagDefinitions,
          encrypted: false,
        })
      ).blob.text(),
    ) as FullBackupDocument

    const duplicate = structuredClone(plain)
    duplicate.data.observations.push({
      ...duplicate.data.observations[0],
      id: 'synthetic-duplicate',
    })
    expect(() => inspectBackupFile(JSON.stringify(duplicate))).toThrow(
      BackupValidationError,
    )

    const oversizedNote = structuredClone(plain)
    oversizedNote.data.observations[0].note = 'a'.repeat(10_001)
    expect(() => inspectBackupFile(JSON.stringify(oversizedNote))).toThrow(
      BackupValidationError,
    )

    const invalidTag = structuredClone(plain)
    invalidTag.data.tagDefinitions[0].colour = 'red'
    expect(() => inspectBackupFile(JSON.stringify(invalidTag))).toThrow(
      BackupValidationError,
    )

    const futureObservationFormat = structuredClone(plain)
    futureObservationFormat.compatibility.observationFormatVersion = 2 as 1
    expect(() =>
      inspectBackupFile(JSON.stringify(futureObservationFormat)),
    ).toThrow(UnsupportedBackupVersionError)
  })

  it('rejects monthly exports as full-backup restores', async () => {
    const monthly = await createMonthlyJsonExport({
      observations,
      tagDefinitions,
      year: 2026,
      month: 12,
      encrypted: false,
    })
    const monthlyText = await monthly.blob.text()
    expect(() => inspectBackupFile(monthlyText)).toThrow(
      /monthly export, not a full backup/,
    )
    const encryptedMonthly = await createMonthlyJsonExport({
      observations,
      tagDefinitions,
      year: 2026,
      month: 12,
      encrypted: true,
      password: backupPassword,
    })
    const encryptedMonthlyText = await encryptedMonthly.blob.text()
    expect(() => inspectBackupFile(encryptedMonthlyText)).toThrow(
      /monthly export, not a full backup/,
    )
  })
})

describe('monthly JSON export', () => {
  it('contains only the selected month and round-trips encrypted monthly JSON', async () => {
    const plain = await createMonthlyJsonExport({
      observations,
      tagDefinitions,
      year: 2026,
      month: 12,
      encrypted: false,
    })
    expect(plain.filename).toBe('beagle-monthly-2026-12.plaintext.json')
    const document = JSON.parse(
      await plain.blob.text(),
    ) as MonthlyExportDocument
    expect(document.format).toBe(MONTHLY_EXPORT_FORMAT)
    expect(document.kind).toBe('monthly-export')
    expect(document.month).toBe('2026-12')
    expect(document.data.observations.map((item) => item.date)).toEqual([
      '2026-12-15',
      '2026-12-16',
    ])
    expect(document.data.tagDefinitions).toEqual(tagDefinitions)

    const encrypted = await createMonthlyJsonExport({
      observations,
      tagDefinitions,
      year: 2026,
      month: 12,
      encrypted: true,
      password: backupPassword,
    })
    const container = JSON.parse(
      await encrypted.blob.text(),
    ) as EncryptedBackupContainer
    expect(container.kind).toBe('monthly-export')
    // inspectBackupFile rejects monthly exports before decrypting.
    expect(() => inspectBackupFile(JSON.stringify(container))).toThrow(
      /monthly export, not a full backup/,
    )
  })

  it('rejects an encrypted monthly container during full-backup inspection and decrypts directly for verification', async () => {
    const encrypted = await createMonthlyJsonExport({
      observations,
      tagDefinitions,
      year: 2026,
      month: 12,
      encrypted: true,
      password: backupPassword,
    })
    const containerText = await encrypted.blob.text()
    expect(() => inspectBackupFile(containerText)).toThrow(
      /monthly export, not a full backup/,
    )
    const container = JSON.parse(containerText) as EncryptedBackupContainer
    const { validateEncryptedBackupContainer } = await import('./backup-format')
    const validated = validateEncryptedBackupContainer(container)
    const document = await decryptMonthlyJsonExport(validated, backupPassword)
    expect(document.month).toBe('2026-12')
    expect(document.data.observations).toHaveLength(2)
    await expect(
      decryptMonthlyJsonExport(validated, 'wrong-password'),
    ).rejects.toBeInstanceOf(BackupDecryptionError)
  })
})

describe('tag definition fallback', () => {
  it('derives historical definition metadata from observation snapshots', () => {
    expect(deriveTagDefinitionsFromObservations(observations)).toEqual([
      {
        id: 'constipation',
        code: 'C',
        name: 'Constipation',
        description: 'Constipation',
        colour: '#9E3D32',
        active: true,
      },
    ])
  })
})
