import { webcrypto } from 'node:crypto'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Observation, TagConfiguration } from '../../domain/types'
import type { EncryptedBackupContainer } from '../../services/backup/backup-format'
import { BACKUP_METADATA_KEY } from '../../services/backup/backup-metadata'
import MonthlyExportPanel from './MonthlyExportPanel'

vi.mock('../../services/backup/file-delivery', () => ({
  deliverExportFile: vi.fn(),
}))

vi.mock('../../services/export/monthly-png', () => ({
  renderMonthlyPng: vi.fn(
    async () => new Blob(['synthetic-png'], { type: 'image/png' }),
  ),
  monthlyPngFilename: () => 'beagle-2026-12.png',
}))

import { deliverExportFile } from '../../services/backup/file-delivery'

const deliverMock = vi.mocked(deliverExportFile)

const config: TagConfiguration = {
  version: 1,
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
}

const observations: Observation[] = [
  {
    id: 'dec-1',
    date: '2026-12-15',
    period: 'morning',
    status: { kind: 'good' },
    note: 'Synthetic December note',
    createdAt: '2026-12-15T08:00:00.000Z',
    updatedAt: '2026-12-15T08:00:00.000Z',
  },
  {
    id: 'nov-1',
    date: '2026-11-15',
    period: 'morning',
    status: {
      kind: 'symptoms',
      tags: [
        {
          id: 'constipation',
          code: 'C',
          name: 'Constipation',
          colour: '#9E3D32',
        },
      ],
    },
    note: 'Synthetic November note',
    createdAt: '2026-11-15T08:00:00.000Z',
    updatedAt: '2026-11-15T08:00:00.000Z',
  },
]

function renderPanel() {
  return render(
    <MonthlyExportPanel
      year={2026}
      month={12}
      observations={observations}
      config={config}
    />,
  )
}

beforeEach(() => {
  vi.stubGlobal('crypto', webcrypto)
  deliverMock.mockReset()
  deliverMock.mockResolvedValue({
    method: 'download',
    shareCancelled: false,
    shareFailed: false,
  })
})

describe('monthly export panel', () => {
  it('exports only the selected month as CSV after warning acknowledgement', async () => {
    const { container } = renderPanel()
    expect(container.querySelector('details')).not.toHaveAttribute('open')
    fireEvent.click(screen.getByText('Export this month'))
    expect(container.querySelector('details')).toHaveAttribute('open')
    const button = screen.getByRole('button', { name: 'Export CSV' })
    expect(button).toBeDisabled()
    expect(screen.getByText(/Currently selected month:/)).toHaveTextContent(
      'December 2026',
    )
    fireEvent.click(
      screen.getByLabelText(
        /I understand the CSV export contains sensitive health information/i,
      ),
    )
    expect(button).toBeEnabled()
    fireEvent.click(button)
    expect(
      await screen.findByText('Monthly CSV downloaded.'),
    ).toBeInTheDocument()
    const delivered = deliverMock.mock.calls[0][0]
    expect(delivered.filename).toBe('beagle-2026-12.csv')
    expect(delivered.blob.type).toBe('text/csv;charset=utf-8')
    const text = await delivered.blob.text()
    expect(text).toContain('2026-12-15')
    expect(text).toContain('Synthetic December note')
    expect(text).not.toContain('2026-11-15')
    expect(text).not.toContain('Synthetic November note')
    expect(window.localStorage.getItem(BACKUP_METADATA_KEY)).toBeNull()
  })

  it('exports encrypted monthly JSON with a separate password and distinguishes it from full backup', async () => {
    renderPanel()
    fireEvent.click(screen.getByText('Export this month'))
    fireEvent.change(screen.getByLabelText('New monthly export password'), {
      target: { value: 'synthetic-monthly-password' },
    })
    fireEvent.change(screen.getByLabelText('Confirm monthly export password'), {
      target: { value: 'different-password' },
    })
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Export encrypted monthly JSON',
      }),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'confirmation does not match',
    )
    expect(deliverMock).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Confirm monthly export password'), {
      target: { value: 'synthetic-monthly-password' },
    })
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Export encrypted monthly JSON',
      }),
    )
    expect(
      await screen.findByText('Encrypted monthly JSON downloaded.'),
    ).toBeInTheDocument()
    const delivered = deliverMock.mock.calls[0][0]
    expect(delivered.filename).toBe('beagle-monthly-2026-12.encrypted.json')
    const text = await delivered.blob.text()
    expect(text).not.toContain('Synthetic December note')
    expect(text).not.toContain('2026-11-15')
    const container = JSON.parse(text) as EncryptedBackupContainer
    expect(container.kind).toBe('monthly-export')
    expect(window.localStorage.getItem(BACKUP_METADATA_KEY)).toBeNull()
  }, 10_000)

  it('exports plaintext monthly JSON and PNG snapshot', async () => {
    renderPanel()
    fireEvent.click(screen.getByText('Export this month'))
    const plainButton = screen.getByRole('button', {
      name: 'Export plaintext monthly JSON',
    })
    expect(plainButton).toBeDisabled()
    fireEvent.click(
      screen.getByLabelText(
        /I understand the plaintext monthly JSON contains sensitive health information/i,
      ),
    )
    fireEvent.click(plainButton)
    expect(
      await screen.findByText('Plaintext monthly JSON downloaded.'),
    ).toBeInTheDocument()
    const json = JSON.parse(await deliverMock.mock.calls[0][0].blob.text()) as {
      format: string
      month: string
      data: { observations: Observation[] }
    }
    expect(json.format).toBe('beagle-monthly-export')
    expect(json.month).toBe('2026-12')
    expect(json.data.observations.map((item) => item.date)).toEqual([
      '2026-12-15',
    ])

    fireEvent.click(screen.getByRole('button', { name: 'Export PNG snapshot' }))
    expect(
      await screen.findByText('Monthly PNG snapshot downloaded.'),
    ).toBeInTheDocument()
    expect(deliverMock.mock.calls[1][0].filename).toBe('beagle-2026-12.png')
    expect(deliverMock.mock.calls[1][0].blob.type).toBe('image/png')
  })
})
