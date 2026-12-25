import { useEffect, useState, type FormEvent } from 'react'
import { useVaultSession } from '../../app/VaultSessionProvider'
import {
  AUTO_LOCK_OPTIONS,
  isAutoLockMinutes,
  type AutoLockMinutes,
} from '../../app/useAutoLock'
import { PIN_PATTERN } from '../../services/security/credentials'
import {
  InvalidPinError,
  RetryThrottleError,
} from '../../services/security/errors'
import type { PreparedRecoveryKeyReplacement } from '../../services/security/vault-service'
import RecoveryKeyDisplay from './RecoveryKeyDisplay'

function describeError(error: unknown): string {
  if (error instanceof RetryThrottleError) {
    const seconds = Math.ceil(error.retryAfterMs / 1000)
    return `${error.message} Try again in ${seconds} second${seconds === 1 ? '' : 's'}.`
  }
  if (error instanceof InvalidPinError) {
    if (
      error.nextAllowedAttemptAt !== undefined &&
      error.nextAllowedAttemptAt > Date.now()
    ) {
      const seconds = Math.ceil(
        (error.nextAllowedAttemptAt - Date.now()) / 1000,
      )
      return `${error.message} Try again in ${seconds} second${seconds === 1 ? '' : 's'}.`
    }
    return error.message
  }
  return error instanceof Error && error.message
    ? error.message
    : 'The security change failed. No existing data was changed.'
}

