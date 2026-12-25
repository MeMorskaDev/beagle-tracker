import { getLocalDateKey } from '../../domain/dates'

export const BACKUP_METADATA_KEY = 'beagle:backup-metadata:v1'
export const DEFAULT_BACKUP_REMINDER_INTERVAL_DAYS = 30
export const BACKUP_REMINDER_INTERVAL_OPTIONS = [7, 14, 30, 60, 90] as const

const DAY_MS = 86_400_000

export interface BackupMetadata {
  enabled: boolean
  intervalDays: number
  initializedAt: string
  lastBackupAt?: string
  nextReminderAt: string
  dismissedOnDate?: string
}

export interface BackupMetadataStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

function defaultStorage(): BackupMetadataStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

function validTimestamp(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString() === value
  )
}

function validateStoredMetadata(value: unknown): BackupMetadata | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null
  }
  const record = value as Record<string, unknown>
  if (
    typeof record.enabled !== 'boolean' ||
    typeof record.intervalDays !== 'number' ||
    !Number.isSafeInteger(record.intervalDays) ||
    record.intervalDays < 1 ||
    record.intervalDays > 365 ||
    !validTimestamp(record.initializedAt) ||
    !validTimestamp(record.nextReminderAt) ||
    (record.lastBackupAt !== undefined &&
      !validTimestamp(record.lastBackupAt)) ||
    (record.dismissedOnDate !== undefined &&
      (typeof record.dismissedOnDate !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(record.dismissedOnDate)))
  ) {
    return null
  }
  const metadata: BackupMetadata = {
    enabled: record.enabled,
    intervalDays: record.intervalDays,
    initializedAt: record.initializedAt,
    nextReminderAt: record.nextReminderAt,
  }
  if (typeof record.lastBackupAt === 'string') {
    metadata.lastBackupAt = record.lastBackupAt
  }
  if (typeof record.dismissedOnDate === 'string') {
    metadata.dismissedOnDate = record.dismissedOnDate
  }
  return metadata
}

export function createDefaultBackupMetadata(now = Date.now()): BackupMetadata {
  return {
    enabled: true,
    intervalDays: DEFAULT_BACKUP_REMINDER_INTERVAL_DAYS,
    initializedAt: new Date(now).toISOString(),
    nextReminderAt: new Date(
      now + DEFAULT_BACKUP_REMINDER_INTERVAL_DAYS * DAY_MS,
    ).toISOString(),
  }
}

export function writeBackupMetadata(
  metadata: BackupMetadata,
  storage: BackupMetadataStorage | null = defaultStorage(),
): boolean {
  if (!storage) return false
  try {
    storage.setItem(BACKUP_METADATA_KEY, JSON.stringify(metadata))
    return true
  } catch {
    return false
  }
}

export function readBackupMetadata(
  storage: BackupMetadataStorage | null = defaultStorage(),
  now = Date.now(),
): BackupMetadata {
  if (storage) {
    try {
      const stored = storage.getItem(BACKUP_METADATA_KEY)
      if (stored !== null) {
        const validated = validateStoredMetadata(JSON.parse(stored) as unknown)
        if (validated) return validated
      }
    } catch {
      // Corrupt or unavailable reminder metadata falls back to safe defaults.
    }
  }
  const defaults = createDefaultBackupMetadata(now)
  writeBackupMetadata(defaults, storage)
  return defaults
}

function nextReminderFrom(
  lastBackupAt: string | undefined,
  initializedAt: string,
  intervalDays: number,
): string {
  const base = Date.parse(lastBackupAt ?? initializedAt)
  return new Date(base + intervalDays * DAY_MS).toISOString()
}

export function recordBackupExport(
  metadata: BackupMetadata,
  now = Date.now(),
): BackupMetadata {
  // Default time read is intentional: callers pass an explicit timestamp in tests.
  const next: BackupMetadata = {
    ...metadata,
    lastBackupAt: new Date(now).toISOString(),
    nextReminderAt: nextReminderFrom(
      new Date(now).toISOString(),
      metadata.initializedAt,
      metadata.intervalDays,
    ),
  }
  delete next.dismissedOnDate
  return next
}

export function setBackupReminderEnabled(
  metadata: BackupMetadata,
  enabled: boolean,
): BackupMetadata {
  const next: BackupMetadata = { ...metadata, enabled }
  if (enabled) {
    next.nextReminderAt = nextReminderFrom(
      metadata.lastBackupAt,
      metadata.initializedAt,
      metadata.intervalDays,
    )
    delete next.dismissedOnDate
  }
  return next
}

export function setBackupReminderIntervalDays(
  metadata: BackupMetadata,
  intervalDays: number,
): BackupMetadata {
  if (
    !Number.isSafeInteger(intervalDays) ||
    intervalDays < 1 ||
    intervalDays > 365
  ) {
    throw new RangeError('Backup reminder interval must be 1–365 days.')
  }
  return {
    ...metadata,
    intervalDays,
    nextReminderAt: nextReminderFrom(
      metadata.lastBackupAt,
      metadata.initializedAt,
      intervalDays,
    ),
  }
}

export function dismissBackupReminder(
  metadata: BackupMetadata,
  now = Date.now(),
): BackupMetadata {
  return {
    ...metadata,
    dismissedOnDate: getLocalDateKey(new Date(now)),
  }
}

export function isBackupReminderDue(
  metadata: BackupMetadata,
  now = Date.now(),
): boolean {
  if (!metadata.enabled) return false
  if (now < Date.parse(metadata.nextReminderAt)) return false
  return metadata.dismissedOnDate !== getLocalDateKey(new Date(now))
}

export function isBackupReminderDueNow(metadata: BackupMetadata): boolean {
  return isBackupReminderDue(metadata, Date.now())
}
