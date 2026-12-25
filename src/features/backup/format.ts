import type { DeliveryResult } from '../../services/backup/file-delivery'
import { BackupError } from '../../services/backup/errors'

export function formatBackupTimestamp(
  value: string | undefined,
  emptyLabel = 'Never',
): string {
  if (!value) return emptyLabel
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return 'Unavailable'
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

export function describeDelivery(
  label: string,
  result: DeliveryResult,
): string {
  const lower = label.charAt(0).toLowerCase() + label.slice(1)
  if (result.method === 'share') {
    return `${label} shared using your device share sheet.`
  }
  if (result.shareCancelled) {
    return `Sharing was cancelled. The ${lower} was downloaded instead.`
  }
  if (result.shareFailed) {
    return `Sharing was unavailable. The ${lower} was downloaded instead.`
  }
  return `${label} downloaded.`
}

export function describeBackupError(error: unknown, fallback: string): string {
  if (error instanceof BackupError) return error.message
  if (error instanceof Error && error.message.trim()) return error.message
  return fallback
}