export default function SecuritySettingsPanel() {
  const { session, requestLock, locking, autoLockMinutes, setAutoLockMinutes } =
    useVaultSession()
  const [currentPin, setCurrentPin] = useState('')
  const [newPin, setNewPin] = useState('')
  const [confirmNewPin, setConfirmNewPin] = useState('')
  const [pinBusy, setPinBusy] = useState(false)
  const [pinMessage, setPinMessage] = useState('')
  const [pinError, setPinError] = useState('')

  const [recoveryPin, setRecoveryPin] = useState('')
  const [prepared, setPrepared] =
    useState<PreparedRecoveryKeyReplacement | null>(null)
  const [recoveryConfirmed, setRecoveryConfirmed] = useState(false)
  const [recoveryBusy, setRecoveryBusy] = useState(false)
  const [recoveryMessage, setRecoveryMessage] = useState('')
  const [recoveryError, setRecoveryError] = useState('')

  useEffect(
    () => () => {
      prepared?.cancel()
    },
    [prepared],
  )

  async function changePin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pinBusy) return
    if (!PIN_PATTERN.test(currentPin) || !PIN_PATTERN.test(newPin)) {
      setPinError('Enter exactly six numeric digits for each PIN.')
      return
    }
    if (newPin !== confirmNewPin) {
      setPinError('The new PIN confirmation does not match.')
      return
    }
    setPinBusy(true)
    setPinError('')
    setPinMessage('')
    try {
      await session.changePin(currentPin, newPin)
      setCurrentPin('')
      setNewPin('')
      setConfirmNewPin('')
      setPinMessage('PIN changed. Existing observations were preserved.')
    } catch (error) {
      setCurrentPin('')
      setNewPin('')
      setConfirmNewPin('')
      setPinError(describeError(error))
    } finally {
      setPinBusy(false)
    }
  }

  async function prepareRecoveryKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (recoveryBusy) return
    if (!PIN_PATTERN.test(recoveryPin)) {
      setRecoveryError('Enter your six-digit current PIN.')
      return
    }
    setRecoveryBusy(true)
    setRecoveryError('')
    setRecoveryMessage('')
    try {
      const next = await session.prepareRecoveryKeyReplacement(recoveryPin)
      setPrepared(next)
      setRecoveryPin('')
      setRecoveryConfirmed(false)
    } catch (error) {
      setRecoveryPin('')
      setRecoveryError(describeError(error))
    } finally {
      setRecoveryBusy(false)
    }
  }

  async function commitRecoveryKey() {
    if (!prepared || !recoveryConfirmed || recoveryBusy) return
    setRecoveryBusy(true)
    setRecoveryError('')
    setRecoveryMessage('')
    try {
      await prepared.commit()
      setPrepared(null)
      setRecoveryConfirmed(false)
      setRecoveryMessage(
        'Recovery key replaced. The previous recovery key no longer works.',
      )
    } catch (error) {
      setRecoveryError(describeError(error))
    } finally {
      setRecoveryBusy(false)
    }
  }

  function cancelRecoveryKey() {
    prepared?.cancel()
    setPrepared(null)
    setRecoveryConfirmed(false)
    setRecoveryError('')
    setRecoveryMessage(
      'Recovery key replacement cancelled. The previous key remains valid.',
    )
  }

  return (
    <fieldset className="settings-group security-settings">
      <legend>Security</legend>
      <p className="settings-help">
        Your observations are encrypted at rest with AES-256-GCM. Changing the
        PIN or recovery key only rewraps the data key; observations are not
        re-encrypted.
      </p>

      <div className="security-lock-row">
        <div>
          <label htmlFor="auto-lock-minutes" className="settings-label">
            Auto-lock after inactivity
          </label>
          <select
            id="auto-lock-minutes"
            className="settings-select"
            value={autoLockMinutes}
            onChange={(event) => {
              const value = Number(event.target.value)
              if (isAutoLockMinutes(value))
                setAutoLockMinutes(value as AutoLockMinutes)
            }}
          >
            {AUTO_LOCK_OPTIONS.map((minutes) => (
              <option key={minutes} value={minutes}>
                {minutes} minute{minutes === 1 ? '' : 's'}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          className="today-button"
          disabled={locking}
          onClick={() => {
            void requestLock()
          }}
        >
          {locking ? 'Locking…' : 'Lock now'}
        </button>
      </div>

      <section className="security-section" aria-labelledby="change-pin-title">
        <h2 id="change-pin-title">Change PIN</h2>
        <form className="security-form" onSubmit={changePin}>
          <label htmlFor="current-pin">Current PIN</label>
          <input
            id="current-pin"
            className="vault-input"
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
            maxLength={6}
            value={currentPin}
            disabled={pinBusy}
            onChange={(event) => setCurrentPin(event.target.value)}
          />
          <label htmlFor="new-pin">New PIN</label>
          <input
            id="new-pin"
            className="vault-input"
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            maxLength={6}
            value={newPin}
            disabled={pinBusy}
            onChange={(event) => setNewPin(event.target.value)}
          />
          <label htmlFor="confirm-new-pin">Confirm new PIN</label>
          <input
            id="confirm-new-pin"
            className="vault-input"
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            maxLength={6}
            value={confirmNewPin}
            disabled={pinBusy}
            onChange={(event) => setConfirmNewPin(event.target.value)}
          />
          {pinError && (
            <p className="vault-error" role="alert">
              {pinError}
            </p>
          )}
          {pinMessage && (
            <p className="settings-help" role="status">
              {pinMessage}
            </p>
          )}
          <button className="today-button" type="submit" disabled={pinBusy}>
            {pinBusy ? 'Changing PIN…' : 'Change PIN'}
          </button>
        </form>
      </section>

      <section
        className="security-section"
        aria-labelledby="recovery-key-title"
      >
        <h2 id="recovery-key-title">Recovery key</h2>
        {prepared ? (
          <>
            <p className="vault-warning">
              Save this new recovery key now. It has not replaced your old key
              until you confirm below.
            </p>
            <RecoveryKeyDisplay recoveryKey={prepared.recoveryKey} />
            <label className="vault-confirm">
              <input
                type="checkbox"
                checked={recoveryConfirmed}
                onChange={(event) => setRecoveryConfirmed(event.target.checked)}
              />{' '}
              I have saved this new recovery key
            </label>
            {recoveryError && (
              <p className="vault-error" role="alert">
                {recoveryError}
              </p>
            )}
            <div className="setting-options">
              <button
                type="button"
                className="primary-button"
                disabled={!recoveryConfirmed || recoveryBusy}
                onClick={commitRecoveryKey}
              >
                {recoveryBusy
                  ? 'Replacing recovery key…'
                  : 'Confirm new recovery key'}
              </button>
              <button
                type="button"
                className="today-button"
                disabled={recoveryBusy}
                onClick={cancelRecoveryKey}
              >
                Cancel recovery key change
              </button>
            </div>
          </>
        ) : (
          <form className="security-form" onSubmit={prepareRecoveryKey}>
            <p className="settings-help">
              Regenerating replaces the recovery key and invalidates the old
              one. Your current PIN is required.
            </p>
            <label htmlFor="recovery-current-pin">
              Current PIN to regenerate recovery key
            </label>
            <input
              id="recovery-current-pin"
              className="vault-input"
              type="password"
              inputMode="numeric"
              autoComplete="current-password"
              maxLength={6}
              value={recoveryPin}
              disabled={recoveryBusy}
              onChange={(event) => setRecoveryPin(event.target.value)}
            />
            {recoveryError && (
              <p className="vault-error" role="alert">
                {recoveryError}
              </p>
            )}
            <button
              className="today-button"
              type="submit"
              disabled={recoveryBusy}
            >
              {recoveryBusy
                ? 'Preparing recovery key…'
                : 'Generate new recovery key'}
            </button>
          </form>
        )}
        {recoveryMessage && (
          <p className="settings-help" role="status">
            {recoveryMessage}
          </p>
        )}
      </section>
    </fieldset>
  )
}
