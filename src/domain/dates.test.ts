import { describe, expect, it } from 'vitest'
import {
  formatDateLabel,
  formatMonthHeading,
  getLocalDateKey,
  getMonthGrid,
  parseDateKey,
  shiftMonth,
} from './dates'

describe('date-only utilities', () => {
  it('formats local dates without converting them through UTC', () => {
    expect(getLocalDateKey(new Date(2024, 1, 29, 0, 5))).toBe('2024-02-29')
    expect(parseDateKey('2024-02-29')).toEqual({
      year: 2024,
      month: 2,
      day: 29,
    })
    expect(parseDateKey('2023-02-29')).toBeNull()
    expect(parseDateKey('2024-2-09')).toBeNull()
  })

  it('creates a Monday-first grid that crosses month and year boundaries', () => {
    const weeks = getMonthGrid(2025, 1, '2025-01-15')
    const days = weeks.flat()

    expect(weeks.every((week) => week.length === 7)).toBe(true)
    expect(days[0].date).toBe('2024-12-30')
    expect(days[0].isWeekend).toBe(false)
    expect(days.at(-1)?.date).toBe('2025-02-02')
    expect(days.find((day) => day.date === '2025-01-15')?.isToday).toBe(true)
  })

  it('includes leap days and marks weekends and future days', () => {
    const days = getMonthGrid(2024, 2, '2024-02-28').flat()

    expect(days.some((day) => day.date === '2024-02-29')).toBe(true)
    expect(days.find((day) => day.date === '2024-02-24')?.isWeekend).toBe(true)
    expect(days.find((day) => day.date === '2024-03-01')?.isFuture).toBe(true)
  })

  it('navigates across year boundaries and formats headings in the requested locale', () => {
    expect(shiftMonth(2024, 12, 1)).toEqual({ year: 2025, month: 1 })
    expect(shiftMonth(2025, 1, -1)).toEqual({ year: 2024, month: 12 })
    expect(formatMonthHeading(2024, 3, 'en-US')).toBe('March 2024')
    expect(formatDateLabel('2024-03-01', 'en-US')).toBe('Friday, March 1, 2024')
  })

  it('rejects invalid month navigation inputs', () => {
    expect(() => getMonthGrid(2024, 13)).toThrow(RangeError)
    expect(() => shiftMonth(2024, 1, 0.5)).toThrow(RangeError)
  })
})
