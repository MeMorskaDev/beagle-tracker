import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { PwaProvider } from '../../app/PwaProvider'
import {
  createTestUpdateManager,
  FakeServiceWorkerContainer,
} from '../../test/pwa-fakes'
import InstallGuide from './InstallGuide'

function renderGuide(
  props: { firstVisit?: boolean; onDismiss?: () => void } = {},
) {
  const { manager } = createTestUpdateManager(new FakeServiceWorkerContainer())
  return render(
    <PwaProvider manager={manager}>
      <InstallGuide {...props} />
    </PwaProvider>,
  )
}

describe('installation guide', () => {
  it('explains installation, offline use and PIN recovery and can be dismissed', () => {
    const onDismiss = vi.fn()
    renderGuide({ firstVisit: true, onDismiss })
    expect(
      screen.getByRole('heading', { name: 'Install Beagle on your phone' }),
    ).toBeInTheDocument()
    expect(screen.getAllByText(/Add to Home screen/).length).toBeGreaterThan(0)
    expect(
      screen.getByText(/works offline after its first successful load/),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/six-digit PIN and save the recovery key/),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it('uses the captured install prompt only after the install button is clicked', async () => {
    renderGuide()
    const prompt = vi.fn(async () => {})
    const event = new Event('beforeinstallprompt', { cancelable: true })
    Object.assign(event, {
      prompt,
      userChoice: Promise.resolve({ outcome: 'accepted', platform: 'android' }),
    })
    window.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
    const install = await screen.findByRole('button', { name: 'Install app' })
    expect(prompt).not.toHaveBeenCalled()
    fireEvent.click(install)
    expect(
      await screen.findByText(/Install accepted\. Launch Beagle/),
    ).toBeInTheDocument()
    expect(prompt).toHaveBeenCalledTimes(1)
  })
})
