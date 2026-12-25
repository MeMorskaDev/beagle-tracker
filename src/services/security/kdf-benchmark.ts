import { PLATFORM_TARGET } from '../../config/platform-target'
import { PBKDF2_ITERATIONS } from './credentials'

// Local measurement workload; production credentials share these reviewed PBKDF2 parameters.
// OWASP Password Storage Cheat Sheet, PBKDF2 section, consulted 2026-12-23.
export const KDF_BENCHMARK_ITERATIONS = PBKDF2_ITERATIONS
export const KDF_BENCHMARK_RUNS = 3
export const KDF_BENCHMARK_SOURCE =
  'https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#pbkdf2'

export interface KdfBenchmarkResult {
  formatVersion: 1
  algorithm: 'PBKDF2'
  hash: 'SHA-256'
  derivedKey: 'AES-256-GCM'
  iterations: number
  warmupRuns: 1
  samplesMs: number[]
  minimumMs: number
  medianMs: number
  maximumMs: number
  measuredAt: string
}

export interface BenchmarkProgress {
  completed: number
  total: number
}

export interface BenchmarkRuntime {
  subtle?: Pick<SubtleCrypto, 'importKey' | 'deriveKey'>
  randomBytes: (length: number) => Uint8Array<ArrayBuffer>
  now: () => number
  foreground: () => boolean
}

export class KdfBenchmarkError extends Error {
  constructor(
    readonly reason: 'unavailable' | 'interrupted' | 'busy' | 'failed',
  ) {
    super(
      reason === 'unavailable'
        ? 'Web Crypto is unavailable. Open Beagle using HTTPS or localhost.'
        : reason === 'interrupted'
          ? 'Benchmark stopped. Keep this tab in the foreground and run again; no partial report was retained.'
          : reason === 'busy'
            ? 'A benchmark is still finishing. Wait before starting another.'
            : 'The benchmark failed. No credential settings or stored observations were changed.',
    )
    this.name = 'KdfBenchmarkError'
  }
}

let running = false

function browserRuntime(): BenchmarkRuntime {
  return {
    subtle:
      globalThis.isSecureContext === false
        ? undefined
        : globalThis.crypto?.subtle,
    randomBytes: (length) => crypto.getRandomValues(new Uint8Array(length)),
    now: () => performance.now(),
    foreground: () =>
      typeof document === 'undefined' || document.visibilityState === 'visible',
  }
}

/** Measures native derivation latency only; never chooses/lowers credential policy. */
export async function runKdfBenchmark({
  signal,
  onProgress,
  runtime = browserRuntime(),
}: {
  signal?: AbortSignal
  onProgress?: (progress: BenchmarkProgress) => void
  runtime?: BenchmarkRuntime
} = {}): Promise<KdfBenchmarkResult> {
  if (running) throw new KdfBenchmarkError('busy')
  if (!runtime.subtle) throw new KdfBenchmarkError('unavailable')
  running = true
  function checkActive() {
    if (signal?.aborted || !runtime.foreground())
      throw new KdfBenchmarkError('interrupted')
  }
  try {
    checkActive()
    // Fixed, public synthetic input, not a user credential. No PIN is requested.
    const input = new TextEncoder().encode('000000')
    let material: CryptoKey
    try {
      material = await runtime.subtle.importKey('raw', input, 'PBKDF2', false, [
        'deriveKey',
      ])
    } finally {
      input.fill(0)
    }
    const samplesMs: number[] = []
    const total = KDF_BENCHMARK_RUNS + 1
    onProgress?.({ completed: 0, total })
    for (let index = 0; index < total; index++) {
      checkActive()
      const salt = runtime.randomBytes(16)
      try {
        const start = index ? runtime.now() : 0
        // Derived keys are non-exportable, unused and never returned or stored.
        await runtime.subtle.deriveKey(
          {
            name: 'PBKDF2',
            hash: 'SHA-256',
            salt,
            iterations: KDF_BENCHMARK_ITERATIONS,
          },
          material,
          { name: 'AES-GCM', length: 256 },
          false,
          ['wrapKey', 'unwrapKey'],
        )
        const duration = index ? runtime.now() - start : 0
        checkActive()
        if (index) {
          if (!Number.isFinite(duration) || duration < 0)
            throw new KdfBenchmarkError('failed')
          samplesMs.push(duration)
        }
      } finally {
        salt.fill(0)
      }
      onProgress?.({ completed: index + 1, total })
    }
    checkActive()
    const sorted = [...samplesMs].sort((a, b) => a - b)
    return {
      formatVersion: 1,
      algorithm: 'PBKDF2',
      hash: 'SHA-256',
      derivedKey: 'AES-256-GCM',
      iterations: KDF_BENCHMARK_ITERATIONS,
      warmupRuns: 1,
      samplesMs,
      minimumMs: sorted[0],
      medianMs: sorted[1],
      maximumMs: sorted[2],
      measuredAt: new Date().toISOString(),
    }
  } catch (error) {
    if (error instanceof KdfBenchmarkError) throw error
    throw new KdfBenchmarkError('failed')
  } finally {
    running = false
  }
}

export function formatKdfBenchmarkReport(
  result: KdfBenchmarkResult,
  userAgent: string,
): string {
  return JSON.stringify(
    {
      purpose:
        'Local derivation latency measurement only — not production policy approval',
      compatibilityTarget: PLATFORM_TARGET.label,
      targetHardwareVerified: false,
      browserReportedUserAgent: userAgent,
      identificationNote:
        'User-agent reduction may hide the actual OS/browser version. Supply the physical device model, Android version and full Chrome version separately.',
      input: 'Public synthetic six-digit fixture; no user credential',
      measurementScope: 'Native deriveKey only; not full setup/unlock latency',
      guidance: KDF_BENCHMARK_SOURCE,
      result,
    },
    null,
    2,
  )
}
