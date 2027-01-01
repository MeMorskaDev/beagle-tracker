import { useState, type ChangeEvent, type FormEvent } from 'react'
import { useObservations } from '../../app/ObservationProvider'
import { useTagConfiguration } from '../../app/TagConfigurationProvider'
import {
  createBackupPreview,
  type BackupPreview,
  type FullBackupDocument,
  type ValidatedEncryptedBackupContainer,
} from '../../services/backup/backup-format'
import {
  decryptFullBackup,
  inspectBackupFile,
} from '../../services/backup/backup-service'
import { describeBackupError, formatBackupTimestamp } from './format'

interface PreviewState {
  document: FullBackupDocument
  preview: BackupPreview
}

function readFileText(file: File): Promise<string> {
  if (typeof file.text === 'function') return file.text()
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () =>
      reject(new Error('The selected file could not be read.'))
    reader.readAsText(file)
  })
}

export default function RestoreBackupPanel() {
  const { observations, store } = useObservations()
  const { refresh: refreshTagConfiguration } = useTagConfiguration()
  const [fileKey, setFileKey] = useState(0)
  const [encryptedPending, setEncryptedPending] =
    useState<ValidatedEncryptedBackupContainer | null>(null)
  const [previewState, setPreviewState] = useState<PreviewState | null>(null)
  const [password, setPassword] = useState('')
  const [acknowledged, setAcknowledged] = useState(false)
  const [busy, setBusy] = useState<
    'reading' | 'decrypting' | 'restoring' | null
  >(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  function clearSelection() {
    setEncryptedPending(null)
    setPreviewState(null)
    setPassword('')
    setAcknowledged(false)
    setFileKey((value) => value + 1)
  }

  function cancelRestore() {
    clearSelection()
    setError('')
    setMessage(
      'Restore cancelled. Existing observations and symptom tags were not changed.',
    )
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    setEncryptedPending(null)
    setPreviewState(null)
    setPassword('')
    setAcknowledged(false)
    setMessage('')
    setError('')
    setBusy('reading')
    try {
      const text = await readFileText(file)
      const inspected = inspectBackupFile(text)
      if (inspected.type === 'encrypted') {
        setEncryptedPending(inspected.container)
      } else {
        setPreviewState({
          document: inspected.document,
          preview: inspected.preview,
        })
      }
    } catch (caught) {
      setError(
        describeBackupError(
          caught,
          'This backup file could not be opened. No data was changed.',
        ),
      )
      setFileKey((value) => value + 1)
    } finally {
      setBusy(null)
    }
  }

  async function decryptSelected(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!encryptedPending || busy) return
    setBusy('decrypting')
    setError('')
    setMessage('')
    try {
      const document = await decryptFullBackup(encryptedPending, password)
      setPreviewState({
        document,
        preview: createBackupPreview(document),
      })
      setEncryptedPending(null)
      setPassword('')
    } catch (caught) {
      setPassword('')
      setError(
        describeBackupError(
          caught,
          'The backup could not be decrypted. No data was changed.',
        ),
      )
    } finally {
      setBusy(null)
    }
  }

  async function confirmRestore() {
    if (!previewState || !acknowledged || busy) return
    setBusy('restoring')
    setError('')
    setMessage('')
    try {
      await store.restoreAll(previewState.document.data.observations, {
        version: 1,
        tags: previewState.document.data.tagDefinitions,
      })
      await refreshTagConfiguration()
      const { observationCount, dayCount } = previewState.preview
      clearSelection()
      setMessage(
        `Backup restored. ${observationCount} observation${observationCount === 1 ? '' : 's'} across ${dayCount} day${dayCount === 1 ? '' : 's'} ${observationCount === 1 ? 'is' : 'are'} now active, and the saved symptom tags were restored.`,
      )
    } catch (caught) {
      setError(
        describeBackupError(
          caught,
          'Restore failed. Existing observations and symptom tags were not changed.',
        ),
      )
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="backup-restore" aria-labelledby="restore-title">
      <h3 id="restore-title">Restore full backup</h3>
      <p className="settings-help">
        Restoring replaces all current observations and symptom tag
        configuration with the backup. Encrypted and plaintext full backups are
        detected automatically. Monthly exports cannot be restored as full
        backups.
      </p>
      <div className="backup-field">
        <label htmlFor="restore-backup-file">
          Choose backup file to restore
        </label>
        <input
          key={fileKey}
          id="restore-backup-file"
          className="vault-input backup-file-input"
          type="file"
          accept=".json,application/json"
          disabled={busy !== null}
          onChange={handleFileChange}
        />
      </div>
      {busy === 'reading' && <p role="status">Checking backup file…</p>}
      {error && (
        <p className="vault-error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="settings-help backup-result" role="status">
          {message}
        </p>
      )}

      {encryptedPending && (
        <form
          className="security-form backup-password-form"
          onSubmit={decryptSelected}
        >
          <p className="vault-warning">
            This backup is encrypted. Enter the separate backup password used
            when it was exported. It is not your Beagle PIN or recovery key.
          </p>
          <label htmlFor="restore-backup-password">
            Backup password for selected file
          </label>
          <input
            id="restore-backup-password"
            className="vault-input"
            type="password"
            autoComplete="off"
            value={password}
            disabled={busy !== null}
            onChange={(event) => setPassword(event.target.value)}
          />
          <div className="export-actions">
            <button
              type="submit"
              className="today-button"
              disabled={busy !== null || !password}
            >
              {busy === 'decrypting' ? 'Decrypting…' : 'Decrypt and preview'}
            </button>
            <button
              type="button"
              className="today-button"
              disabled={busy !== null}
              onClick={cancelRestore}
            >
              Cancel restore
            </button>
          </div>
        </form>
      )}

      {previewState && (
        <section
          className="backup-preview"
          aria-labelledby="restore-preview-title"
        >
          <h3 id="restore-preview-title">Backup preview</h3>
          <dl className="backup-preview-details">
            <div>
              <dt>Backup exported</dt>
              <dd>
                <time dateTime={previewState.preview.exportedAt}>
                  {formatBackupTimestamp(previewState.preview.exportedAt)}
                </time>
              </dd>
            </div>
            <div>
              <dt>Observations</dt>
              <dd>{previewState.preview.observationCount}</dd>
            </div>
            <div>
              <dt>Days with records</dt>
              <dd>{previewState.preview.dayCount}</dd>
            </div>
            <div>
              <dt>Symptom tags</dt>
              <dd>{previewState.preview.tagDefinitionCount}</dd>
            </div>
            {previewState.preview.dateFrom && (
              <div>
                <dt>Date range</dt>
                <dd>
                  {previewState.preview.dateFrom}
                  {previewState.preview.dateTo &&
                  previewState.preview.dateTo !== previewState.preview.dateFrom
                    ? ` to ${previewState.preview.dateTo}`
                    : ''}
                </dd>
              </div>
            )}
          </dl>
          <p className="settings-help">
            Current data: {observations.length} observation
            {observations.length === 1 ? '' : 's'} on this device will be
            replaced.
          </p>
          <div className="vault-warning">
            Restore replaces all current tracker observations and symptom tag
            configuration and cannot be undone. Export a backup of your current
            data first if you have not already. Your current PIN, recovery key,
            appearance preferences and reminder settings are preserved.
          </div>
          <label className="vault-confirm">
            <input
              type="checkbox"
              checked={acknowledged}
              disabled={busy === 'restoring'}
              onChange={(event) => setAcknowledged(event.target.checked)}
            />{' '}
            I understand that restoring replaces all current observations and
            symptom tags
          </label>
          <div className="export-actions">
            <button
              type="button"
              className="primary-button"
              disabled={!acknowledged || busy !== null}
              onClick={confirmRestore}
            >
              {busy === 'restoring'
                ? 'Restoring…'
                : 'Replace all observations and tags'}
            </button>
            <button
              type="button"
              className="today-button"
              disabled={busy === 'restoring'}
              onClick={cancelRestore}
            >
              Cancel restore
            </button>
          </div>
        </section>
      )}
    </section>
  )
}
