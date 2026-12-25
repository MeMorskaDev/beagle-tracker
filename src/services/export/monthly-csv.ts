import type { Observation } from '../../domain/types'
import { formatMonthKey } from '../backup/backup-format'

export const MONTHLY_CSV_HEADERS = [
  'date',
  'period',
  'status',
  'tag_ids',
  'tag_codes',
  'tag_names',
  'note',
  'created_at',
  'updated_at',
] as const

/**
 * Prevents spreadsheet formula execution while keeping a predictable CSV shape.
 * Cells starting with =, +, -, @, tab or CR are prefixed with one apostrophe.
 */
export function escapeCsvCell(value: string): string {
  const guarded = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  if (/[",\r\n]/.test(guarded)) {
    return `"${guarded.replaceAll('"', '""')}"`
  }
  return guarded
}

const periodOrder = { morning: 0, evening: 1 } as const

export function createMonthlyCsv(
  observations: readonly Observation[],
  year: number,
  month: number,
): string {
  const monthKey = formatMonthKey(year, month)
  const prefix = `${monthKey}-`
  const rows = observations
    .filter((item) => item.date.startsWith(prefix))
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        periodOrder[a.period] - periodOrder[b.period],
    )

  const lines = [MONTHLY_CSV_HEADERS.map(escapeCsvCell).join(',')]
  for (const observation of rows) {
    const tags =
      observation.status?.kind === 'symptoms' ? observation.status.tags : []
    const status = observation.status?.kind ?? 'note-only'
    lines.push(
      [
        observation.date,
        observation.period,
        status,
        tags.map((tag) => tag.id).join('|'),
        tags.map((tag) => tag.code).join('|'),
        tags.map((tag) => tag.name).join('|'),
        observation.note ?? '',
        observation.createdAt,
        observation.updatedAt,
      ]
        .map(escapeCsvCell)
        .join(','),
    )
  }
  return `${lines.join('\r\n')}\r\n`
}

export function monthlyCsvFilename(year: number, month: number): string {
  return `beagle-${formatMonthKey(year, month)}.csv`
}
