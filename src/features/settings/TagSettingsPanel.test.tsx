import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  TagConfigurationProvider,
  type TagConfigurationSession,
} from '../../app/TagConfigurationProvider'
import type { TagConfiguration } from '../../domain/types'
import TagSettingsPanel from './TagSettingsPanel'

const loadTagConfigurationMock = vi.hoisted(() => vi.fn())

vi.mock('../../config/tag-config', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../config/tag-config')>()
  return { ...actual, loadTagConfiguration: loadTagConfigurationMock }
})

const defaultConfig: TagConfiguration = {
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
    {
      id: 'dyspepsia',
      code: 'D',
      name: 'Dyspepsia',
      description: '',
      colour: '#405A9C',
      active: true,
    },
  ],
}

function makeSession(initial: TagConfiguration | null) {
  const session: Omit<TagConfigurationSession, 'tagConfiguration'> & {
    tagConfiguration: TagConfiguration | null
    saveTagConfiguration: ReturnType<typeof vi.fn>
    resetTagConfiguration: ReturnType<typeof vi.fn>
    reloadTagConfiguration: ReturnType<typeof vi.fn>
  } = {
    tagConfiguration: initial,
    saveTagConfiguration: vi.fn(async (config: TagConfiguration) => {
      session.tagConfiguration = config
    }),
    resetTagConfiguration: vi.fn(async () => {
      session.tagConfiguration = null
    }),
    reloadTagConfiguration: vi.fn(async () => session.tagConfiguration),
  }
  return session
}

function renderPanel(initial: TagConfiguration | null = defaultConfig) {
  const session = makeSession(initial)
  render(
    <TagConfigurationProvider session={session}>
      <TagSettingsPanel />
    </TagConfigurationProvider>,
  )
  return session
}

function savedConfig(session: ReturnType<typeof makeSession>) {
  return session.saveTagConfiguration.mock.calls.at(-1)?.[0] as TagConfiguration
}

describe('symptom tag settings panel', () => {
  beforeEach(() => {
    loadTagConfigurationMock.mockReset()
    loadTagConfigurationMock.mockResolvedValue({
      config: defaultConfig,
      source: 'network',
    })
  })

  it('adds a tag with an optional description and stable generated ID', async () => {
    const session = renderPanel()

    fireEvent.click(screen.getByRole('button', { name: 'Add tag' }))
    fireEvent.change(screen.getByLabelText('Code'), {
      target: { value: 'n2' },
    })
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'Nausea' },
    })
    fireEvent.change(screen.getByLabelText('Hex colour'), {
      target: { value: '#123456' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create tag' }))

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Nausea added to encrypted storage.',
      ),
    )
    const created = savedConfig(session).tags[2]
    expect(created).toMatchObject({
      code: 'N2',
      name: 'Nausea',
      description: '',
      colour: '#123456',
      active: true,
    })
    expect(created.id).toMatch(/^[a-z0-9][a-z0-9_-]{0,63}$/)
    expect(screen.getByText('N2: Nausea')).toBeInTheDocument()
  })

  it('edits, deactivates, reorders and deletes tags while keeping IDs stable', async () => {
    const session = renderPanel()

    fireEvent.click(screen.getByRole('button', { name: 'Edit Constipation' }))
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'Constipation updated' },
    })
    fireEvent.change(screen.getByLabelText('Description (optional)'), {
      target: { value: 'Updated description' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save tag' }))
    await waitFor(() =>
      expect(screen.getByText('C: Constipation updated')).toBeInTheDocument(),
    )
    expect(savedConfig(session).tags[0]).toMatchObject({
      id: 'constipation',
      name: 'Constipation updated',
      description: 'Updated description',
      active: true,
    })

    fireEvent.click(
      screen.getByRole('button', { name: 'Deactivate Constipation updated' }),
    )
    await waitFor(() => expect(savedConfig(session).tags[0].active).toBe(false))

    fireEvent.click(screen.getByRole('button', { name: 'Move Dyspepsia up' }))
    await waitFor(() =>
      expect(savedConfig(session).tags.map((tag) => tag.id)).toEqual([
        'dyspepsia',
        'constipation',
      ]),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Delete Dyspepsia' }))
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirm delete Dyspepsia' }),
    )
    await waitFor(() =>
      expect(savedConfig(session).tags.map((tag) => tag.id)).toEqual([
        'constipation',
      ]),
    )
    expect(screen.getByRole('status')).toHaveTextContent(
      'Historical entries that used it are unchanged.',
    )
  })

  it('blocks duplicate active codes and keeps the previous configuration', async () => {
    const session = renderPanel()

    fireEvent.click(screen.getByRole('button', { name: 'Add tag' }))
    fireEvent.change(screen.getByLabelText('Code'), {
      target: { value: 'c' },
    })
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'Duplicate code' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create tag' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'code "C" is duplicated',
    )
    expect(session.saveTagConfiguration).not.toHaveBeenCalled()
    expect(screen.getByText('C: Constipation')).toBeInTheDocument()
  })

  it('allows removing every tag and resetting to the bundled defaults', async () => {
    const session = renderPanel({
      version: 1,
      tags: [defaultConfig.tags[1]],
    })

    fireEvent.click(screen.getByRole('button', { name: 'Delete Dyspepsia' }))
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirm delete Dyspepsia' }),
    )
    await waitFor(() =>
      expect(
        screen.getByText(/No symptom tags are configured/),
      ).toBeInTheDocument(),
    )
    expect(savedConfig(session)).toEqual({ version: 1, tags: [] })

    fireEvent.click(screen.getByRole('button', { name: 'Reset to defaults' }))
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirm reset to defaults' }),
    )
    await waitFor(() =>
      expect(screen.getByText('C: Constipation')).toBeInTheDocument(),
    )
    expect(session.resetTagConfiguration).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('status')).toHaveTextContent(
      'Default symptom tags restored.',
    )
  })
})
