import { describe, expect, it, vi } from 'vitest'
import {
  formatKdfBenchmarkReport,
  KDF_BENCHMARK_ITERATIONS,
  KdfBenchmarkError,
  runKdfBenchmark,
  type BenchmarkRuntime,
} from './kdf-benchmark'

function runtime() {
  const importKey = vi.fn().mockResolvedValue({})
  const deriveKey = vi.fn().mockResolvedValue({})
  const randomBytes = vi.fn((length: number) => new Uint8Array(length).fill(7))
  const now = vi
    .fn()
    .mockReturnValueOnce(100)
    .mockReturnValueOnce(113)
    .mockReturnValueOnce(200)
    .mockReturnValueOnce(220)
    .mockReturnValueOnce(300)
    .mockReturnValueOnce(307)
  const foreground = vi.fn(() => true)
  const value: BenchmarkRuntime = {
    subtle: { importKey, deriveKey } as unknown as SubtleCrypto,
    randomBytes,
    now,
    foreground,
  }
  return { value, importKey, deriveKey, randomBytes, now, foreground }
}

describe('local KDF usability benchmark', () => {
  it('uses fixed synthetic input, one warm-up and three serial measured derivations', async () => {
    const mock = runtime()
    let imported: Uint8Array | undefined
    mock.importKey.mockImplementation(
      async (_format: string, input: Uint8Array) => {
        imported = input.slice()
        return {}
      },
    )
    const onProgress = vi.fn()
    const result = await runKdfBenchmark({ runtime: mock.value, onProgress })
    expect(new TextDecoder().decode(imported)).toBe('000000')
    expect(mock.importKey).toHaveBeenCalledWith(
      'raw',
      expect.anything(),
      'PBKDF2',
      false,
      ['deriveKey'],
    )
    expect(mock.deriveKey).toHaveBeenCalledTimes(4)
    expect(mock.now).toHaveBeenCalledTimes(6)
    expect(mock.randomBytes).toHaveBeenCalledTimes(4)
    expect(mock.randomBytes).toHaveBeenCalledWith(16)
    expect(mock.deriveKey).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'PBKDF2',
        hash: 'SHA-256',
        iterations: KDF_BENCHMARK_ITERATIONS,
      }),
      expect.anything(),
      { name: 'AES-GCM', length: 256 },
      false,
      ['wrapKey', 'unwrapKey'],
    )
    expect(result).toMatchObject({
      samplesMs: [13, 20, 7],
      minimumMs: 7,
      medianMs: 13,
      maximumMs: 20,
      warmupRuns: 1,
    })
    expect(
      onProgress.mock.calls.map(([progress]) => progress.completed),
    ).toEqual([0, 1, 2, 3, 4])
    // Best-effort buffer cleanup does not imply guaranteed JS heap erasure.
    expect([...mock.importKey.mock.calls[0][1]]).toEqual([0, 0, 0, 0, 0, 0])
    for (const salt of mock.randomBytes.mock.results)
      expect([...salt.value]).toEqual(new Array(16).fill(0))
  })

  it('does not fabricate target-device certification or policy approval in reports', async () => {
    const result = await runKdfBenchmark({ runtime: runtime().value })
    const report = JSON.parse(
      formatKdfBenchmarkReport(result, 'Synthetic desktop browser'),
    )
    expect(report).toMatchObject({
      compatibilityTarget: 'Android 13 / Chrome 159',
      targetHardwareVerified: false,
      browserReportedUserAgent: 'Synthetic desktop browser',
    })
    expect(report.purpose).toContain('not production policy approval')
    expect(Object.keys(report)).not.toContain('key')
    expect(Object.keys(result)).not.toContain('key')
  })

  it('refuses unsupported Web Crypto and background runs', async () => {
    const mock = runtime()
    await expect(
      runKdfBenchmark({ runtime: { ...mock.value, subtle: undefined } }),
    ).rejects.toMatchObject({ reason: 'unavailable' })
    mock.foreground.mockReturnValue(false)
    await expect(
      runKdfBenchmark({ runtime: mock.value }),
    ).rejects.toMatchObject({ reason: 'interrupted' })
    expect(mock.importKey).not.toHaveBeenCalled()
  })

  it('waits for an in-flight native operation, disallows concurrent runs and discards interrupted samples', async () => {
    const mock = runtime()
    let resolve!: () => void
    const pending = new Promise<void>((done) => {
      resolve = done
    })
    mock.deriveKey.mockReturnValueOnce(pending)
    const controller = new AbortController()
    const run = runKdfBenchmark({
      runtime: mock.value,
      signal: controller.signal,
    })
    await vi.waitFor(() => expect(mock.deriveKey).toHaveBeenCalledTimes(1))
    await expect(
      runKdfBenchmark({ runtime: runtime().value }),
    ).rejects.toMatchObject({ reason: 'busy' })
    controller.abort()
    resolve()
    await expect(run).rejects.toMatchObject({ reason: 'interrupted' })
    expect(mock.deriveKey).toHaveBeenCalledTimes(1)
    await expect(
      runKdfBenchmark({ runtime: runtime().value }),
    ).resolves.toHaveProperty('medianMs', 13)
  })

  it('invalidates results if the page backgrounds during native derivation', async () => {
    const mock = runtime()
    mock.deriveKey.mockImplementationOnce(async () => {
      mock.foreground.mockReturnValue(false)
      return {}
    })
    await expect(
      runKdfBenchmark({ runtime: mock.value }),
    ).rejects.toMatchObject({ reason: 'interrupted' })
    expect(mock.deriveKey).toHaveBeenCalledTimes(1)
  })

  it('normalizes native errors without exposing details and permits a later retry', async () => {
    const mock = runtime()
    mock.deriveKey.mockRejectedValueOnce(
      new Error('Synthetic implementation detail'),
    )
    await expect(
      runKdfBenchmark({ runtime: mock.value }),
    ).rejects.toMatchObject({ name: 'KdfBenchmarkError', reason: 'failed' })
    await expect(
      runKdfBenchmark({ runtime: runtime().value }),
    ).resolves.toHaveProperty('samplesMs')
  })

  it('rejects invalid timer readings instead of publishing invalid measurements', async () => {
    const mock = runtime()
    mock.now.mockReset().mockReturnValueOnce(100).mockReturnValueOnce(99)
    await expect(
      runKdfBenchmark({ runtime: mock.value }),
    ).rejects.toBeInstanceOf(KdfBenchmarkError)
  })
})
