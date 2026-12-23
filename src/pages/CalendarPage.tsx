import { useEffect, useMemo, useState } from 'react'
import {
  formatDateLabel,
  formatMonthHeading,
  getLocalDateKey,
  getMonthGrid,
  shiftMonth,
  type YearMonth,
} from '../domain/dates'
import type { TagConfiguration } from '../domain/types'
import {
  loadTagConfiguration,
  type TagConfigResult,
  TagConfigurationError,
} from '../config/tag-config'

const weekdays = [
  { short: 'Mon', full: 'Monday' },
  { short: 'Tue', full: 'Tuesday' },
  { short: 'Wed', full: 'Wednesday' },
  { short: 'Thu', full: 'Thursday' },
  { short: 'Fri', full: 'Friday' },
  { short: 'Sat', full: 'Saturday' },
  { short: 'Sun', full: 'Sunday' },
]

type TagConfigState =
  | { status: 'loading' }
  | { status: 'ready'; result: TagConfigResult }
  | { status: 'error'; message: string }

function getCurrentMonth(): YearMonth {
  const now = new Date()
  return { year: now.getFullYear(), month: now.getMonth() + 1 }
}

function TagLegend({ config }: { config: TagConfiguration }) {
  const activeTags = config.tags.filter((tag) => tag.active)

  return (
    <details className="tag-legend">
      <summary>ⓘ Tags</summary>
      <ul className="tag-legend-list">
        {activeTags.map((tag) => (
          <li key={tag.id} aria-label={`${tag.code}: ${tag.name}`}>
            <span
              className="tag-swatch"
              style={{ backgroundColor: tag.colour }}
              aria-hidden="true"
            />
            <strong>{tag.code}</strong>
            <span>{tag.name}</span>
          </li>
        ))}
      </ul>
    </details>
  )
}

function ConfigurationBlock({ message }: { message: string }) {
  return (
    <section className="configuration-block" role="alert">
      <div className="placeholder-icon" aria-hidden="true">
        <span>!</span>
      </div>
      <h2>Tag configuration needs attention</h2>
      <p>{message}</p>
      <button
        className="primary-button"
        type="button"
        onClick={() => window.location.reload()}
      >
        Try again
      </button>
    </section>
  )
}

export default function CalendarPage() {
  const [displayedMonth, setDisplayedMonth] =
    useState<YearMonth>(getCurrentMonth)
  const [tagConfigState, setTagConfigState] = useState<TagConfigState>({
    status: 'loading',
  })
  const today = getLocalDateKey()
  const weeks = useMemo(
    () => getMonthGrid(displayedMonth.year, displayedMonth.month, today),
    [displayedMonth, today],
  )
  const monthHeading = formatMonthHeading(
    displayedMonth.year,
    displayedMonth.month,
  )

  useEffect(() => {
    let isCurrent = true
    loadTagConfiguration()
      .then((result) => {
        if (isCurrent) setTagConfigState({ status: 'ready', result })
      })
      .catch((error: unknown) => {
        if (!isCurrent) return
        const message =
          error instanceof TagConfigurationError
            ? error.message
            : 'The public tag configuration could not be loaded.'
        setTagConfigState({ status: 'error', message })
      })

    return () => {
      isCurrent = false
    }
  }, [])

  if (tagConfigState.status === 'error') {
    return <ConfigurationBlock message={tagConfigState.message} />
  }

  return (
    <section className="calendar-page" aria-labelledby="calendar-title">
      <header className="calendar-page-heading">
        <div>
          <p className="eyebrow">YOUR PERSONAL HEALTH JOURNAL</p>
          <h1 id="calendar-title">Calendar</h1>
        </div>
        {tagConfigState.status === 'ready' ? (
          <TagLegend config={tagConfigState.result.config} />
        ) : (
          <span className="tag-legend-loading" role="status">
            Loading tags…
          </span>
        )}
      </header>

      {tagConfigState.status === 'ready' && tagConfigState.result.warning && (
        <p className="configuration-warning" role="status">
          {tagConfigState.result.warning}
        </p>
      )}

      <div className="calendar-panel">
        <div className="calendar-controls">
          <button
            className="icon-button"
            type="button"
            aria-label="Previous month"
            onClick={() =>
              setDisplayedMonth((month) =>
                shiftMonth(month.year, month.month, -1),
              )
            }
          >
            <span aria-hidden="true">‹</span>
          </button>
          <h2 aria-live="polite">{monthHeading}</h2>
          <button
            className="icon-button"
            type="button"
            aria-label="Next month"
            onClick={() =>
              setDisplayedMonth((month) =>
                shiftMonth(month.year, month.month, 1),
              )
            }
          >
            <span aria-hidden="true">›</span>
          </button>
          <button
            className="today-button"
            type="button"
            onClick={() => setDisplayedMonth(getCurrentMonth())}
          >
            Today
          </button>
        </div>

        <div
          className="calendar-grid"
          role="table"
          aria-label={`${monthHeading} calendar`}
        >
          <div className="calendar-week calendar-weekday-row" role="row">
            {weekdays.map((weekday) => (
              <div
                className="weekday-heading"
                key={weekday.full}
                role="columnheader"
                aria-label={weekday.full}
              >
                {weekday.short}
              </div>
            ))}
          </div>
          {weeks.map((week) => (
            <div className="calendar-week" role="row" key={week[0].date}>
              {week.map((day) => (
                <div
                  className={[
                    'calendar-day',
                    day.isWeekend && 'calendar-day-weekend',
                    !day.inDisplayedMonth && 'calendar-day-outside',
                    day.isToday && 'calendar-day-today',
                    day.isFuture && 'calendar-day-future',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  key={day.date}
                  role="cell"
                  aria-label={`${formatDateLabel(day.date)}${day.isFuture ? ', read only' : ''}`}
                  aria-current={day.isToday ? 'date' : undefined}
                >
                  <time className="calendar-day-number" dateTime={day.date}>
                    {day.day}
                  </time>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      <section className="welcome-hint" aria-label="Getting started">
        <h2>Your calendar is ready</h2>
        <p>
          Morning and Evening entries will appear here as you build your
          journal.
        </p>
      </section>
    </section>
  )
}
