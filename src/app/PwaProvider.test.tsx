import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useEffect } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import UpdateNotice from '../features/pwa/UpdateNotice'
import {
  ObservationStore,
  type ObservationRepository,
} from '../services/observation-store'
import {
  createTestUpdateManager,
  FakeServiceWorker,
  FakeServiceWorkerContainer,
  waitForRegistration,
} from '../test/pwa-fakes'
import { PwaProvider, usePwa } from './PwaProvider'

function Harness({ store }: { store?: ObservationStore }) {
  const { setActiveEdit, registerObservationStore } = usePwa()
  useEffect(() => {
    if (!store) return
    return registerObservationStore(store)
  }, [store, registerObservationStore])
  return (
    <>
      <button type="button" onClick={() => setActiveEdit(true)}>
        Start edit
      </button>
      <button type="button" onClick={() => setActiveEdit(false)}>
        End edit
      </button>
      <UpdateNotice />
    </>
  )
}

async function showWaitingUpdate(container: FakeServiceWorkerContainer) {
  const waiting = new FakeServiceWorker()
  waiting.state = 'installed'
  container.registration.installing = waiting
  container.registration.waiting = waiting
  container.registration.emitUpdateFound()
  await act(async () => {
    waiting.setState('installed')
  })
  return waiting
}

describe('PWA provider update safety', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('blocks update activation while a day editor is active and allows it after the edit closes', async () => {
    const { manager, container, reload } = createTestUpdateManager(
      new FakeServiceWorkerContainer(),
    )
    render(
      <PwaProvider manager={manager}>
        <Harness />
      </PwaProvider>,
    )
    await waitForRegistration(container)
    const waiting = await showWaitingUpdate(container)
    expect(
      await screen.findByText('A new version of Beagle is ready.'),
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Start edit' }))
    fireEvent.click(screen.getByRole('button', { name: 'Restart to update' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Finish or close the open day editor',
    )
    expect(waiting.messages).toEqual([])
    expect(reload).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'End edit' }))
    fireEvent.click(screen.getByRole('button', { name: 'Restart to update' }))
    await waitFor(() =>
      expect(waiting.messages).toEqual([{ type: 'SKIP_WAITING' }]),
    )
    act(() => container.emitControllerChange())
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('waits for pending encrypted writes before activating an update', async () => {
    let resolveWrite!: () => void
    const pending = new Promise<void>((resolve) => {
      resolveWrite = resolve
    })
    const repository: ObservationRepository = {
      replaceAll: vi.fn(() => pending),
    }
    const store = new ObservationStore(repository, [], 'encrypted')
    const { manager, container } = createTestUpdateManager(
      new FakeServiceWorkerContainer(),
    )
    render(
      <PwaProvider manager={manager}>
        <Harness store={store} />
      </PwaProvider>,
    )
    await waitForRegistration(container)
    const waiting = await showWaitingUpdate(container)
    act(() => store.edit('2026-12-15', 'morning', { kind: 'good' }))
    expect(store.getSnapshot().saveState).toBe('saving')

    fireEvent.click(screen.getByRole('button', { name: 'Restart to update' }))
    expect(
      await screen.findByRole('button', { name: 'Preparing update…' }),
    ).toBeDisabled()
    expect(waiting.messages).toEqual([])

    await act(async () => {
      resolveWrite()
      await pending
    })
    await waitFor(() =>
      expect(waiting.messages).toEqual([{ type: 'SKIP_WAITING' }]),
    )
    expect(store.getSnapshot().saveState).toBe('saved')
  })

  it('does not activate an update over an unsaved write error', async () => {
    const repository: ObservationRepository = {
      replaceAll: vi.fn(async () => {
        throw new Error('Synthetic write failure')
      }),
    }
    const store = new ObservationStore(repository, [], 'encrypted')
    const { manager, container } = createTestUpdateManager(
      new FakeServiceWorkerContainer(),
    )
    render(
      <PwaProvider manager={manager}>
        <Harness store={store} />
      </PwaProvider>,
    )
    await waitForRegistration(container)
    const waiting = await showWaitingUpdate(container)
    act(() => store.edit('2026-12-15', 'morning', { kind: 'good' }))
    await waitFor(() => expect(store.getSnapshot().saveState).toBe('error'))

    fireEvent.click(screen.getByRole('button', { name: 'Restart to update' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Resolve the save error',
    )
    expect(waiting.messages).toEqual([])
  })
})
