import { Link } from 'react-router-dom'
import { useBackupStatus } from '../../app/BackupStatusProvider'
import { formatBackupTimestamp } from './format'

export default function BackupReminderBanner() {
  const { metadata, reminderDue, dismissReminder } = useBackupStatus()
  if (!reminderDue) return null

  return (
    <aside
      className="backup-reminder"
      role="status"
      aria-label="Backup reminder"
    >
      <p>
        <strong>Backup reminder:</strong>{' '}
        {metadata.lastBackupAt
          ? `Your last full backup was ${formatBackupTimestamp(metadata.lastBackupAt)}.`
          : 'You have not created a full backup yet.'}{' '}
        Create a manual backup to protect against device loss or browser-data
        clearing.
      </p>
      <div className="backup-reminder-actions">
        <Link
          className="today-button"
          to="/settings"
          state={{ focusBackup: true }}
        >
          Export backup
        </Link>
        <button
          type="button"
          className="today-button"
          onClick={dismissReminder}
        >
          Dismiss
        </button>
      </div>
    </aside>
  )
}
