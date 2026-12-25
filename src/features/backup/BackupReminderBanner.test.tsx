import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { BackupStatusProvider } from '../../app/BackupStatusProvider'
import {
  BACKUP_METADATA_KEY,
  createDefaultBackupMetadata,
  type BackupMetadata,
} from '../../services/backup/backup-metadata'
import BackupReminderBanner from './BackupReminderBanner'

function storeMetadata(metadata: BackupMetadata) {
  window.localStorage.setItem(BACKUP_METADATA_KEY, JSON.stringify(metadata))
}

function renderBanner() {
  return render(
    <MemoryRouter>
      <BackupStatusProvider>
        <BackupReminderBanner />
      </BackupStatusProvider>
    </MemoryRouter>,
  )
}

describe('backup reminder banner', () => {
  it('shows a nonintrusive action when overdue and dismisses it for the day', () => {
    const overdue = createDefaultBackupMetadata(Date.now() - 31 * 86_400_000)
    storeMetadata({ ...overdue, lastBackupAt: undefined })
    renderBanner()
    expect(
      screen.getByRole('status', { name: 'Backup reminder' }),
    ).toHaveTextContent('You have not created a full backup yet.')
    expect(screen.getByRole('link', { name: 'Export backup' })).toHaveAttribute(
      'href',
      '/settings',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(
      screen.queryByRole('status', { name: 'Backup reminder' }),
    ).not.toBeInTheDocument()
    const stored = JSON.parse(
      window.localStorage.getItem(BACKUP_METADATA_KEY) ?? '{}',
    ) as BackupMetadata
    expect(stored.dismissedOnDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('hides the reminder before the due date or when disabled', () => {
    storeMetadata(createDefaultBackupMetadata(Date.now() + 5 * 86_400_000))
    const { unmount } = renderBanner()
    expect(
      screen.queryByRole('status', { name: 'Backup reminder' }),
    ).not.toBeInTheDocument()
    unmount()

    const overdue = createDefaultBackupMetadata(Date.now() - 31 * 86_400_000)
    storeMetadata({ ...overdue, enabled: false })
    renderBanner()
    expect(
      screen.queryByRole('status', { name: 'Backup reminder' }),
    ).not.toBeInTheDocument()
  })
})
