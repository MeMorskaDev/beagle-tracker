import { describe, expect, it } from 'vitest'
import {
  BACKUP_METADATA_KEY,
  createDefaultBackupMetadata,
  dismissBackupReminder,
  isBackupReminderDue,
  readBackupMetadata,
  recordBackupExport,
  setBackupReminderEnabled,
  setBackupReminderIntervalDays,
  writeBackupMetadata,
  type BackupMetadataStorage,
} from './backup-metadata'

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial))
  const storage: BackupMetadataStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value)
    },
  }
  return { storage, values }
}

const DAY_MS = 86_400_000
const start = new Date(2026, 11, 1, 12, 0, 0, 0).getTime()

describe('backup reminder metadata', () => {
  it('defaults to enabled 30-day reminders and persists the schedule', () => {
    const { storage, values } = memoryStorage()
    const metadata = readBackupMetadata(storage, start)
    expect(metadata).toMatchObject({
      enabled: true,
      intervalDays: 30,
      initializedAt: new Date(start).toISOString(),
      nextReminderAt: new Date(start + 30 * DAY_MS).toISOString(),
    })
    expect(metadata.lastBackupAt).toBeUndefined()
    expect(JSON.parse(values.get(BACKUP_METADATA_KEY) ?? '{}')).toMatchObject({
      intervalDays: 30,
      enabled: true,
    })
    expect(isBackupReminderDue(metadata, start + 29 * DAY_MS)).toBe(false)
    expect(isBackupReminderDue(metadata, start + 30 * DAY_MS)).toBe(true)
  })

  it('falls back to safe defaults when stored metadata is corrupt', () => {
    const { storage, values } = memoryStorage({
      [BACKUP_METADATA_KEY]: '{not json',
    })
    const metadata = readBackupMetadata(storage, start)
    expect(metadata.intervalDays).toBe(30)
    expect(metadata.enabled).toBe(true)
    expect(JSON.parse(values.get(BACKUP_METADATA_KEY) ?? '{}')).toMatchObject({
      intervalDays: 30,
    })
  })

  it('updates last backup and next reminder only when recording a successful export', () => {
    const initial = createDefaultBackupMetadata(start)
    const exportedAt = start + 5 * DAY_MS
    const updated = recordBackupExport(initial, exportedAt)
    expect(initial.lastBackupAt).toBeUndefined()
    expect(updated.lastBackupAt).toBe(new Date(exportedAt).toISOString())
    expect(updated.nextReminderAt).toBe(
      new Date(exportedAt + 30 * DAY_MS).toISOString(),
    )
    expect(isBackupReminderDue(updated, exportedAt + 30 * DAY_MS)).toBe(true)
    expect(updated.dismissedOnDate).toBeUndefined()
  })

  it('recomputes the next reminder when the interval or enabled state changes', () => {
    const initial = createDefaultBackupMetadata(start)
    const exported = recordBackupExport(initial, start + 2 * DAY_MS)
    const weekly = setBackupReminderIntervalDays(exported, 7)
    expect(weekly.intervalDays).toBe(7)
    expect(weekly.nextReminderAt).toBe(
      new Date(start + 9 * DAY_MS).toISOString(),
    )
    expect(() => setBackupReminderIntervalDays(exported, 0)).toThrow(RangeError)
    const disabled = setBackupReminderEnabled(weekly, false)
    expect(disabled.enabled).toBe(false)
    expect(isBackupReminderDue(disabled, start + 100 * DAY_MS)).toBe(false)
    const reenabled = setBackupReminderEnabled(disabled, true)
    expect(reenabled.enabled).toBe(true)
    expect(reenabled.nextReminderAt).toBe(
      new Date(start + 9 * DAY_MS).toISOString(),
    )
  })

  it('dismisses a due reminder for the rest of the local day', () => {
    const initial = createDefaultBackupMetadata(start)
    const dueAt = start + 30 * DAY_MS
    expect(isBackupReminderDue(initial, dueAt)).toBe(true)
    const dismissed = dismissBackupReminder(initial, dueAt)
    expect(isBackupReminderDue(dismissed, dueAt + 60_000)).toBe(false)
    expect(isBackupReminderDue(dismissed, dueAt + DAY_MS)).toBe(true)
  })

  it('reports storage write failure without throwing', () => {
    const storage: BackupMetadataStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('Synthetic quota failure')
      },
    }
    expect(
      writeBackupMetadata(createDefaultBackupMetadata(start), storage),
    ).toBe(false)
    expect(readBackupMetadata(storage, start).intervalDays).toBe(30)
  })
})
