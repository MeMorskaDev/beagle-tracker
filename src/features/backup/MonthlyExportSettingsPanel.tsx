import { useEffect, useState } from 'react'
import { useObservations } from '../../app/ObservationProvider'
import {
  formatMonthHeading,
  shiftMonth,
  type YearMonth,
} from '../../domain/dates'
import {
  loadTagConfiguration,
  TagConfigurationError,
  type TagConfigResult,
} from '../../config/tag-config'
import MonthlyExportPanel from './MonthlyExportPanel'

type ConfigState =
  | { status: 'loading' }
  | { status: 'ready'; result: TagConfigResult }
  | { status: 'error'; message: string }

function getCurrentMonth(): YearMonth {
  const now = new Date()
  return { year: now.getFullYear(), month: now.getMonth() + 1 }
}

export default function MonthlyExportSettingsPanel() {
  const { observations } = useObservations()
  const [displayedMonth, setDisplayedMonth] =
    useState<YearMonth>(getCurrentMonth)
  const [configState, setConfigState] = useState<ConfigState>({
    status: 'loading',
  })
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let isCurrent = true
    loadTagConfiguration()
      .then((result) => {
        if (isCurrent) setConfigState({ status: 'ready', result })
      })
      .catch((error: unknown) => {
        if (!isCurrent) return
        setConfigState({
          status: 'error',
          message:
            error instanceof TagConfigurationError
              ? error.message
              : 'The public tag configuration could not be loaded.',
        })
      })
    return () => {
      isCurrent = false
    }
  }, [reloadKey])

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
              setConfigState({ status: 'loading' })
              setReloadKey((value) => value + 1)
            }}
          >
            Try again
          </button>
        </div>
      )}
      {configState.status === 'ready' && (
        <>
          {configState.result.warning && (
            <p className="configuration-warning" role="status">
              {configState.result.warning}
            </p>
          )}
          <MonthlyExportPanel
            year={displayedMonth.year}
            month={displayedMonth.month}
            observations={observations}
            config={configState.result.config}
          />
        </>
      )}
    </div>
  )
}
