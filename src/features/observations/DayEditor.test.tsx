import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { beforeAll, describe, expect, it } from 'vitest'
import { ObservationProvider } from '../../app/ObservationProvider'
import { TagConfigurationProvider } from '../../app/TagConfigurationProvider'
import CalendarPage from '../../pages/CalendarPage'
import { vi } from 'vitest'
import { ObservationStore } from '../../services/observation-store'
import { getMonthGrid } from '../../domain/dates'

vi.mock('../../config/tag-config', () => ({
  loadTagConfiguration: vi.fn(async () => ({
    config: {
      version: 1,
      tags: [
        {
          id: 'c',
          code: 'C',
          name: 'Synthetic C',
          colour: '#112233',
          description: '',
          active: true,
        },
        {
          id: 'd',
          code: 'D',
          name: 'Synthetic D',
          colour: '#223344',
          description: '',
          active: true,
        },
      ],
    },
    source: 'network',
  })),
  TagConfigurationError: class extends Error {},
}))

beforeAll(() => {
  // jsdom does not implement the native dialog top-layer API; real focus/inert
  // behavior is covered in Playwright, not simulated here.
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open')
  }
})

async function openEditor() {
  await screen.findByText('ⓘ Tags')
  const button = screen
    .getAllByRole('button', { name: /^Edit / })
    .find((item) => !item.hasAttribute('disabled'))!
  fireEvent.click(button)
  return screen.getByRole('dialog')
}

