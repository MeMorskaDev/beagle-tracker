import { useState, type FormEvent } from 'react'
import { formatMonthHeading } from '../../domain/dates'
import type { Observation, TagConfiguration } from '../../domain/types'
import { validateNewBackupPassword } from '../../services/backup/backup-crypto'
import { BackupPasswordError } from '../../services/backup/errors'
import { createMonthlyJsonExport } from '../../services/backup/backup-service'
import { deliverExportFile } from '../../services/backup/file-delivery'
import {
  createMonthlyCsv,
  monthlyCsvFilename,
} from '../../services/export/monthly-csv'
import {
  monthlyPngFilename,
  renderMonthlyPng,
} from '../../services/export/monthly-png'
import { describeBackupError, describeDelivery } from './format'

type ExportKind = 'encrypted-json' | 'plaintext-json' | 'csv' | 'png'

export default function MonthlyExportPanel({
  year,
  month,
  observations,
  config,
}: {
  year: number
  month: number
  observations: readonly Observation[]
  config: TagConfiguration
}) {
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [plainJsonConfirmed, setPlainJsonConfirmed] = useState(false)
  const [csvConfirmed, setCsvConfirmed] = useState(false)
  const [busy, setBusy] = useState<ExportKind | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const heading = formatMonthHeading(year, month)

  async function deliver(
    kind: ExportKind,
    label: string,
    createFile: () => Promise<{ blob: Blob; filename: string }>,
    title: string,
  ): Promise<boolean> {
    setBusy(kind)
    setError('')
    setMessage('')
    try {
      const file = await createFile()
      const delivery = await deliverExportFile({
        blob: file.blob,
        filename: file.filename,
        title,
      })
      setMessage(describeDelivery(label, delivery))
      return true
    } catch (caught) {
      setError(
        describeBackupError(
          caught,
          'The monthly export could not be created. No file was exported.',
        ),
      )
      return false
    } finally {
      setBusy(null)
    }
  }

  async function exportEncryptedJson(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setError('')
    setMessage('')
    try {
      validateNewBackupPassword(password)
      if (password !== confirmPassword) {
        throw new BackupPasswordError(
          'The backup password confirmation does not match.',
        )
      }
    } catch (caught) {
      setError(describeBackupError(caught, 'Enter a valid backup password.'))
      return
    }
    await deliver(
      'encrypted-json',
      'Encrypted monthly JSON',
      () =>
        createMonthlyJsonExport({
          observations,
          tagDefinitions: config.tags,
          year,
          month,
          encrypted: true,
          password,
        }),
      'Beagle monthly encrypted export',
    )
    setPassword('')
    setConfirmPassword('')
  }

  async function exportPlaintextJson() {
    if (busy || !plainJsonConfirmed) return
    const succeeded = await deliver(
      'plaintext-json',
      'Plaintext monthly JSON',
      () =>
        createMonthlyJsonExport({
          observations,
          tagDefinitions: config.tags,
          year,
          month,
          encrypted: false,
        }),
      'Beagle monthly plaintext export',
    )
    if (succeeded) setPlainJsonConfirmed(false)
  }

  async function exportCsv() {
    if (busy || !csvConfirmed) return
    const succeeded = await deliver(
      'csv',
      'Monthly CSV',
      async () => ({
        blob: new Blob([createMonthlyCsv(observations, year, month)], {
          type: 'text/csv;charset=utf-8',
        }),
        filename: monthlyCsvFilename(year, month),
      }),
      'Beagle monthly CSV',
    )
    if (succeeded) setCsvConfirmed(false)
  }

  async function exportPng() {
    if (busy) return
    await deliver(
      'png',
      'Monthly PNG snapshot',
      async () => ({
        blob: await renderMonthlyPng({
          year,
          month,
          observations,
          config,
        }),
        filename: monthlyPngFilename(year, month),
      }),
      'Beagle monthly calendar snapshot',
    )
  }

  return (
    <details id="monthly-export" className="monthly-export">
      <summary>Export this month</summary>
      <div className="monthly-export-body">
        <p className="settings-help">
          Currently selected month: <strong>{heading}</strong>. Monthly exports
          contain only observations from {heading}. They are not a full backup.
          Files are created on this device; nothing is uploaded.
        </p>

        <section
          className="export-section"
          aria-labelledby="monthly-json-title"
        >
          <h3 id="monthly-json-title">Monthly JSON</h3>
          <p className="settings-help">
            Includes Morning/Evening statuses, notes, tag snapshots and
            definitions for this month. Offered as encrypted (recommended) or
            plaintext JSON; both clearly identify the month and are separate
            from full backups.
          </p>
          <form className="security-form" onSubmit={exportEncryptedJson}>
            <label htmlFor="monthly-export-password">
              New monthly export password
            </label>
            <input
              id="monthly-export-password"
              className="vault-input"
              type="password"
              autoComplete="new-password"
              value={password}
              disabled={busy !== null}
              onChange={(event) => setPassword(event.target.value)}
            />
            <label htmlFor="monthly-export-confirm">
              Confirm monthly export password
            </label>
            <input
              id="monthly-export-confirm"
              className="vault-input"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              disabled={busy !== null}
              onChange={(event) => setConfirmPassword(event.target.value)}
            />
            <button
              className="primary-button"
              type="submit"
              disabled={busy !== null}
            >
              {busy === 'encrypted-json'
                ? 'Encrypting monthly JSON…'
                : 'Export encrypted monthly JSON'}
            </button>
          </form>

          <div className="vault-warning">
            Plaintext monthly JSON contains sensitive health information and
            notes in readable form. Store it only in a private, trusted
            location.
          </div>
          <label className="vault-confirm">
            <input
              type="checkbox"
              checked={plainJsonConfirmed}
              disabled={busy !== null}
              onChange={(event) => setPlainJsonConfirmed(event.target.checked)}
            />{' '}
            I understand the plaintext monthly JSON contains sensitive health
            information
          </label>
          <button
            type="button"
            className="today-button"
            disabled={!plainJsonConfirmed || busy !== null}
            onClick={() => {
              void exportPlaintextJson()
            }}
          >
            {busy === 'plaintext-json'
              ? 'Preparing monthly JSON…'
              : 'Export plaintext monthly JSON'}
          </button>
        </section>

        <section className="export-section" aria-labelledby="monthly-csv-title">
          <h3 id="monthly-csv-title">Monthly CSV</h3>
          <p className="settings-help">
            One row per recorded Morning or Evening observation, using UTF-8.
            Includes date, period, status, tag IDs/codes/names and note.
            Unrecorded periods are represented in the summary, not as blank
            rows. Cells that begin with spreadsheet formula characters are
            prefixed with an apostrophe for safety.
          </p>
          <div className="vault-warning">
            CSV is a plaintext interoperability format. It contains sensitive
            health information and notes. Store it only in a private, trusted
            location.
          </div>
          <label className="vault-confirm">
            <input
              type="checkbox"
              checked={csvConfirmed}
              disabled={busy !== null}
              onChange={(event) => setCsvConfirmed(event.target.checked)}
            />{' '}
            I understand the CSV export contains sensitive health information
          </label>
          <button
            type="button"
            className="today-button"
            disabled={!csvConfirmed || busy !== null}
            onClick={() => {
              void exportCsv()
            }}
          >
            {busy === 'csv' ? 'Preparing CSV…' : 'Export CSV'}
          </button>
        </section>

        <section className="export-section" aria-labelledby="monthly-png-title">
          <h3 id="monthly-png-title">Monthly PNG snapshot</h3>
          <p className="settings-help">
            A high-resolution visual calendar snapshot with the Beagle mark,
            month and year, calendar grid, Morning/Evening indicators, tag
            legend and monthly summary. Notes and all security data are
            excluded. It always uses a light background regardless of the app
            theme.
          </p>
          <button
            type="button"
            className="today-button"
            disabled={busy !== null}
            onClick={() => {
              void exportPng()
            }}
          >
            {busy === 'png' ? 'Rendering PNG…' : 'Export PNG snapshot'}
          </button>
        </section>

        {error && (
          <p className="vault-error backup-result" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="settings-help backup-result" role="status">
            {message}
          </p>
        )}
      </div>
    </details>
  )
}
