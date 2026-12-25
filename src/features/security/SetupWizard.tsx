import { useState, type FormEvent } from 'react'
import { PIN_PATTERN } from '../../services/security/credentials'
import { generateRecoveryKey } from '../../services/security/recovery-key'
import RecoveryKeyDisplay from './RecoveryKeyDisplay'

const brandMark = (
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
)

export default function SetupWizard({
  onCreate,
}: {
  onCreate: (pin: string, recoveryKey: string) => Promise<void>
}) {
  const [step, setStep] = useState<'pin' | 'recovery'>('pin')
  const [pin, setPin] = useState('')
  const [confirmPin, setConfirmPin] = useState('')
  const [recoveryKey, setRecoveryKey] = useState('')
  const [confirmedSaved, setConfirmedSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  function continueToRecovery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!PIN_PATTERN.test(pin)) {
      setError('PIN must be exactly six numeric digits.')
      return
    }
    if (pin !== confirmPin) {
      setError('The PIN confirmation does not match.')
      return
    }
    setError('')
    setRecoveryKey(generateRecoveryKey())
    setStep('recovery')
  }

  async function createVault() {
    if (!confirmedSaved || busy) return
    setBusy(true)
    setError('')
    try {
      await onCreate(pin, recoveryKey)
    } catch (caught) {
      setError(
        caught instanceof Error && caught.message
          ? caught.message
          : 'Encrypted tracker setup failed. No existing data was changed.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="vault-gate-shell">
      <section className="vault-card" aria-labelledby="setup-title">
        <div className="brand vault-brand" aria-hidden="true">
          {brandMark}
          <span>Beagle</span>
        </div>

        <p className="eyebrow">ENCRYPTED LOCAL SETUP</p>
        <h1 id="setup-title">
          {step === 'pin' ? 'Set up your PIN' : 'Save your recovery key'}
        </h1>

        {step === 'pin' ? (
          <>
            <p className="vault-intro">
              Choose a six-digit PIN to unlock your encrypted observations on
              this device. You will also create a separate recovery key.
            </p>
            <form className="vault-form" onSubmit={continueToRecovery}>
              <label htmlFor="setup-pin">Create PIN</label>
              <input
                id="setup-pin"
                className="vault-input"
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={6}
                value={pin}
                onChange={(event) => setPin(event.target.value)}
                autoFocus
              />
              <label htmlFor="setup-pin-confirm">Confirm PIN</label>
              <input
                id="setup-pin-confirm"
                className="vault-input"
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={6}
                value={confirmPin}
                onChange={(event) => setConfirmPin(event.target.value)}
              />
              {error && (
                <p className="vault-error" role="alert">
                  {error}
                </p>
              )}
              <button className="primary-button" type="submit">
                Continue
              </button>
            </form>
          </>
        ) : (
          <>
            <p className="vault-warning">
              This recovery key is shown only now. It can unlock your data if
              you forget your PIN. Beagle cannot recover your data if both the
              PIN and this key are lost.
            </p>
            <RecoveryKeyDisplay recoveryKey={recoveryKey} />
            <label className="vault-confirm">
              <input
                type="checkbox"
                checked={confirmedSaved}
                onChange={(event) => setConfirmedSaved(event.target.checked)}
              />{' '}
              I have saved this recovery key in a safe place
            </label>
            {error && (
              <p className="vault-error" role="alert">
                {error}
              </p>
            )}
            <div className="setting-options">
              <button
                className="primary-button"
                type="button"
                disabled={!confirmedSaved || busy}
                onClick={createVault}
              >
                {busy
                  ? 'Creating encrypted tracker…'
                  : 'Create encrypted tracker'}
              </button>
            </div>
          </>
        )}
      </section>
    </main>
  )
}
