import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  dismissBackupReminder,
  isBackupReminderDueNow,
  readBackupMetadata,
  recordBackupExport,
  setBackupReminderEnabled,
  setBackupReminderIntervalDays,
  writeBackupMetadata,
  type BackupMetadata,
} from '../services/backup/backup-metadata'

interface BackupStatusContextValue {
  metadata: BackupMetadata
  reminderDue: boolean
  recordSuccessfulBackup: () => void
  dismissReminder: () => void
  setReminderEnabled: (enabled: boolean) => void
  setReminderIntervalDays: (days: number) => void
}

const BackupStatusContext = createContext<BackupStatusContextValue | null>(null)

export function BackupStatusProvider({ children }: { children: ReactNode }) {
  const [metadata, setMetadata] = useState<BackupMetadata>(() =>
    readBackupMetadata(),
  )

  const update = useCallback((next: BackupMetadata) => {
    writeBackupMetadata(next)
    setMetadata(next)
  }, [])

  const recordSuccessfulBackup = useCallback(() => {
    update(recordBackupExport(metadata))
  }, [metadata, update])

  const dismissReminder = useCallback(() => {
    update(dismissBackupReminder(metadata))
  }, [metadata, update])

  const setReminderEnabled = useCallback(
    (enabled: boolean) => {
      update(setBackupReminderEnabled(metadata, enabled))
    },
    [metadata, update],
  )

  const setReminderIntervalDays = useCallback(
    (days: number) => {
      update(setBackupReminderIntervalDays(metadata, days))
    },
    [metadata, update],
  )

  const value = useMemo(
    () => ({
      metadata,
      reminderDue: isBackupReminderDueNow(metadata),
      recordSuccessfulBackup,
      dismissReminder,
      setReminderEnabled,
      setReminderIntervalDays,
    }),
    [
      metadata,
      recordSuccessfulBackup,
      dismissReminder,
      setReminderEnabled,
      setReminderIntervalDays,
    ],
  )

  return (
    <BackupStatusContext.Provider value={value}>
      {children}
    </BackupStatusContext.Provider>
  )
}

export function useBackupStatus() {
  const context = useContext(BackupStatusContext)
  if (!context) {
    throw new Error('useBackupStatus requires BackupStatusProvider')
  }
  return context
}