describe('date editor', () => {
  it('retains renamed and removed tag snapshots when editing a historical note', async () => {
    const store = new ObservationStore({ replaceAll: async () => {} })
    const now = new Date()
    const date = getMonthGrid(now.getFullYear(), now.getMonth() + 1)[0][0].date
    const tags = [
      { id: 'c', code: 'OLD', name: 'Historical C', colour: '#445566' },
      { id: 'removed', code: 'Z', name: 'Retired tag', colour: '#556677' },
    ]
    store.edit(
      date,
      'morning',
      { kind: 'symptoms', tags },
      'Synthetic old note',
    )
    const { container } = render(
      <ObservationProvider store={store}>
        <TagConfigurationProvider>
          <CalendarPage />
        </TagConfigurationProvider>
      </ObservationProvider>,
    )
    const dialog = await openEditor()
    const morning = within(dialog).getByRole('group', { name: 'Morning' })
    expect(
      within(morning).getByRole('button', { name: 'OLD: Historical C' }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(
      within(morning).getByRole('button', { name: 'Z: Retired tag' }),
    ).toHaveAttribute('aria-pressed', 'true')
    fireEvent.change(within(morning).getByLabelText('Morning note'), {
      target: { value: 'Synthetic revised note' },
    })
    expect(store.getSnapshot().observations[0].status).toEqual({
      kind: 'symptoms',
      tags,
    })
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Close editor' }),
    )
    expect(container.querySelector('.tag-legend')).toHaveTextContent(
      'Historical C',
    )
    expect(container.querySelector('.tag-legend')).toHaveTextContent(
      'Retired tag',
    )
    await waitFor(() => expect(store.getSnapshot().saveState).toBe('session'))
  })

  it('never reports completion early, retains failed notes and offers retry', async () => {
    let reject!: (error: Error) => void
    const pending = new Promise<void>((_resolve, no) => {
      reject = no
    })
    const repository = {
      replaceAll: vi
        .fn()
        .mockReturnValueOnce(pending)
        .mockResolvedValue(undefined),
    }
    const store = new ObservationStore(repository)
    render(
      <ObservationProvider store={store}>
        <TagConfigurationProvider>
          <CalendarPage />
        </TagConfigurationProvider>
      </ObservationProvider>,
    )
    const dialog = await openEditor()
    fireEvent.click(
      within(dialog).getByText('Morning note', { selector: 'summary' }),
    )
    fireEvent.change(within(dialog).getByLabelText('Morning note'), {
      target: { value: 'Synthetic unsaved note' },
    })
    await waitFor(() => expect(repository.replaceAll).toHaveBeenCalledTimes(1))
    expect(within(dialog).getByRole('status')).toHaveTextContent(
      'Applying changes…',
    )
    expect(
      within(dialog).queryByText(/Applied in memory only/),
    ).not.toBeInTheDocument()
    reject(new Error('Synthetic repository failure'))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Your latest edits remain in memory',
    )
    expect(within(dialog).getByLabelText('Morning note')).toHaveValue(
      'Synthetic unsaved note',
    )
    fireEvent.click(within(dialog).getByRole('button', { name: 'Retry' }))
    await waitFor(() =>
      expect(within(dialog).getByRole('status')).toHaveTextContent(
        'Applied in memory only',
      ),
    )
  })

  it('keeps periods independent, enforces mutual exclusion and preserves notes when reopened', async () => {
    render(
      <ObservationProvider>
        <TagConfigurationProvider>
          <CalendarPage />
        </TagConfigurationProvider>
      </ObservationProvider>,
    )
    const dialog = await openEditor()
    const morning = within(dialog).getByRole('group', { name: 'Morning' })
    const evening = within(dialog).getByRole('group', { name: 'Evening' })
    expect(
      within(morning)
        .getByText('Morning note', { selector: 'summary' })
        .closest('details'),
    ).not.toHaveAttribute('open')
    fireEvent.click(within(morning).getByRole('button', { name: 'Good' }))
    fireEvent.click(
      within(morning).getByRole('button', { name: 'C: Synthetic C' }),
    )
    fireEvent.click(
      within(morning).getByRole('button', { name: 'D: Synthetic D' }),
    )
    expect(
      within(morning).getByRole('button', { name: 'Good' }),
    ).toHaveAttribute('aria-pressed', 'false')
    expect(
      within(morning).getByRole('button', { name: 'C: Synthetic C' }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(
      within(morning).getByRole('button', { name: 'D: Synthetic D' }),
    ).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(within(evening).getByRole('button', { name: 'Good' }))
    fireEvent.click(
      within(morning).getByText('Morning note', { selector: 'summary' }),
    )
    const note = within(morning).getByLabelText('Morning note')
    fireEvent.change(note, {
      target: { value: 'Synthetic period-specific note' },
    })
    fireEvent.click(within(morning).getByRole('button', { name: 'Good' }))
    expect(
      within(morning).getByRole('button', { name: 'C: Synthetic C' }),
    ).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Close editor' }),
    )
    const reopened = await openEditor()
    expect(within(reopened).getByLabelText('Morning note')).toHaveValue(
      'Synthetic period-specific note',
    )
    expect(
      within(reopened).getByLabelText('Morning note').closest('details'),
    ).toHaveAttribute('open')
    expect(within(reopened).getByLabelText('Evening note')).toHaveValue('')
    fireEvent.click(
      within(reopened).getByRole('button', { name: 'Clear morning' }),
    )
    expect(within(reopened).getByLabelText('Morning note')).toHaveValue('')
    expect(
      within(
        within(reopened).getByRole('group', { name: 'Evening' }),
      ).getByRole('button', { name: 'Good' }),
    ).toHaveAttribute('aria-pressed', 'true')
    await waitFor(() =>
      expect(within(reopened).getByRole('status')).toHaveTextContent(
        'Applied in memory only',
      ),
    )
  })

  it('requires day-delete confirmation and allows cancellation', async () => {
    render(
      <ObservationProvider>
        <TagConfigurationProvider>
          <CalendarPage />
        </TagConfigurationProvider>
      </ObservationProvider>,
    )
    const dialog = await openEditor()
    fireEvent.click(within(dialog).getAllByRole('button', { name: 'Good' })[0])
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete day' }))
    const confirmation = screen.getByRole('alertdialog', {
      name: 'Delete this day?',
    })
    expect(
      within(confirmation).getByRole('button', { name: 'Keep day' }),
    ).toHaveFocus()
    fireEvent.click(
      within(confirmation).getByRole('button', { name: 'Keep day' }),
    )
    expect(
      within(dialog).getAllByRole('button', { name: 'Good' })[0],
    ).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete day' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm delete day' }))
    expect(
      within(dialog).getByRole('button', { name: 'Delete day' }),
    ).toBeDisabled()
    expect(
      within(dialog).getAllByRole('button', { name: 'Good' })[0],
    ).toHaveAttribute('aria-pressed', 'false')
  })
})
