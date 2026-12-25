import { useEffect, useState, type FormEvent } from 'react'
import {
  PIN_PATTERN,
  isRecoveryKeyFormatError,
} from '../../services/security/credentials'
import {
  InvalidPinError,
  RetryThrottleError,
} from '../../services/security/errors'
import { normalizeRecoveryKey } from '../../services/security/recovery-key'

function errorDetails(error: unknown): {
  message: string
  retryUntil?: number
} {
  const now = Date.now()
  if (error instanceof RetryThrottleError) {
    return { message: error.message, retryUntil: now + error.retryAfterMs }
  }
  if (error instanceof InvalidPinError) {
    return {
      message: error.message,
      retryUntil:
        error.nextAllowedAttemptAt !== undefined &&
        error.nextAllowedAttemptAt > now
          ? error.nextAllowedAttemptAt
          : undefined,
    }
  }
  return {
    message:
      error instanceof Error && error.message
        ? error.message
        : 'Unlock failed. No data was changed.',
  }
}

export default function UnlockScreen({
  notice,
  onUnlockPin,
  onRecover,
}: {
  notice?: string
  onUnlockPin: (pin: string) => Promise<void>
  onRecover: (recoveryKey: string, newPin: string) => Promise<void>
}) {
  const [mode, setMode] = useState<'pin' | 'recovery'>('pin')
  const [pin, setPin] = useState('')
  const [recoveryKey, setRecoveryKey] = useState('')
  const [newPin, setNewPin] = useState('')
  const [confirmNewPin, setConfirmNewPin] = useState('')
  const [error, setError] = useState('')
  const [retryUntil, setRetryUntil] = useState<number | undefined>()
  const [clock, setClock] = useState(() => Date.now())
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (retryUntil === undefined) return
    const timer = window.setInterval(() => {
      const now = Date.now()
      setClock(now)
      if (now >= retryUntil) {
        window.clearInterval(timer)
        setRetryUntil(undefined)
        setError('')
      }
    }, 500)
    return () => window.clearInterval(timer)
  }, [retryUntil])

  const waitSeconds =
    retryUntil !== undefined
      ? Math.max(1, Math.ceil((retryUntil - clock) / 1000))
      : 0

  function applyError(caught: unknown) {
    const details = errorDetails(caught)
    setError(details.message)
    setRetryUntil(details.retryUntil)
    setClock(Date.now())
  }

  async function submitPin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || waitSeconds > 0) return
    if (!PIN_PATTERN.test(pin)) {
      setError('Enter exactly six numeric digits.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await onUnlockPin(pin)
      setPin('')
    } catch (caught) {
      setPin('')
      applyError(caught)
    } finally {
      setBusy(false)
    }
  }

  async function submitRecovery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    if (!PIN_PATTERN.test(newPin)) {
      setError('New PIN must be exactly six numeric digits.')
      return
    }
    if (newPin !== confirmNewPin) {
      setError('The new PIN confirmation does not match.')
      return
    }
    let normalizedKey: string
    try {
      normalizedKey = normalizeRecoveryKey(recoveryKey)
    } catch (caught) {
      setError(
        isRecoveryKeyFormatError(caught) && caught instanceof Error
          ? caught.message
          : 'Recovery key is invalid. Check the characters and checksum.',
      )
      return
    }
    setBusy(true)
    setError('')
    try {
      await onRecover(normalizedKey, newPin)
      setRecoveryKey('')
      setNewPin('')
      setConfirmNewPin('')
    } catch (caught) {
      setNewPin('')
      setConfirmNewPin('')
      applyError(caught)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="vault-gate-shell">
      <section className="vault-card" aria-labelledby="unlock-title">
        <div className="brand vault-brand" aria-hidden="true">
          <svg className="brand-mark" viewBox="0 0 40 40" fill="none">
            <path
              d="M20 3.5 36.5 13v14L20 36.5 3.5 27V13L20 3.5Z"
              stroke="currentColor"
              strokeWidth="2"
            />
            <path
              d="M13 20h14M20 13v14"
              stroke="currentColor"
              strokeLinecap="round"
              strokeWidth="2"
            />
            <circle cx="20" cy="20" r="3" fill="currentColor" />
          </svg>
          <span>Beagle</span>
        </div>

        <p className="eyebrow">ENCRYPTED LOCAL TRACKER</p>
        <h1 id="unlock-title">
          {mode === 'pin' ? 'Unlock Beagle' : 'Recover access'}
        </h1>
        {notice && (
          <p className="vault-warning" role="status">
            {notice}
          </p>
        )}

        {mode === 'pin' ? (
          <>
            <p className="vault-intro">
              Enter your six-digit PIN to decrypt your observations on this
              device.
            </p>
            <form className="vault-form" onSubmit={submitPin}>
              <label htmlFor="unlock-pin">PIN</label>
              <input
                id="unlock-pin"
                className="vault-input"
                type="password"
                inputMode="numeric"
                autoComplete="current-password"
                maxLength={6}
                value={pin}
                disabled={busy || waitSeconds > 0}
                onChange={(event) => setPin(event.target.value)}
                autoFocus
              />
              {error && (
                <p className="vault-error" role="alert">
                  {error}
                  {waitSeconds > 0
                    ? ` Try again in ${waitSeconds} second${waitSeconds === 1 ? '' : 's'}.`
                    : ''}
                </p>
              )}
              <button
                className="primary-button"
                type="submit"
                disabled={busy || waitSeconds > 0}
              >
                {busy ? 'Unlocking…' : 'Unlock'}
              </button>
            </form>
            <button
              type="button"
              className="link-button"
              onClick={() => {
                setMode('recovery')
                setError('')
                setRetryUntil(undefined)
                setPin('')
              }}
            >
              Forgot PIN? Use recovery key
            </button>
          </>
        ) : (
          <>
            <p className="vault-intro">
              Enter your saved recovery key and choose a new PIN. The recovery
              key is checked locally and is not stored.
            </p>
            <form className="vault-form" onSubmit={submitRecovery}>
              <label htmlFor="recovery-key-input">Recovery key</label>
              <textarea
                id="recovery-key-input"
                className="vault-input vault-textarea"
                rows={3}
                autoComplete="off"
                spellCheck={false}
                value={recoveryKey}
                disabled={busy}
                onChange={(event) => setRecoveryKey(event.target.value)}
              />
              <label htmlFor="recovery-new-pin">New PIN</label>
              <input
                id="recovery-new-pin"
                className="vault-input"
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={6}
                value={newPin}
                disabled={busy}
                onChange={(event) => setNewPin(event.target.value)}
              />
              <label htmlFor="recovery-confirm-pin">Confirm new PIN</label>
              <input
                id="recovery-confirm-pin"
                className="vault-input"
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={6}
                value={confirmNewPin}
                disabled={busy}
                onChange={(event) => setConfirmNewPin(event.target.value)}
              />
              {error && (
                <p className="vault-error" role="alert">
                  {error}
                </p>
              )}
              <button className="primary-button" type="submit" disabled={busy}>
                {busy ? 'Recovering…' : 'Recover and set new PIN'}
              </button>
            </form>
            <button
              type="button"
              className="link-button"
              onClick={() => {
                setMode('pin')
                setError('')
                setRecoveryKey('')
                setNewPin('')
                setConfirmNewPin('')
              }}
            >
              Back to PIN
            </button>
          </>
        )}
      </section>
    </main>
  )
}
