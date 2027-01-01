import { useState } from 'react'
import { useObservations } from '../../app/ObservationProvider'
import { useTagConfiguration } from '../../app/TagConfigurationProvider'
import {
  formatMonthHeading,
  shiftMonth,
  type YearMonth,
} from '../../domain/dates'
import MonthlyExportPanel from './MonthlyExportPanel'

function getCurrentMonth(): YearMonth {
  const now = new Date()
  return { year: now.getFullYear(), month: now.getMonth() + 1 }
}

export default function MonthlyExportSettingsPanel() {
  const { observations } = useObservations()
  const { state: configState, refresh } = useTagConfiguration()
  const [displayedMonth, setDisplayedMonth] =
    useState<YearMonth>(getCurrentMonth)

  const monthHeading = formatMonthHeading(
    displayedMonth.year,
    displayedMonth.month,
  )

  return (
    <div className="monthly-export-settings">
      <p className="settings-help">
        Export only the selected month as JSON, CSV or a PNG calendar snapshot.
        For a complete backup of all observations, use Backup and restore.
      </p>
      <div
        className="monthly-export-month-picker"
        role="group"
        aria-label="Export month"
      >
        <button
          className="icon-button"
          type="button"
          aria-label="Previous export month"
          onClick={() =>
            setDisplayedMonth((month) =>
              shiftMonth(month.year, month.month, -1),
            )
          }
        >
          <span aria-hidden="true">‹</span>
        </button>
        <h2 className="monthly-export-month-heading" aria-live="polite">
          {monthHeading}
        </h2>
        <button
          className="icon-button"
          type="button"
          aria-label="Next export month"
          onClick={() =>
            setDisplayedMonth((month) => shiftMonth(month.year, month.month, 1))
          }
        >
          <span aria-hidden="true">›</span>
        </button>
        <button
          className="today-button"
          type="button"
          onClick={() => setDisplayedMonth(getCurrentMonth())}
        >
          This month
        </button>
      </div>
      {configState.status === 'loading' && (
        <p className="tag-legend-loading" role="status">
          Loading tag configuration…
        </p>
      )}
      {configState.status === 'error' && (
        <div className="configuration-warning" role="alert">
          {configState.message}{' '}
          <button
            type="button"
            className="today-button"
            onClick={() => {
              void refresh()
            }}
          >
            Try again
          </button>
        </div>
      )}
      {configState.status === 'ready' && (
        <>
          {configState.warning && (
            <p className="configuration-warning" role="status">
              {configState.warning}
            </p>
          )}
          <MonthlyExportPanel
            year={displayedMonth.year}
            month={displayedMonth.month}
            observations={observations}
            config={configState.config}
          />
        </>
      )}
    </div>
  )
}
