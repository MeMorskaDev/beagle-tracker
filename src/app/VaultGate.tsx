import { useCallback, useEffect, useRef, useState } from 'react'
import { ObservationStore } from '../services/observation-store'
import { SessionConflictError } from '../services/security/errors'
import type {
  SessionCoordinator,
  SessionLease,
} from '../services/security/session-coordinator'
import type { UnlockedVaultSession } from '../services/security/vault-service'
import { VaultService } from '../services/security/vault-service'
import { requestPersistentStorage } from '../services/storage/storage-health'
import { VaultAlreadyExistsError } from '../services/storage/errors'
import { BackupStatusProvider } from './BackupStatusProvider'
import { ObservationProvider } from './ObservationProvider'
import { useOptionalPwaActions } from './PwaProvider'
import { VaultSessionProvider } from './VaultSessionProvider'
import { TagConfigurationProvider } from './TagConfigurationProvider'
import { lockAfterPendingWrites } from './vault-lock'
import AppFrame from './AppFrame'
import SetupWizard from '../features/security/SetupWizard'
import UnlockScreen from '../features/security/UnlockScreen'

interface ActiveSession {
  session: UnlockedVaultSession
  store: ObservationStore
  lease: SessionLease
}

type GateState =
  | { phase: 'checking' }
  | { phase: 'setup' }
  | { phase: 'unlock'; notice?: string }
  | { phase: 'error'; message: string }
  | { phase: 'unlocked'; active: ActiveSession }

export default function VaultGate({
  service,
  coordinator,
}: {
  service: VaultService
  coordinator: SessionCoordinator
}) {
  const [gate, setGate] = useState<GateState>({ phase: 'checking' })
  const [checkKey, setCheckKey] = useState(0)
  const [locking, setLocking] = useState(false)
  const [lockError, setLockError] = useState('')
  const gateRef = useRef(gate)
  const lockingRef = useRef(false)
  const registerObservationStore =
    useOptionalPwaActions()?.registerObservationStore
  useEffect(() => {
    gateRef.current = gate
  }, [gate])

  useEffect(() => {
    if (gate.phase !== 'unlocked' || !registerObservationStore) return
    return registerObservationStore(gate.active.store)
  }, [gate, registerObservationStore])

  useEffect(() => {
    let current = true
    service
      .inspect()
      .then((status) => {
        if (!current) return
        setGate({ phase: status === 'initialized' ? 'unlock' : 'setup' })
      })
      .catch((error: unknown) => {
        if (!current) return
        setGate({
          phase: 'error',
          message:
            error instanceof Error && error.message
              ? error.message
              : 'Encrypted storage could not be opened. Existing data has not been reset.',
        })
      })
    return () => {
      current = false
    }
  }, [service, checkKey])

  useEffect(
    () => () => {
      const current = gateRef.current
      if (current.phase === 'unlocked') {
        current.active.lease.release()
        current.active.session.lock()
      }
    },
    [],
  )

  const acquireLease = useCallback(async (): Promise<SessionLease> => {
    const lease = await coordinator.acquire()
    if (!lease) throw new SessionConflictError()
    return lease
  }, [coordinator])

  function activate(session: UnlockedVaultSession, lease: SessionLease) {
    const store = new ObservationStore(
      session.repository,
      session.observations,
      'encrypted',
    )
    setLockError('')
    setGate({ phase: 'unlocked', active: { session, store, lease } })
  }

  async function handleSetup(pin: string, recoveryKey: string) {
    // Called from the setup button user gesture; permission does not block setup.
    void requestPersistentStorage().catch(() => undefined)
    const lease = await acquireLease()
    try {
      const session = await service.setup(pin, recoveryKey)
      activate(session, lease)
    } catch (error) {
      lease.release()
      if (error instanceof VaultAlreadyExistsError) {
        setGate({
          phase: 'unlock',
          notice: 'Existing encrypted data was found. Unlock it to continue.',
        })
        return
      }
      throw error
    }
  }

  async function handleUnlockPin(pin: string) {
    const lease = await acquireLease()
    try {
      activate(await service.unlockWithPin(pin), lease)
    } catch (error) {
      lease.release()
      throw error
    }
  }

  async function handleRecover(recoveryKey: string, newPin: string) {
    const lease = await acquireLease()
    try {
      activate(await service.recoverWithKey(recoveryKey, newPin), lease)
    } catch (error) {
      lease.release()
      throw error
    }
  }

  const requestLock = useCallback(async () => {
    const current = gateRef.current
    if (current.phase !== 'unlocked' || lockingRef.current) return false
    lockingRef.current = true
    setLocking(true)
    setLockError('')
    try {
      const active = current.active
      const locked = await lockAfterPendingWrites({
        store: active.store,
        lock: () => {
          active.session.lock()
          active.lease.release()
        },
      })
      if (!locked) {
        setLockError(
          'Lock cancelled because changes have not been saved. Resolve the save error and try again.',
        )
        return false
      }
      if (
        gateRef.current.phase === 'unlocked' &&
        gateRef.current.active === active
      ) {
        setGate({ phase: 'unlock' })
      }
      return true
    } catch (error) {
      setLockError(
        error instanceof Error && error.message
          ? error.message
          : 'Lock failed. The session remains open.',
      )
      return false
    } finally {
      lockingRef.current = false
      setLocking(false)
    }
  }, [])

  if (gate.phase === 'checking') {
    return (
      <main className="vault-gate-shell">
        <section className="vault-card" role="status">
          <p className="vault-intro">Checking encrypted storage…</p>
        </section>
      </main>
    )
  }

  if (gate.phase === 'error') {
    return (
      <main className="vault-gate-shell">
        <section className="vault-card" role="alert">
          <p className="eyebrow">ENCRYPTED LOCAL TRACKER</p>
          <h1>Encrypted storage unavailable</h1>
          <p className="vault-warning">{gate.message}</p>
          <button
            type="button"
            className="primary-button"
            onClick={() => {
              setGate({ phase: 'checking' })
              setCheckKey((value) => value + 1)
            }}
          >
            Check again
          </button>
        </section>
      </main>
    )
  }

  if (gate.phase === 'setup') {
    return <SetupWizard onCreate={handleSetup} />
  }

  if (gate.phase === 'unlock') {
    return (
      <UnlockScreen
        notice={gate.notice}
        onUnlockPin={handleUnlockPin}
        onRecover={handleRecover}
      />
    )
  }

  return (
    <VaultSessionProvider
      session={gate.active.session}
      requestLock={requestLock}
      locking={locking}
      lockError={lockError}
      clearLockError={() => setLockError('')}
    >
      <ObservationProvider store={gate.active.store}>
        <BackupStatusProvider>
          <TagConfigurationProvider session={gate.active.session}>
            <AppFrame />
          </TagConfigurationProvider>
        </BackupStatusProvider>
      </ObservationProvider>
    </VaultSessionProvider>
  )
}
