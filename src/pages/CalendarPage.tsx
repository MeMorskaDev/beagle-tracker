import {
  Fragment,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
} from 'react'
import {
  formatDateLabel,
  formatMonthHeading,
  getLocalDateKey,
  getMonthGrid,
  shiftMonth,
  type YearMonth,
} from '../domain/dates'
import type { Observation, TagConfiguration } from '../domain/types'
import { useObservations } from '../app/ObservationProvider'
import DayEditor, { SaveStatus } from '../features/observations/DayEditor'
import MonthlySummary from '../features/summary/MonthlySummary'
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

function TagLegend({
  config,
  observations,
}: {
  config: TagConfiguration
  observations: readonly Observation[]
}) {
  const activeTags = [...config.tags.filter((tag) => tag.active)]
  const history = observations.flatMap((item) =>
    item.status?.kind === 'symptoms' ? item.status.tags : [],
  )
  const tags = [...activeTags, ...history].filter(
    (tag, index, all) =>
      all.findIndex(
        (other) =>
          other.id === tag.id &&
          other.code === tag.code &&
          other.name === tag.name &&
          other.colour === tag.colour,
      ) === index,
  )

  return (
    <details className="tag-legend">
      <summary>ⓘ Tags</summary>
      <ul className="tag-legend-list">
        {tags.map((tag) => (
          <li
            key={`${tag.id}:${tag.code}:${tag.name}:${tag.colour}`}
            aria-label={`${tag.code}: ${tag.name}`}
          >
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
  const { observations, store } = useObservations()
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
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
          <TagLegend
            config={tagConfigState.result.config}
            observations={observations}
          />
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

      {store.mode === 'demo' ? (
        <p className="configuration-warning">
          Demo mode — synthetic data only. Changes stay in memory and disappear
          on reload; encrypted device storage is not active.
        </p>
      ) : (
        <p className="encrypted-note">
          Encrypted on this device. Create manual backups in Settings — clearing
          browser data or losing this device can lose observations without one.
        </p>
      )}
      <SaveStatus />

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
              {week.map((day) => {
                const periods = (['morning', 'evening'] as const).map(
                  (period) => {
                    const observation = observations.find(
                      (item) =>
                        item.date === day.date && item.period === period,
                    )
                    const status = observation?.status
                    const description =
                      status?.kind === 'good'
                        ? 'Good'
                        : status?.kind === 'symptoms'
                          ? status.tags
                              .map((tag) => `${tag.code} ${tag.name}`)
                              .join(', ')
                          : 'No status'
                    return {
                      period,
                      label: period === 'morning' ? 'Morning' : 'Evening',
                      observation,
                      status,
                      description,
                    }
                  },
                )
                const daySummary = periods
                  .map(
                    (item) =>
                      `${item.label}: ${item.description}${item.observation?.note ? ', has note' : ''}`,
                  )
                  .join('. ')
                const accessibleName = day.isFuture
                  ? `Read only ${formatDateLabel(day.date)}. ${daySummary}. Future dates cannot be edited`
                  : `Edit ${formatDateLabel(day.date)}. ${daySummary}`
                const allGood = periods.every(
                  (item) => item.status?.kind === 'good',
                )

                return (
                  <div
                    className={[
                      'calendar-day',
                      day.isWeekend && 'calendar-day-weekend',
                      allGood && 'calendar-day-all-good',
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
                    <button
                      type="button"
                      className="calendar-day-button"
                      disabled={
                        day.isFuture || tagConfigState.status !== 'ready'
                      }
                      onClick={() => setSelectedDate(day.date)}
                    >
                      <span className="sr-only">{accessibleName}. </span>
                      <time className="calendar-day-number" dateTime={day.date}>
                        {day.day}
                      </time>{' '}
                      {periods.map(({ period, status }, index) => (
                        <Fragment key={period}>
                          <span
                            className={`period-indicator${status?.kind === 'good' ? ' period-good' : ''}`}
                          >
                            {status?.kind === 'good'
                              ? '✓'
                              : status?.kind === 'symptoms'
                                ? status.tags.map((tag, tagIndex) => (
                                    <Fragment key={tag.id}>
                                      {tagIndex > 0 ? ' ' : null}
                                      <span
                                        className="calendar-tag"
                                        title={tag.name}
                                        style={
                                          {
                                            '--tag-colour': tag.colour,
                                          } as CSSProperties
                                        }
                                      >
                                        {tag.code}
                                      </span>
                                    </Fragment>
                                  ))
                                : null}
                          </span>
                          {index < periods.length - 1 ? ' ' : null}
                        </Fragment>
                      ))}
                    </button>
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      </div>

      <MonthlySummary observations={observations} {...displayedMonth} />
      {!observations.length && (
        <section className="welcome-hint" aria-label="Getting started">
          <h2>Your calendar is ready</h2>
          <p>Tap today or a past date to add Morning and Evening entries.</p>
        </section>
      )}
      {selectedDate && tagConfigState.status === 'ready' && (
        <DayEditor
          key={selectedDate}
          date={selectedDate}
          config={tagConfigState.result.config}
          onClose={() => setSelectedDate(null)}
        />
      )}
    </section>
  )
}
