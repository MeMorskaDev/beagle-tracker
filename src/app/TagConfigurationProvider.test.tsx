import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { TagConfiguration } from '../domain/types'
import {
  TagConfigurationProvider,
  useTagConfiguration,
  type TagConfigurationSession,
} from './TagConfigurationProvider'

const loadTagConfigurationMock = vi.hoisted(() => vi.fn())

vi.mock('../config/tag-config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../config/tag-config')>()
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
  ],
}

const customConfig: TagConfiguration = {
  version: 1,
  tags: [
    {
      id: 'custom',
      code: 'X',
      name: 'Custom symptom',
      description: '',
      colour: '#123456',
      active: true,
    },
  ],
}

function makeSession(initial: TagConfiguration | null = null) {
  const saved: (TagConfiguration | null)[] = []
  const session: Omit<TagConfigurationSession, 'tagConfiguration'> & {
    tagConfiguration: TagConfiguration | null
    saveTagConfiguration: ReturnType<typeof vi.fn>
    resetTagConfiguration: ReturnType<typeof vi.fn>
    reloadTagConfiguration: ReturnType<typeof vi.fn>
    restored: TagConfiguration | null
  } = {
    tagConfiguration: initial,
    restored: null,
    saveTagConfiguration: vi.fn(async (config: TagConfiguration) => {
      saved.push(config)
      session.tagConfiguration = config
    }),
    resetTagConfiguration: vi.fn(async () => {
      session.tagConfiguration = null
    }),
    reloadTagConfiguration: vi.fn(async () => {
      session.tagConfiguration = session.restored
      return session.restored
    }),
  }
  return { session, saved }
}

function Probe() {
  const { state, saving, saveError, save, reset, refresh } =
    useTagConfiguration()
  return (
    <div>
      <output data-testid="state">
        {state.status === 'ready'
          ? `${state.source}:${state.config.tags.map((tag) => tag.name).join(',')}`
          : state.status === 'error'
            ? `error:${state.message}`
            : state.status}
      </output>
      <output data-testid="saving">{String(saving)}</output>
      <output data-testid="save-error">{saveError}</output>
      <button type="button" onClick={() => void save(customConfig)}>
        save custom
      </button>
      <button
        type="button"
        onClick={() =>
          void save({
            version: 1,
            tags: [
              customConfig.tags[0],
              { ...customConfig.tags[0], id: 'two' },
            ],
          }).catch(() => undefined)
        }
      >
        save invalid
      </button>
      <button type="button" onClick={() => void reset()}>
        reset
      </button>
      <button type="button" onClick={() => void refresh()}>
        refresh
      </button>
    </div>
  )
}

describe('tag configuration provider', () => {
  beforeEach(() => {
    loadTagConfigurationMock.mockReset()
    loadTagConfigurationMock.mockResolvedValue({
      config: defaultConfig,
      source: 'network',
    })
  })

  it('uses a saved encrypted configuration without loading the YAML default', () => {
    const { session } = makeSession(customConfig)
    render(
      <TagConfigurationProvider session={session}>
        <Probe />
      </TagConfigurationProvider>,
    )

    expect(screen.getByTestId('state')).toHaveTextContent('user:Custom symptom')
    expect(loadTagConfigurationMock).not.toHaveBeenCalled()
  })

  it('loads the bundled defaults when no encrypted override exists', async () => {
    const { session } = makeSession(null)
    render(
      <TagConfigurationProvider session={session}>
        <Probe />
      </TagConfigurationProvider>,
    )

    expect(screen.getByTestId('state')).toHaveTextContent('loading')
    await waitFor(() =>
      expect(screen.getByTestId('state')).toHaveTextContent(
        'network:Constipation',
      ),
    )
    expect(loadTagConfigurationMock).toHaveBeenCalledTimes(1)
  })

  it('saves validated configuration to the encrypted session and reports invalid edits', async () => {
    const { session, saved } = makeSession(null)
    render(
      <TagConfigurationProvider session={session}>
        <Probe />
      </TagConfigurationProvider>,
    )
    await waitFor(() =>
      expect(screen.getByTestId('state')).toHaveTextContent(
        'network:Constipation',
      ),
    )

    fireEvent.click(screen.getByRole('button', { name: 'save custom' }))
    await waitFor(() =>
      expect(screen.getByTestId('state')).toHaveTextContent(
        'user:Custom symptom',
      ),
    )
    expect(saved).toEqual([customConfig])
    expect(screen.getByTestId('saving')).toHaveTextContent('false')

    fireEvent.click(screen.getByRole('button', { name: 'save invalid' }))
    await waitFor(() =>
      expect(screen.getByTestId('save-error')).toHaveTextContent(
        'code "X" is duplicated',
      ),
    )
    expect(saved).toHaveLength(1)
    expect(screen.getByTestId('state')).toHaveTextContent('user:Custom symptom')
  })

  it('resets to defaults and refreshes after a restore', async () => {
    const { session } = makeSession(customConfig)
    render(
      <TagConfigurationProvider session={session}>
        <Probe />
      </TagConfigurationProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'reset' }))
    await waitFor(() =>
      expect(screen.getByTestId('state')).toHaveTextContent(
        'network:Constipation',
      ),
    )
    expect(session.resetTagConfiguration).toHaveBeenCalledTimes(1)

    session.restored = {
      version: 1,
      tags: [{ ...customConfig.tags[0], name: 'Restored symptom' }],
    }
    fireEvent.click(screen.getByRole('button', { name: 'refresh' }))
    await waitFor(() =>
      expect(screen.getByTestId('state')).toHaveTextContent(
        'user:Restored symptom',
      ),
    )
  })
})
