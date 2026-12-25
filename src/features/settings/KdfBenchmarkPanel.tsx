import { useEffect, useRef, useState } from 'react'
import { PLATFORM_TARGET } from '../../config/platform-target'
import {
  formatKdfBenchmarkReport,
  KDF_BENCHMARK_ITERATIONS,
  KDF_BENCHMARK_RUNS,
  KdfBenchmarkError,
  runKdfBenchmark,
  type BenchmarkProgress,
  type KdfBenchmarkResult,
} from '../../services/security/kdf-benchmark'

type BenchmarkState =
  | { status: 'idle' }
  | { status: 'running'; progress: BenchmarkProgress; stopping: boolean }
  | { status: 'complete'; result: KdfBenchmarkResult }
  | { status: 'error'; message: string }

export default function KdfBenchmarkPanel() {
  const [state, setState] = useState<BenchmarkState>({ status: 'idle' })
  const active = useRef<AbortController | null>(null)
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    const stopIfHidden = () => {
      if (document.visibilityState !== 'visible') active.current?.abort()
    }
    const stop = () => active.current?.abort()
    document.addEventListener('visibilitychange', stopIfHidden)
    window.addEventListener('pagehide', stop)
    return () => {
      mounted.current = false
      active.current?.abort()
      document.removeEventListener('visibilitychange', stopIfHidden)
      window.removeEventListener('pagehide', stop)
    }
  }, [])

  async function run() {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    setState({
      status: 'running',
      progress: { completed: 0, total: KDF_BENCHMARK_RUNS + 1 },
      stopping: false,
    })
    try {
      const result = await runKdfBenchmark({
        signal: controller.signal,
        onProgress: (progress) => {
          if (mounted.current && !controller.signal.aborted)
            setState({ status: 'running', progress, stopping: false })
        },
      })
      if (mounted.current && !controller.signal.aborted)
        setState({ status: 'complete', result })
      else if (mounted.current)
        setState({
          status: 'error',
          message: new KdfBenchmarkError('interrupted').message,
        })
    } catch (error) {
      if (mounted.current)
        setState({
          status: 'error',
          message:
            error instanceof KdfBenchmarkError
              ? error.message
              : new KdfBenchmarkError('failed').message,
        })
    } finally {
      active.current = null
    }
  }

  return (
    <fieldset className="settings-group kdf-benchmark">
      <legend>PIN KDF benchmark</legend>
      <p>
        Compatibility target: <strong>{PLATFORM_TARGET.label}</strong>.
      </p>
      <p className="settings-help">
        Run on the physical target phone using HTTPS. Uses public synthetic
        input, not your PIN. One warm-up and {KDF_BENCHMARK_RUNS} measured
        PBKDF2-HMAC-SHA-256 derivations at{' '}
        {KDF_BENCHMARK_ITERATIONS.toLocaleString()} iterations. Keep this tab in
        the foreground; this may take several seconds.
      </p>
      <p className="settings-help">
        This is a local latency sample only. Running it does not change your
        credentials or approve different KDF parameters for another device. A
        six-digit PIN is not a strong secret by itself.
      </p>
      <div className="setting-options">
        <button
          type="button"
          className="today-button"
          disabled={state.status === 'running'}
          onClick={run}
        >
          Run local KDF benchmark
        </button>
        {state.status === 'running' && (
          <button
            type="button"
            className="today-button"
            disabled={state.stopping}
            onClick={() => {
              active.current?.abort()
              setState({ ...state, stopping: true })
            }}
          >
            Stop benchmark
          </button>
        )}
      </div>
      <p role="status" aria-atomic="true">
        {state.status === 'running'
          ? state.stopping
            ? 'Stopping after the current native operation…'
            : `Derivations completed: ${state.progress.completed} of ${state.progress.total} (includes warm-up).`
          : state.status === 'complete'
            ? 'Benchmark complete. No security settings were changed.'
            : ''}
      </p>
      {state.status === 'error' && <p role="alert">{state.message}</p>}
      {state.status === 'complete' && (
        <>
          <dl className="storage-estimate">
            <div>
              <dt>Minimum</dt>
              <dd>{state.result.minimumMs.toFixed(1)} ms</dd>
            </div>
            <div>
              <dt>Median</dt>
              <dd>{state.result.medianMs.toFixed(1)} ms</dd>
            </div>
            <div>
              <dt>Maximum</dt>
              <dd>{state.result.maximumMs.toFixed(1)} ms</dd>
            </div>
          </dl>
          <label htmlFor="kdf-benchmark-report">
            Benchmark report (select to copy)
          </label>
          <textarea
            id="kdf-benchmark-report"
            className="benchmark-report"
            rows={9}
            readOnly
            value={formatKdfBenchmarkReport(state.result, navigator.userAgent)}
          />
          <p className="settings-help">
            Report stays in memory only and is not sent anywhere. If sharing it
            for review, also provide the device model, Android version and full
            Chrome version from About Chrome. Browser-reported identification
            alone does not verify the target device. Repeat the run to check
            timing consistency.
          </p>
        </>
      )}
    </fieldset>
  )
}
