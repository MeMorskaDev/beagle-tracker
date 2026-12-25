import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { UnlockedVaultSession } from '../services/security/vault-service'
import {
  readAutoLockMinutes,
  useAutoLock,
  writeAutoLockMinutes,
  type AutoLockMinutes,
} from './useAutoLock'

interface VaultSessionContextValue {
  session: UnlockedVaultSession
  requestLock: () => Promise<boolean>
  locking: boolean
  lockError: string
  clearLockError: () => void
  autoLockMinutes: AutoLockMinutes
  setAutoLockMinutes: (minutes: AutoLockMinutes) => void
}

const VaultSessionContext = createContext<VaultSessionContextValue | null>(null)

export function VaultSessionProvider({
  session,
  requestLock,
  locking,
  lockError,
  clearLockError,
  children,
}: {
  session: UnlockedVaultSession
  requestLock: () => Promise<boolean>
  locking: boolean
  lockError: string
  clearLockError: () => void
  children: ReactNode
}) {
  const [autoLockMinutes, setAutoLockMinutesState] =
    useState<AutoLockMinutes>(readAutoLockMinutes)
  const setAutoLockMinutes = useCallback((minutes: AutoLockMinutes) => {
    setAutoLockMinutesState(minutes)
    writeAutoLockMinutes(minutes)
  }, [])

  useAutoLock({
    enabled: true,
    timeoutMs: autoLockMinutes * 60_000,
    onTimeout: () => {
      void requestLock()
    },
  })

  const value = useMemo(
    () => ({
      session,
      requestLock,
      locking,
      lockError,
      clearLockError,
      autoLockMinutes,
      setAutoLockMinutes,
    }),
    [
      session,
      requestLock,
      locking,
      lockError,
      clearLockError,
      autoLockMinutes,
      setAutoLockMinutes,
    ],
  )

  return (
    <VaultSessionContext.Provider value={value}>
      {children}
    </VaultSessionContext.Provider>
  )
}

export function useVaultSession() {
  const context = useContext(VaultSessionContext)
  if (!context) throw new Error('useVaultSession requires VaultSessionProvider')
  return context
}
