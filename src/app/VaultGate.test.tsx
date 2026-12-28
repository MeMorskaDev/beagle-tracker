import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import VaultGate from './VaultGate'
import type { VaultService } from '../services/security/vault-service'
import {
  UnsupportedVaultVersionError,
  VaultStorageError,
} from '../services/storage/errors'

function renderGate(inspect: ReturnType<typeof vi.fn>) {
  return render(
    <VaultGate
      service={{ inspect } as unknown as VaultService}
      coordinator={{ acquire: vi.fn() }}
    />,
  )
}

describe('VaultGate storage errors', () => {
  it('reports unavailable storage and allows retrying without offering a reset or setup', async () => {
    const inspect = vi
      .fn()
      .mockRejectedValueOnce(new VaultStorageError('unavailable'))
      .mockResolvedValueOnce('initialized')
    renderGate(inspect)

    expect(
      await screen.findByRole('heading', {
        name: 'Encrypted storage unavailable',
      }),
    ).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Existing data has not been reset.',
    )
    expect(
      screen.queryByRole('heading', { name: 'Set up your PIN' }),
    ).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Check again' }))
    expect(
      await screen.findByRole('heading', { name: 'Unlock Beagle' }),
    ).toBeInTheDocument()
    expect(inspect).toHaveBeenCalledTimes(2)
  })

  it('reports an unsupported vault version without resetting data', async () => {
    const inspect = vi
      .fn()
      .mockRejectedValueOnce(new UnsupportedVaultVersionError())
    renderGate(inspect)

    expect(
      await screen.findByRole('heading', {
        name: 'Encrypted storage unavailable',
      }),
    ).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('unsupported version')
    expect(screen.getByRole('alert')).toHaveTextContent('do not reset storage')
    expect(
      screen.queryByRole('heading', { name: 'Set up your PIN' }),
    ).not.toBeInTheDocument()
  })
})
