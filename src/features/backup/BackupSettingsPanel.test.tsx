import { webcrypto } from 'node:crypto'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BackupStatusProvider } from '../../app/BackupStatusProvider'
import { ObservationProvider } from '../../app/ObservationProvider'
import { TagConfigurationProvider } from '../../app/TagConfigurationProvider'
import type { Observation, TagDefinition } from '../../domain/types'
import {
  BACKUP_METADATA_KEY,
  type BackupMetadata,
} from '../../services/backup/backup-metadata'
import { createFullBackupExport } from '../../services/backup/backup-service'
import {
  ObservationStore,
  type ObservationRepository,
} from '../../services/observation-store'
import BackupSettingsPanel from './BackupSettingsPanel'

vi.mock('../../services/backup/file-delivery', () => ({
  deliverExportFile: vi.fn(),
}))

vi.mock('../../config/tag-config', () => ({
  loadTagConfiguration: vi.fn(async () => ({
    config: {
      version: 1 as const,
      tags: [
        {
          id: 'constipation',
          code: 'C',
          name: 'Constipation',
          description: 'Constipation',
          colour: '#9E3D32',
          active: true,
        },
      ],
    },
    source: 'network' as const,
  })),
}))

import { deliverExportFile } from '../../services/backup/file-delivery'

const deliverMock = vi.mocked(deliverExportFile)

const tagDefinitions: TagDefinition[] = [
  {
    id: 'constipation',
    code: 'C',
    name: 'Constipation',
    description: 'Constipation',
    colour: '#9E3D32',
    active: true,
  },
]

function observation(id: string, note: string): Observation {
  return {
    id,
    date: '2026-12-15',
    period: 'morning',
    status: { kind: 'good' },
    note,
    createdAt: '2026-12-15T08:00:00.000Z',
    updatedAt: '2026-12-15T08:00:00.000Z',
  }
}

function renderPanel(
  initial: Observation[] = [observation('current', 'Synthetic current')],
) {
  let committed = structuredClone(initial)
  const repository: ObservationRepository = {
    replaceAll: async (records) => {
      committed = structuredClone(records) as Observation[]
    },
  }
  const store = new ObservationStore(repository, committed, 'encrypted')
  render(
    <ObservationProvider store={store}>
      <TagConfigurationProvider>
        <BackupStatusProvider>
          <BackupSettingsPanel />
        </BackupStatusProvider>
      </TagConfigurationProvider>
    </ObservationProvider>,
  )
  return store
}

function storedMetadata(): BackupMetadata {
  return JSON.parse(
    window.localStorage.getItem(BACKUP_METADATA_KEY) ?? '{}',
  ) as BackupMetadata
}

beforeEach(() => {
  vi.stubGlobal('crypto', webcrypto)
  deliverMock.mockReset()
})

