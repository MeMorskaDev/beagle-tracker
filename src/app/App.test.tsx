import 'fake-indexeddb/auto'
import { webcrypto } from 'node:crypto'
import Dexie from 'dexie'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { SessionCoordinator } from '../services/security/session-coordinator'
import { VaultService } from '../services/security/vault-service'

vi.mock('../config/tag-config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../config/tag-config')>()
  return {
    ...actual,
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
  }
})

const names = new Set<string>()

function createCoordinator(): SessionCoordinator {
  let held = false
  return {
    acquire: async () => {
      if (held) return null
      held = true
      return {
        release: () => {
          held = false
        },
      }
    },
  }
}

function renderApp() {
  const name = `app-test-${crypto.randomUUID()}`
  names.add(name)
  return render(
    <App
      service={new VaultService({ dbName: name })}
      coordinator={createCoordinator()}
      support={{
        supported: true,
        browser: 'chrome',
        blockingReasons: [],
        notices: [],
      }}
    />,
  )
}

async function completeSetup(pin = '123456') {
  expect(
    await screen.findByRole('heading', { name: 'Set up your PIN' }),
  ).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Create PIN'), {
    target: { value: pin },
  })
  fireEvent.change(screen.getByLabelText('Confirm PIN'), {
    target: { value: pin },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  expect(
    await screen.findByRole('heading', { name: 'Save your recovery key' }),
  ).toBeInTheDocument()
  const recoveryKey = screen.getByLabelText<HTMLTextAreaElement>(
    'Recovery key (save now)',
  ).value
  fireEvent.click(
    screen.getByLabelText(/I have saved this recovery key in a safe place/i),
  )
  fireEvent.click(
    screen.getByRole('button', { name: 'Create encrypted tracker' }),
  )
  expect(
    await screen.findByRole(
      'heading',
      { level: 1, name: 'Calendar' },
      { timeout: 5000 },
    ),
  ).toBeInTheDocument()
  return recoveryKey
}

describe('application shell', () => {
  beforeEach(() => {
    vi.stubGlobal('crypto', webcrypto)
    window.history.replaceState({}, '', import.meta.env.BASE_URL)
    window.location.hash = ''
  })

  afterEach(async () => {
    cleanup()
    for (const name of names) await Dexie.delete(name)
    names.clear()
  })

  it('sets up an encrypted vault, locks, throttles a wrong PIN and unlocks', async () => {
    renderApp()
    const recoveryKey = await completeSetup()
    expect(recoveryKey).toMatch(
      /^[0-9A-HJKMNP-TV-Z]{4}(?:-[0-9A-HJKMNP-TV-Z]{4}){8}$/,
    )
    expect(screen.getByText(/^Encrypted on this device\./)).toBeInTheDocument()
    expect(
      Array.from({ length: window.localStorage.length }, (_, index) => {
        const key = window.localStorage.key(index)
        return key ? window.localStorage.getItem(key) : null
      }).some(
        (value) => value?.includes('123456') || value?.includes(recoveryKey),
      ),
    ).toBe(false)
    expect(window.sessionStorage.length).toBe(0)

    fireEvent.click(screen.getByRole('button', { name: 'Lock now' }))
    expect(
      await screen.findByRole('heading', { name: 'Unlock Beagle' }),
    ).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('PIN'), {
      target: { value: '000000' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect PIN')
    expect(
      screen.queryByRole('heading', { level: 1, name: 'Calendar' }),
    ).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('PIN'), {
      target: { value: '123456' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }))
    expect(
      await screen.findByRole(
        'heading',
        { level: 1, name: 'Calendar' },
        { timeout: 5000 },
      ),
    ).toBeInTheDocument()
  })

  it('shows the monthly calendar and persists preferences from Settings', async () => {
    renderApp()
    await completeSetup()

    expect(screen.getAllByRole('columnheader')).toHaveLength(7)
    expect(await screen.findByText('Constipation')).toBeInTheDocument()

    const monthHeading = screen.getByRole('heading', {
      level: 2,
      name: /\d{4}$/,
    })
    const currentMonth = monthHeading.textContent
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }))
    expect(monthHeading.textContent).not.toBe(currentMonth)
    fireEvent.click(screen.getByRole('button', { name: 'Today' }))
    expect(monthHeading.textContent).toBe(currentMonth)

    fireEvent.click(screen.getByRole('link', { name: 'Settings' }))
    fireEvent.click(screen.getByRole('button', { name: 'Dark' }))
    fireEvent.click(screen.getByRole('button', { name: 'Large' }))
    fireEvent.change(screen.getByLabelText('Auto-lock after inactivity'), {
      target: { value: '10' },
    })

    await waitFor(() => {
      expect(document.documentElement).toHaveClass('dark')
      expect(document.documentElement).toHaveAttribute(
        'data-text-size',
        'large',
      )
    })
    expect(window.localStorage.getItem('beagle-theme')).toBe('dark')
    expect(window.localStorage.getItem('beagle-text-size')).toBe('large')
    expect(window.localStorage.getItem('beagle-auto-lock-minutes')).toBe('10')
  })

  it('customizes symptom tags in Settings, stores them encrypted and reuses them after unlock', async () => {
    renderApp()
    await completeSetup()
    await screen.findByText('Constipation')

    fireEvent.click(screen.getByRole('link', { name: 'Settings' }))
    fireEvent.click(screen.getByText('Symptoms and tags'))
    fireEvent.click(screen.getByRole('button', { name: 'Add tag' }))
    fireEvent.change(screen.getByLabelText('Code'), {
      target: { value: 'F' },
    })
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'Fatigue' },
    })
    fireEvent.change(screen.getByLabelText('Hex colour'), {
      target: { value: '#336699' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Create tag' }))
    expect(
      await screen.findByText(/Fatigue added to encrypted storage/),
    ).toBeInTheDocument()

    fireEvent.click(screen.getByRole('link', { name: 'Calendar' }))
    expect(await screen.findByText('Fatigue')).toBeInTheDocument()
    expect(
      Array.from({ length: window.localStorage.length }, (_, index) => {
        const key = window.localStorage.key(index)
        return key ? window.localStorage.getItem(key) : null
      }).some((value) => value?.includes('Fatigue')),
    ).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: 'Lock now' }))
    await screen.findByRole('heading', { name: 'Unlock Beagle' })
    fireEvent.change(screen.getByLabelText('PIN'), {
      target: { value: '123456' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }))
    await screen.findByRole(
      'heading',
      { level: 1, name: 'Calendar' },
      { timeout: 5000 },
    )
    expect(await screen.findByText('Fatigue')).toBeInTheDocument()
  }, 15_000)
})
