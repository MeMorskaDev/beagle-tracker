import { describe, expect, it } from 'vitest'
import { calculateMonthlySummary } from './summary'
import type { Observation, ObservationStatus, TagSnapshot } from './types'

const c: TagSnapshot = {
  id: 'c',
  code: 'C',
  name: 'Synthetic C',
  colour: '#112233',
}
const d: TagSnapshot = {
  id: 'd',
  code: 'D',
  name: 'Synthetic D',
  colour: '#223344',
}
function record(
  date: string,
  period: 'morning' | 'evening',
  status?: ObservationStatus,
): Observation {
  return {
    id: `${date}:${period}`,
    date,
    period,
    status,
    note: 'Synthetic note',
    createdAt: '',
    updatedAt: '',
  }
}

describe('monthly summary', () => {
  it('counts periods independently, scopes the month and includes historical variants', () => {
    const summary = calculateMonthlySummary(
      [
        record('2024-02-01', 'morning', { kind: 'good' }),
        record('2024-02-01', 'evening', { kind: 'symptoms', tags: [c, d] }),
        record('2024-02-02', 'morning', { kind: 'symptoms', tags: [c] }),
        record('2024-02-02', 'evening', {
          kind: 'symptoms',
          tags: [{ ...c, name: 'Historical C', colour: '#334455' }],
        }),
        record('2024-02-03', 'morning'),
        record('2024-01-31', 'morning', { kind: 'good' }),
        record('2025-02-01', 'morning', { kind: 'good' }),
      ],
      2024,
      2,
    )
    expect(summary).toMatchObject({ good: 1, symptoms: 3, unrecorded: 54 })
    expect(summary.tags[0]).toMatchObject({ id: 'c', count: 3 })
    expect(summary.tags[0].variants).toHaveLength(2)
    expect(summary.tags[1]).toMatchObject({ id: 'd', count: 1 })
  })

  it('counts every blank or note-only period as status-unrecorded, including future dates', () => {
    expect(calculateMonthlySummary([], 2026, 2).unrecorded).toBe(56)
    expect(
      calculateMonthlySummary([record('2026-12-01', 'morning')], 2026, 12)
        .unrecorded,
    ).toBe(62)
  })
})