describe('backup and restore settings', () => {
  it('requires a matching backup password and updates the reminder timestamp only after export succeeds', async () => {
    renderPanel()
    expect(storedMetadata().lastBackupAt).toBeUndefined()

    fireEvent.change(screen.getByLabelText('New backup password'), {
      target: { value: 'short' },
    })
    fireEvent.change(screen.getByLabelText('Confirm new backup password'), {
      target: { value: 'short' },
    })
    fireEvent.click(
      screen.getByRole('button', { name: 'Export encrypted backup' }),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'at least 8 characters',
    )
    expect(deliverMock).not.toHaveBeenCalled()
    expect(storedMetadata().lastBackupAt).toBeUndefined()

    fireEvent.change(screen.getByLabelText('New backup password'), {
      target: { value: 'synthetic-backup-password' },
    })
    fireEvent.change(screen.getByLabelText('Confirm new backup password'), {
      target: { value: 'synthetic-backup-password' },
    })
    deliverMock.mockRejectedValueOnce(new Error('Synthetic delivery failure'))
    fireEvent.click(
      screen.getByRole('button', { name: 'Export encrypted backup' }),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Synthetic delivery failure',
    )
    expect(storedMetadata().lastBackupAt).toBeUndefined()

    deliverMock.mockResolvedValueOnce({
      method: 'download',
      shareCancelled: false,
      shareFailed: false,
    })
    fireEvent.change(screen.getByLabelText('New backup password'), {
      target: { value: 'synthetic-backup-password' },
    })
    fireEvent.change(screen.getByLabelText('Confirm new backup password'), {
      target: { value: 'synthetic-backup-password' },
    })
    fireEvent.click(
      screen.getByRole('button', { name: 'Export encrypted backup' }),
    )
    expect(
      await screen.findByText('Encrypted backup downloaded.'),
    ).toBeInTheDocument()
    const metadata = storedMetadata()
    expect(metadata.lastBackupAt).toBeDefined()
    expect(metadata.nextReminderAt).toBeDefined()
    expect(Date.parse(metadata.nextReminderAt)).toBeGreaterThan(
      Date.parse(metadata.lastBackupAt!),
    )
    expect(
      screen.getByLabelText<HTMLInputElement>('New backup password').value,
    ).toBe('')
    expect(
      screen.getByLabelText<HTMLInputElement>('Confirm new backup password')
        .value,
    ).toBe('')
  }, 10_000)

  it('requires plaintext warning acknowledgement and updates reminder date only after successful fallback download', async () => {
    renderPanel()
    const exportButton = screen.getByRole('button', {
      name: 'Export plaintext backup',
    })
    expect(exportButton).toBeDisabled()
    fireEvent.click(
      screen.getByLabelText(
        /I understand this plaintext file contains sensitive health information/i,
      ),
    )
    deliverMock.mockRejectedValueOnce(new Error('Synthetic download failure'))
    fireEvent.click(exportButton)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /last-backup time was not changed|Synthetic download failure/,
    )
    expect(storedMetadata().lastBackupAt).toBeUndefined()

    deliverMock.mockResolvedValueOnce({
      method: 'download',
      shareCancelled: true,
      shareFailed: false,
    })
    fireEvent.click(exportButton)
    expect(
      await screen.findByText(
        'Sharing was cancelled. The plaintext backup was downloaded instead.',
      ),
    ).toBeInTheDocument()
    expect(storedMetadata().lastBackupAt).toBeDefined()
    expect(exportButton).toBeDisabled()
  })

  it('previews and confirms a full restore while rejecting malformed files without changing data', async () => {
    const store = renderPanel()
    const input = screen.getByLabelText('Choose backup file to restore')
    fireEvent.change(input, {
      target: {
        files: [
          new File(['{not json'], 'synthetic.json', {
            type: 'application/json',
          }),
        ],
      },
    })
    expect(await screen.findByRole('alert')).toHaveTextContent('not valid JSON')
    expect(store.getSnapshot().observations).toHaveLength(1)

    const restored = [observation('restored', 'Synthetic restored')]
    const backup = await createFullBackupExport({
      observations: restored,
      tagDefinitions,
      encrypted: false,
      now: new Date('2026-12-25T10:11:12.345Z'),
    })
    const text = await backup.blob.text()
    fireEvent.change(screen.getByLabelText('Choose backup file to restore'), {
      target: {
        files: [new File([text], 'backup.json', { type: 'application/json' })],
      },
    })
    expect(
      await screen.findByRole('heading', { name: 'Backup preview' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Observations').closest('div')).toHaveTextContent(
      'Observations1',
    )
    expect(
      document.querySelector('time[datetime="2026-12-25T10:11:12.345Z"]'),
    ).toBeInTheDocument()
    expect(screen.getByText(/Current data: 1 observation/)).toBeInTheDocument()
    const replaceButton = screen.getByRole('button', {
      name: 'Replace all observations and tags',
    })
    expect(replaceButton).toBeDisabled()
    fireEvent.click(
      screen.getByLabelText(
        /I understand that restoring replaces all current observations and symptom tags/i,
      ),
    )
    expect(replaceButton).toBeEnabled()
    fireEvent.click(replaceButton)
    expect(
      await screen.findByText(/Backup restored\. 1 observation/),
    ).toBeInTheDocument()
    await waitFor(() =>
      expect(store.getSnapshot().observations).toEqual(restored),
    )
    expect(storedMetadata().lastBackupAt).toBeUndefined()
  }, 10_000)

  it('cancels restore without changing existing observations', async () => {
    const store = renderPanel()
    const backup = await createFullBackupExport({
      observations: [observation('restored', 'Synthetic restored')],
      tagDefinitions,
      encrypted: false,
    })
    const text = await backup.blob.text()
    fireEvent.change(screen.getByLabelText('Choose backup file to restore'), {
      target: {
        files: [new File([text], 'backup.json', { type: 'application/json' })],
      },
    })
    await screen.findByRole('heading', { name: 'Backup preview' })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel restore' }))
    expect(
      await screen.findByText(
        'Restore cancelled. Existing observations and symptom tags were not changed.',
      ),
    ).toBeInTheDocument()
    expect(store.getSnapshot().observations).toHaveLength(1)
    expect(store.getSnapshot().observations[0].note).toBe('Synthetic current')
  })

  it('changes reminder enablement and interval', async () => {
    renderPanel()
    const checkbox = screen.getByLabelText(
      'Enable backup reminders on app open',
    )
    const select = screen.getByLabelText('Backup reminder interval')
    fireEvent.change(select, { target: { value: '60' } })
    await waitFor(() => expect(storedMetadata().intervalDays).toBe(60))
    fireEvent.click(checkbox)
    await waitFor(() => expect(storedMetadata().enabled).toBe(false))
    expect(select).toBeDisabled()
    expect(screen.getByText('Disabled')).toBeInTheDocument()
  })
})
