import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BackupStatusProvider } from '../../app/BackupStatusProvider'
import StorageHealthPanel from './StorageHealthPanel'

function renderPanel() {
  return render(
    <BackupStatusProvider>
      <StorageHealthPanel />
    </BackupStatusProvider>,
  )
}

function storageApi(value: unknown) {
  vi.stubGlobal('navigator', { storage: value })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('storage health settings', () => {
  it('requests permission only on click and explicitly distinguishes it from saving', async () => {
    let granted = false
    const persist = vi.fn(async () => {
      granted = true
      return true
    })
    storageApi({
      persisted: async () => granted,
      persist,
      estimate: async () => ({ usage: 1048576, quota: 10485760 }),
    })
    renderPanel()
    expect(await screen.findByText('Best effort')).toBeInTheDocument()
    expect(screen.getByText('1 MB')).toBeInTheDocument()
    expect(persist).not.toHaveBeenCalled()
    fireEvent.click(
      screen.getByRole('button', { name: 'Request persistent storage' }),
    )
    expect(await screen.findByText('Persistent')).toBeInTheDocument()
    expect(screen.getByText(/permission granted/)).toHaveTextContent(
      'does not prevent manual clearing',
    )
    expect(
      screen.getByRole('button', { name: 'Request persistent storage' }),
    ).toBeDisabled()
  })

  it('shows denied permission rather than implying persistence', async () => {
    storageApi({ persisted: async () => false, persist: async () => false })
    renderPanel()
    await screen.findByText('Best effort')
    fireEvent.click(
      screen.getByRole('button', { name: 'Request persistent storage' }),
    )
    expect(await screen.findByText(/did not grant/)).toBeInTheDocument()
    expect(screen.getByText('Best effort')).toBeInTheDocument()
  })

  it('warns when persistent storage is granted but usage is near quota, and reports healthy otherwise', async () => {
    storageApi({
      persisted: async () => true,
      persist: async () => true,
      estimate: async () => ({ usage: 90, quota: 100 }),
    })
    const { unmount } = renderPanel()
    expect(
      await screen.findByText(/above 85% of the available/),
    ).toBeInTheDocument()
    expect(screen.getByText('Warning')).toBeInTheDocument()
    unmount()

    storageApi({
      persisted: async () => true,
      persist: async () => true,
      estimate: async () => ({ usage: 10, quota: 100 }),
    })
    renderPanel()
    expect(await screen.findByText('Healthy')).toBeInTheDocument()
    expect(screen.getByText(/within the normal range/)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Request persistent storage' }),
    ).toBeDisabled()
  })

  it('handles unavailable APIs and errors without resetting data', async () => {
    storageApi(undefined)
    const { unmount } = renderPanel()
    await screen.findByText('Persistence API unavailable')
    fireEvent.click(
      screen.getByRole('button', { name: 'Request persistent storage' }),
    )
    expect(
      await screen.findByText(/does not support persistent/),
    ).toBeInTheDocument()
    unmount()
    storageApi({
      persisted: async () => {
        throw new Error('Synthetic storage error')
      },
    })
    renderPanel()
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'has not been reset',
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Request persistent storage' }),
    )
    await waitFor(() =>
      expect(
        screen.getByText(/permission or status could not be checked/),
      ).toBeInTheDocument(),
    )
  })
})
