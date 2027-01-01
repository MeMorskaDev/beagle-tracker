import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ObservationProvider } from '../../app/ObservationProvider'
import { TagConfigurationProvider } from '../../app/TagConfigurationProvider'
import { ObservationStore } from '../../services/observation-store'
import MonthlyExportSettingsPanel from './MonthlyExportSettingsPanel'

vi.mock('../../config/tag-config', () => ({
  loadTagConfiguration: vi.fn(async () => ({
    config: {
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
    },
    source: 'network',
  })),
  TagConfigurationError: class TagConfigurationError extends Error {},
}))

function renderPanel() {
  const store = new ObservationStore(
    { replaceAll: async () => undefined },
    [],
    'encrypted',
  )
  return render(
    <ObservationProvider store={store}>
      <TagConfigurationProvider>
        <MonthlyExportSettingsPanel />
      </TagConfigurationProvider>
    </ObservationProvider>,
  )
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.setSystemTime(new Date(2026, 11, 15, 12))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('monthly export settings panel', () => {
  it('navigates export months independently and returns to the current month', async () => {
    renderPanel()
    const heading = await screen.findByRole('heading', {
      name: 'December 2026',
    })
    expect(heading).toBeInTheDocument()
    fireEvent.click(
      screen.getByRole('button', { name: 'Previous export month' }),
    )
    expect(
      await screen.findByRole('heading', { name: 'November 2026' }),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Next export month' }))
    expect(
      await screen.findByRole('heading', { name: 'December 2026' }),
    ).toBeInTheDocument()
    fireEvent.click(
      screen.getByRole('button', { name: 'Previous export month' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'This month' }))
    expect(
      await screen.findByRole('heading', { name: 'December 2026' }),
    ).toBeInTheDocument()
  })
})
