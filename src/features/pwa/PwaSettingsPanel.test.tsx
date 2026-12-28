import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PwaProvider } from '../../app/PwaProvider'
import {
  createTestUpdateManager,
  FakeServiceWorker,
  FakeServiceWorkerContainer,
  waitForRegistration,
} from '../../test/pwa-fakes'
import PwaSettingsPanel from './PwaSettingsPanel'

describe('PWA settings panel', () => {
  it('shows offline support, checks for updates and reopens the installation guide', async () => {
    const { manager, container } = createTestUpdateManager(
      new FakeServiceWorkerContainer(),
    )
    render(
      <PwaProvider manager={manager}>
        <PwaSettingsPanel />
      </PwaProvider>,
    )
    await waitForRegistration(container)
    expect(await screen.findByText('Ready')).toBeInTheDocument()
    expect(
      screen.getByText(/personal data stays in encrypted/),
    ).toBeInTheDocument()
    expect(screen.getByText('Online')).toBeInTheDocument()

    const check = screen.getByRole('button', { name: 'Check for updates' })
    expect(check).toBeEnabled()
    fireEvent.click(check)
    expect(
      await screen.findByText('Update check finished.'),
    ).toBeInTheDocument()
    expect(container.registration.update).toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Installation guide' }))
    expect(
      screen.getByRole('heading', { name: 'Install Beagle on your phone' }),
    ).toBeInTheDocument()
    fireEvent.click(
      screen.getByRole('button', { name: 'Hide installation guide' }),
    )
    expect(
      screen.queryByRole('heading', { name: 'Install Beagle on your phone' }),
    ).not.toBeInTheDocument()
  })

  it('offers update activation when a new service worker is waiting', async () => {
    const { manager, container, reload } = createTestUpdateManager(
      new FakeServiceWorkerContainer(),
    )
    render(
      <PwaProvider manager={manager}>
        <PwaSettingsPanel />
      </PwaProvider>,
    )
    await waitForRegistration(container)
    const waiting = new FakeServiceWorker()
    waiting.state = 'installed'
    container.registration.installing = waiting
    container.registration.waiting = waiting
    container.registration.emitUpdateFound()
    act(() => waiting.setState('installed'))

    expect(await screen.findByText('Update ready')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Restart to update' }))
    await waitFor(() =>
      expect(waiting.messages).toEqual([{ type: 'SKIP_WAITING' }]),
    )
    act(() => container.emitControllerChange())
    expect(reload).toHaveBeenCalledTimes(1)
  })
})
