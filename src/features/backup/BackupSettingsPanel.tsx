import { useState, type FormEvent } from 'react'
import { useBackupStatus } from '../../app/BackupStatusProvider'
import { useObservations } from '../../app/ObservationProvider'
import { loadTagConfiguration } from '../../config/tag-config'
import type { Observation, TagDefinition } from '../../domain/types'
import { validateNewBackupPassword } from '../../services/backup/backup-crypto'
import {
  BACKUP_REMINDER_INTERVAL_OPTIONS,
  isBackupReminderDueNow,
} from '../../services/backup/backup-metadata'
import { deriveTagDefinitionsFromObservations } from '../../services/backup/backup-format'
import { createFullBackupExport } from '../../services/backup/backup-service'
import { BackupPasswordError } from '../../services/backup/errors'
import { deliverExportFile } from '../../services/backup/file-delivery'
import RestoreBackupPanel from './RestoreBackupPanel'
import {
  describeBackupError,
  describeDelivery,
  formatBackupTimestamp,
} from './format'

async function resolveTagDefinitions(
  observations: readonly Observation[],
): Promise<TagDefinition[]> {
  try {
    return (await loadTagConfiguration()).config.tags
  } catch {
    return deriveTagDefinitionsFromObservations(observations)
  }
}

export default function BackupSettingsPanel() {
  const { observations } = useObservations()
  const {
    metadata,
    recordSuccessfulBackup,
    setReminderEnabled,
    setReminderIntervalDays,
  } = useBackupStatus()

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [plaintextConfirmed, setPlaintextConfirmed] = useState(false)
  const [busy, setBusy] = useState<'encrypted' | 'plaintext' | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const reminderOverdue = isBackupReminderDueNow(metadata)

  async function exportEncrypted(event: FormEvent<HTMLFormElement>) {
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
    setBusy('encrypted')
    try {
      const tagDefinitions = await resolveTagDefinitions(observations)
      const file = await createFullBackupExport({
        observations,
        tagDefinitions,
        encrypted: true,
        password,
      })
      const delivery = await deliverExportFile({
        blob: file.blob,
        filename: file.filename,
        title: 'Beagle encrypted backup',
      })
      recordSuccessfulBackup()
      setPassword('')
      setConfirmPassword('')
      setMessage(describeDelivery('Encrypted backup', delivery))
    } catch (caught) {
      setPassword('')
      setConfirmPassword('')
      setError(
        describeBackupError(
          caught,
          'The encrypted backup could not be created. No backup was created and the last-backup time was not changed.',
        ),
      )
    } finally {
      setBusy(null)
    }
  }

  async function exportPlaintext() {
    if (busy || !plaintextConfirmed) return
    setBusy('plaintext')
    setError('')
    setMessage('')
    try {
      const tagDefinitions = await resolveTagDefinitions(observations)
      const file = await createFullBackupExport({
        observations,
        tagDefinitions,
        encrypted: false,
      })
      const delivery = await deliverExportFile({
        blob: file.blob,
        filename: file.filename,
        title: 'Beagle plaintext backup',
      })
      recordSuccessfulBackup()
      setPlaintextConfirmed(false)
      setMessage(describeDelivery('Plaintext backup', delivery))
    } catch (caught) {
      setError(
        describeBackupError(
          caught,
          'The plaintext backup could not be created. No backup was created and the last-backup time was not changed.',
        ),
      )
    } finally {
      setBusy(null)
    }
  }

  return (
    <fieldset
      id="backup"
      className="settings-group backup-settings"
      aria-labelledby="backup-settings-title"
      tabIndex={-1}
    >
      <legend id="backup-settings-title">Backup and restore</legend>
      <p className="settings-help">
        Full backups include all observations, notes, statuses, tag snapshots
        and tag definitions. They never include your PIN, encryption keys or
        recovery key. Files are created on this device; nothing is uploaded.
        When available, Beagle opens your device share sheet, otherwise it
        downloads the file.
      </p>

      <section
        className="export-section"
        aria-labelledby="encrypted-backup-title"
      >
        <h3 id="encrypted-backup-title">Encrypted JSON backup (recommended)</h3>
        <p className="settings-help">
          Uses a separate backup password, not your Beagle PIN or recovery key.
          The password is never stored; if you forget it, the backup cannot be
          recovered.
        </p>
        <form className="security-form" onSubmit={exportEncrypted}>
          <label htmlFor="backup-export-password">New backup password</label>
          <input
            id="backup-export-password"
            className="vault-input"
            type="password"
            autoComplete="new-password"
            value={password}
            disabled={busy !== null}
            onChange={(event) => setPassword(event.target.value)}
          />
          <label htmlFor="backup-export-confirm">
            Confirm new backup password
          </label>
          <input
            id="backup-export-confirm"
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
            {busy === 'encrypted'
              ? 'Encrypting backup…'
              : 'Export encrypted backup'}
          </button>
        </form>
      </section>

      <section
        className="export-section"
        aria-labelledby="plaintext-backup-title"
      >
        <h3 id="plaintext-backup-title">Plaintext JSON backup (optional)</h3>
        <div className="vault-warning">
          A plaintext backup contains sensitive health information and notes in
          readable form. Store it only in a private, trusted location. Use an
          encrypted backup unless plaintext portability is specifically needed.
        </div>
        <label className="vault-confirm">
          <input
            type="checkbox"
            checked={plaintextConfirmed}
            disabled={busy !== null}
            onChange={(event) => setPlaintextConfirmed(event.target.checked)}
          />{' '}
          I understand this plaintext file contains sensitive health information
        </label>
        <button
          type="button"
          className="today-button"
          disabled={!plaintextConfirmed || busy !== null}
          onClick={() => {
            void exportPlaintext()
          }}
        >
          {busy === 'plaintext'
            ? 'Preparing backup…'
            : 'Export plaintext backup'}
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

      <RestoreBackupPanel />

      <section
        className="backup-reminder-settings"
        aria-labelledby="backup-reminder-settings-title"
      >
        <h3 id="backup-reminder-settings-title">Backup reminders</h3>
        <label className="vault-confirm backup-reminder-toggle">
          <input
            type="checkbox"
            checked={metadata.enabled}
            onChange={(event) => setReminderEnabled(event.target.checked)}
          />{' '}
          Enable backup reminders on app open
        </label>
        <label htmlFor="backup-reminder-interval" className="settings-label">
          Backup reminder interval
        </label>
        <select
          id="backup-reminder-interval"
          className="security-select"
          value={metadata.intervalDays}
          disabled={!metadata.enabled}
          onChange={(event) => {
            const days = Number(event.target.value)
            if (Number.isSafeInteger(days)) setReminderIntervalDays(days)
          }}
        >
          {BACKUP_REMINDER_INTERVAL_OPTIONS.map((days) => (
            <option key={days} value={days}>
              Every {days} days
            </option>
          ))}
        </select>
        <dl className="backup-reminder-dates">
          <div>
            <dt>Last successful backup</dt>
            <dd>{formatBackupTimestamp(metadata.lastBackupAt, 'Never')}</dd>
          </div>
          <div>
            <dt>Next reminder</dt>
            <dd>
              {metadata.enabled
                ? `${formatBackupTimestamp(metadata.nextReminderAt)}${reminderOverdue ? ' (overdue)' : ''}`
                : 'Disabled'}
            </dd>
          </div>
        </dl>
      </section>
    </fieldset>
  )
}
