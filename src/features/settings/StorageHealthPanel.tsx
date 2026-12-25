import { useEffect, useState } from 'react'
import { useBackupStatus } from '../../app/BackupStatusProvider'
import {
  readStorageHealth,
  requestPersistentStorage,
  type StorageHealth,
} from '../../services/storage/storage-health'
import { formatBackupTimestamp } from '../backup/format'

type HealthState =
  | { status: 'loading' }
  | { status: 'ready'; health: StorageHealth }
  | { status: 'error' }

function formatBytes(value: number | undefined): string {
  if (value === undefined) return 'Unavailable'
  return `${(value / (1024 * 1024)).toLocaleString(undefined, { maximumFractionDigits: 1 })} MB`
}

function assessHealth(health: StorageHealth): {
  label: 'Healthy' | 'Warning'
  detail: string
} {
  if (health.persistence !== 'persistent') {
    return {
      label: 'Warning',
      detail:
        health.persistence === 'best-effort'
          ? 'Persistent storage has not been granted. The browser may evict data under storage pressure.'
          : 'This browser does not support persistent storage. The browser may evict data under storage pressure.',
    }
  }
  if (
    health.usageBytes !== undefined &&
    health.quotaBytes !== undefined &&
    health.quotaBytes > 0 &&
    health.usageBytes / health.quotaBytes >= 0.85
  ) {
    return {
      label: 'Warning',
      detail:
        'Estimated storage usage is above 85% of the available origin quota.',
    }
  }
  return {
    label: 'Healthy',
    detail:
      'Persistent storage is granted and estimated usage is within the normal range. This does not prevent manual clearing or replace backups.',
  }
}

export default function StorageHealthPanel() {
  const { metadata } = useBackupStatus()
  const [state, setState] = useState<HealthState>({ status: 'loading' })
  const [requesting, setRequesting] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    let current = true
    readStorageHealth()
      .then((health) => {
        if (current) setState({ status: 'ready', health })
      })
      .catch(() => {
        if (current) setState({ status: 'error' })
      })
    return () => {
      current = false
    }
  }, [])

  async function request() {
    setRequesting(true)
    try {
      const result = await requestPersistentStorage()
      setMessage(
        result === 'granted'
          ? 'Persistent storage permission granted. This reduces automatic eviction risk but does not prevent manual clearing or replace backups.'
          : result === 'not-granted'
            ? 'The browser did not grant persistent storage. Data may be evicted under storage pressure.'
            : 'This browser does not support persistent storage requests.',
      )
      setState({ status: 'ready', health: await readStorageHealth() })
    } catch {
      setState({ status: 'error' })
      setMessage(
        'Storage permission or status could not be checked. No save or protection is implied.',
      )
    } finally {
      setRequesting(false)
    }
  }

  const assessment =
    state.status === 'ready' ? assessHealth(state.health) : null

  return (
    <fieldset className="settings-group storage-health">
      <legend>Storage health</legend>
      <p className="settings-help">
        Encrypted observations are stored locally in this browser. Persistent
        storage reduces automatic eviction risk; it does not prevent manual
        clearing or replace backups.
      </p>
      {state.status === 'loading' && (
        <p role="status">Checking browser storage policy…</p>
      )}
      {state.status === 'error' && (
        <>
          <p>
            Storage health status: <strong>Error</strong>
          </p>
          <p role="alert">
            Storage status is unavailable. Existing browser data has not been
            reset.
          </p>
        </>
      )}
      {state.status === 'ready' && assessment && (
        <>
          <p>
            Storage health status: <strong>{assessment.label}</strong>
          </p>
          <p className="settings-help">{assessment.detail}</p>
          <p>
            Browser storage policy:{' '}
            <strong>
              {state.health.persistence === 'persistent'
                ? 'Persistent'
                : state.health.persistence === 'best-effort'
                  ? 'Best effort'
                  : 'Persistence API unavailable'}
            </strong>
          </p>
          <dl className="storage-estimate">
            <div>
              <dt>Estimated origin usage</dt>
              <dd>{formatBytes(state.health.usageBytes)}</dd>
            </div>
            <div>
              <dt>Estimated origin quota</dt>
              <dd>{formatBytes(state.health.quotaBytes)}</dd>
            </div>
          </dl>
        </>
      )}
      <dl className="storage-estimate backup-reminder-dates">
        <div>
          <dt>Last successful backup</dt>
          <dd>{formatBackupTimestamp(metadata.lastBackupAt, 'Never')}</dd>
        </div>
        <div>
          <dt>Next reminder</dt>
          <dd>
            {metadata.enabled
              ? formatBackupTimestamp(metadata.nextReminderAt)
              : 'Disabled'}
          </dd>
        </div>
      </dl>
      <button
        type="button"
        className="today-button"
        disabled={
          requesting ||
          state.status === 'loading' ||
          (state.status === 'ready' &&
            state.health.persistence === 'persistent')
        }
        onClick={request}
      >
        {requesting ? 'Requesting…' : 'Request persistent storage'}
      </button>
      <p role="status">{message}</p>
      <p className="settings-help">
        Estimates cover this entire origin, not just Beagle. Permission reduces
        automatic eviction risk; it does not prevent manual clearing, save
        observations or replace backups.
      </p>
    </fieldset>
  )
}
