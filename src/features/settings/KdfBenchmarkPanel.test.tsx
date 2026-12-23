import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import KdfBenchmarkPanel from './KdfBenchmarkPanel'
import {
  KdfBenchmarkError,
  runKdfBenchmark,
  type BenchmarkProgress,
  type KdfBenchmarkResult,
} from '../../services/security/kdf-benchmark'

vi.mock('../../services/security/kdf-benchmark', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('../../services/security/kdf-benchmark')
  >()),
  runKdfBenchmark: vi.fn(),
}))

const result: KdfBenchmarkResult = {
  formatVersion: 1,
  algorithm: 'PBKDF2',
  hash: 'SHA-256',
  derivedKey: 'AES-256-GCM',
  iterations: 600000,
  warmupRuns: 1,
  samplesMs: [10, 20, 15],
  minimumMs: 10,
  medianMs: 15,
  maximumMs: 20,
  measuredAt: '2026-12-23T12:00:00.000Z',
}

beforeEach(() => {
  vi.mocked(runKdfBenchmark).mockReset()
})

describe('KDF benchmark settings', () => {
  it('runs only on request and presents an in-memory, explicitly unverified report', async () => {
    let finish!: (value: KdfBenchmarkResult) => void
    let progress: ((value: BenchmarkProgress) => void) | undefined
    vi.mocked(runKdfBenchmark).mockImplementation((options) => {
      progress = options?.onProgress
      return new Promise((resolve) => {
        finish = resolve
      })
    })
    render(<KdfBenchmarkPanel />)
    expect(screen.getByText('Android 13 / Chrome 159')).toBeInTheDocument()
    expect(runKdfBenchmark).not.toHaveBeenCalled()
    fireEvent.click(
      screen.getByRole('button', { name: 'Run local KDF benchmark' }),
    )
    expect(
      screen.getByRole('button', { name: 'Run local KDF benchmark' }),
    ).toBeDisabled()
    expect(
      screen.queryByLabelText('Benchmark report (select to copy)'),
    ).not.toBeInTheDocument()
    progress?.({ completed: 1, total: 4 })
    finish(result)
    await screen.findByLabelText('Benchmark report (select to copy)')
    expect(screen.getByRole('status')).toHaveTextContent(
      'No security settings were changed',
    )
    expect(screen.getByText('15.0 ms')).toBeInTheDocument()
    expect(
      screen.getByLabelText<HTMLTextAreaElement>(
        'Benchmark report (select to copy)',
      ).value,
    ).toContain('"targetHardwareVerified": false')
    expect(localStorage.length).toBe(0)
  })

  it('handles missing Web Crypto without claiming success', async () => {
    vi.mocked(runKdfBenchmark).mockRejectedValueOnce(
      new KdfBenchmarkError('unavailable'),
    )
    render(<KdfBenchmarkPanel />)
    fireEvent.click(
      screen.getByRole('button', { name: 'Run local KDF benchmark' }),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'HTTPS or localhost',
    )
    expect(
      screen.queryByLabelText('Benchmark report (select to copy)'),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Run local KDF benchmark' }),
    ).toBeEnabled()
  })

  it('stops cooperatively and never shows a result from an aborted run', async () => {
    let signal: AbortSignal | undefined
    let finish!: (value: KdfBenchmarkResult) => void
    vi.mocked(runKdfBenchmark).mockImplementation((options) => {
      signal = options?.signal
      return new Promise((resolve) => {
        finish = resolve
      })
    })
    render(<KdfBenchmarkPanel />)
    fireEvent.click(
      screen.getByRole('button', { name: 'Run local KDF benchmark' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Stop benchmark' }))
    expect(signal?.aborted).toBe(true)
    expect(screen.getByRole('status')).toHaveTextContent(
      'Stopping after the current native operation',
    )
    expect(
      screen.getByRole('button', { name: 'Run local KDF benchmark' }),
    ).toBeDisabled()
    finish(result)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Benchmark stopped',
    )
    expect(
      screen.queryByLabelText('Benchmark report (select to copy)'),
    ).not.toBeInTheDocument()
  })

  it('invalidates pending work when navigating away', async () => {
    let signal: AbortSignal | undefined
    let finish!: (value: KdfBenchmarkResult) => void
    vi.mocked(runKdfBenchmark).mockImplementation((options) => {
      signal = options?.signal
      return new Promise((resolve) => {
        finish = resolve
      })
    })
    const { unmount } = render(<KdfBenchmarkPanel />)
    fireEvent.click(
      screen.getByRole('button', { name: 'Run local KDF benchmark' }),
    )
    unmount()
    expect(signal?.aborted).toBe(true)
    finish(result)
    await waitFor(() =>
      expect(screen.queryByText(/Benchmark complete/)).not.toBeInTheDocument(),
    )
  })
})
