export interface YearMonth {
  year: number
  month: number
}

export interface CalendarDay {
  date: string
  day: number
  inDisplayedMonth: boolean
  isToday: boolean
  isWeekend: boolean
  isFuture: boolean
}

export interface DateParts {
  year: number
  month: number
  day: number
}

const WEEKDAY_OFFSET = 6

function localDateFromParts(year: number, month: number, day: number): Date {
  const date = new Date(0)
  date.setHours(12, 0, 0, 0)
  date.setFullYear(year, month - 1, day)
  return date
}

function toDateKey(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function assertYearMonth(year: number, month: number): void {
  if (!Number.isInteger(year) || year < 1 || year > 9999) {
    throw new RangeError('Year must be an integer between 1 and 9999.')
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new RangeError('Month must be an integer between 1 and 12.')
  }
}

export function getLocalDateKey(date: Date = new Date()): string {
  return toDateKey(date)
}

export function getDaysInMonth(year: number, month: number): number {
  assertYearMonth(year, month)
  return localDateFromParts(year, month + 1, 0).getDate()
}

export function parseDateKey(value: string): DateParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return null

  const date = localDateFromParts(year, month, day)
  if (
    date.getFullYear() !== year ||
    date.getMonth() + 1 !== month ||
    date.getDate() !== day
  ) {
    return null
  }

  return { year, month, day }
}

export function shiftMonth(
  year: number,
  month: number,
  amount: number,
): YearMonth {
  assertYearMonth(year, month)
  if (!Number.isInteger(amount)) {
    throw new RangeError('Month change must be an integer.')
  }

  const absoluteMonth = year * 12 + month - 1 + amount
  const nextYear = Math.floor(absoluteMonth / 12)
  const nextMonth = (((absoluteMonth % 12) + 12) % 12) + 1
  assertYearMonth(nextYear, nextMonth)
  return { year: nextYear, month: nextMonth }
}

export function getMonthGrid(
  year: number,
  month: number,
  today: string = getLocalDateKey(),
): CalendarDay[][] {
  assertYearMonth(year, month)
  if (!parseDateKey(today)) {
    throw new RangeError('Today must be a valid ISO calendar date.')
  }

  const firstDay = localDateFromParts(year, month, 1)
  const mondayFirstOffset = (firstDay.getDay() + WEEKDAY_OFFSET) % 7
  const daysInMonth = localDateFromParts(year, month + 1, 0).getDate()
  const cellCount = Math.ceil((mondayFirstOffset + daysInMonth) / 7) * 7
  const cells: CalendarDay[] = []

  for (let index = 0; index < cellCount; index += 1) {
    const localDate = localDateFromParts(
      year,
      month,
      index + 1 - mondayFirstOffset,
    )
    const date = toDateKey(localDate)
    const weekday = localDate.getDay()

    cells.push({
      date,
      day: localDate.getDate(),
      inDisplayedMonth: localDate.getMonth() + 1 === month,
      isToday: date === today,
      isWeekend: weekday === 0 || weekday === 6,
      isFuture: date > today,
    })
  }

  const weeks: CalendarDay[][] = []
  for (let index = 0; index < cells.length; index += 7) {
    weeks.push(cells.slice(index, index + 7))
  }
  return weeks
}

export function formatMonthHeading(
  year: number,
  month: number,
  locale?: string,
): string {
  assertYearMonth(year, month)
  return new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
  }).format(localDateFromParts(year, month, 1))
}

export function formatDateLabel(value: string, locale?: string): string {
  const parts = parseDateKey(value)
  if (!parts) throw new RangeError('Date must be a valid ISO calendar date.')

  return new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(localDateFromParts(parts.year, parts.month, parts.day))
}
