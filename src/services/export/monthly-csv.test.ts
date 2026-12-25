import { describe, expect, it } from 'vitest'
import type { Observation } from '../../domain/types'
import {
  createMonthlyCsv,
  escapeCsvCell,
  monthlyCsvFilename,
  MONTHLY_CSV_HEADERS,
} from './monthly-csv'

function observation(
  overrides: Partial<Observation> & Pick<Observation, 'id' | 'date' | 'period'>,
): Observation {
  return {
    status: { kind: 'good' },
    createdAt: `${overrides.date}T08:00:00.000Z`,
    updatedAt: `${overrides.date}T08:00:00.000Z`,
    ...overrides,
  }
}

describe('monthly CSV export', () => {
  it('includes one row per recorded observation in the selected month only', () => {
    const rows = [
      observation({
        id: 'dec-evening',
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
            {
              id: 'dyspepsia',
              code: 'D',
              name: 'Dyspepsia',
              colour: '#2F6F9F',
            },
          ],
        },
        note: 'Synthetic quote "inside", comma',
      }),
      observation({
        id: 'dec-morning',
        date: '2026-12-16',
        period: 'morning',
        status: undefined,
        note: 'Note-only period',
      }),
      observation({
        id: 'nov',
        date: '2026-11-30',
        period: 'morning',
      }),
      observation({
        id: 'dec-good',
        date: '2026-12-15',
        period: 'morning',
        status: { kind: 'good' },
        note: 'line one\nline two',
      }),
    ]

    const csv = createMonthlyCsv(rows, 2026, 12)
    const lines = csv.split('\r\n')
    expect(lines[0]).toBe(MONTHLY_CSV_HEADERS.join(','))
    expect(lines).toHaveLength(5)
    expect(csv).not.toContain('2026-11-30')
    expect(lines[1]).toBe(
      '2026-12-15,morning,good,,,,"line one\nline two",2026-12-15T08:00:00.000Z,2026-12-15T08:00:00.000Z',
    )
    expect(lines[2]).toBe(
      '2026-12-16,morning,note-only,,,,Note-only period,2026-12-16T08:00:00.000Z,2026-12-16T08:00:00.000Z',
    )
    expect(lines[3]).toBe(
      '2026-12-16,evening,symptoms,constipation|dyspepsia,C|D,Constipation|Dyspepsia,"Synthetic quote ""inside"", comma",2026-12-16T08:00:00.000Z,2026-12-16T08:00:00.000Z',
    )
    expect(lines[4]).toBe('')
  })

  it('guards spreadsheet formula prefixes and quotes cells safely', () => {
    expect(escapeCsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)")
    expect(escapeCsvCell('+1')).toBe("'+1")
    expect(escapeCsvCell('-2')).toBe("'-2")
    expect(escapeCsvCell('@cmd')).toBe("'@cmd")
    expect(escapeCsvCell('\t=1')).toBe("'\t=1")
    expect(escapeCsvCell('\r=1')).toBe('"\'\r=1"')
    expect(escapeCsvCell('Synthetic "quoted", value')).toBe(
      '"Synthetic ""quoted"", value"',
    )
    expect(escapeCsvCell('café 日本')).toBe('café 日本')

    const csv = createMonthlyCsv(
      [
        observation({
          id: 'formula',
          date: '2026-12-20',
          period: 'morning',
          note: '=HYPERLINK("https://example.invalid")',
        }),
      ],
      2026,
      12,
    )
    expect(csv).toContain(
      'good,,,,"\'=HYPERLINK(""https://example.invalid"")",',
    )
  })

  it('returns a header-only UTF-8-friendly file when a month is empty', () => {
    const csv = createMonthlyCsv([], 2026, 12)
    expect(csv).toBe(`${MONTHLY_CSV_HEADERS.join(',')}\r\n`)
    expect(monthlyCsvFilename(2026, 12)).toBe('beagle-2026-12.csv')
  })
})
