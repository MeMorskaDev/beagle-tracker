import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { ObservationStore } from '../services/observation-store'
import { isStandaloneDisplay } from '../services/pwa/install-guide'
import {
  PwaUpdateManager,
  type PwaUpdateState,
  type ServiceWorkerContainerLike,
  type UpdatePrepareResult,
} from '../services/pwa/update-manager'

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

export interface PwaStateValue {
  updateState: PwaUpdateState
  online: boolean
  installPromptAvailable: boolean
  installed: boolean
}

export type InstallPromptOutcome = 'accepted' | 'dismissed' | 'unavailable'

export interface PwaActionsValue {
  applyUpdate: () => Promise<boolean>
  checkForUpdates: () => Promise<void>
  promptInstall: () => Promise<InstallPromptOutcome>
  setActiveEdit: (active: boolean) => void
  registerObservationStore: (store: ObservationStore) => () => void
}

const PwaStateContext = createContext<PwaStateValue | null>(null)
const PwaActionsContext = createContext<PwaActionsValue | null>(null)

function developmentState(): PwaUpdateState {
  const serviceWorkerSupported =
    typeof navigator !== 'undefined' && 'serviceWorker' in navigator
  return {
    support: serviceWorkerSupported ? 'supported' : 'unsupported',
    registration: serviceWorkerSupported ? 'disabled' : 'unsupported',
    offlineReady: false,
    updateReady: false,
    checking: false,
    applying: false,
  }
}

function createDefaultManager(): PwaUpdateManager | null {
  if (!import.meta.env.PROD) return null
  const container =
    typeof navigator !== 'undefined' && 'serviceWorker' in navigator
      ? (navigator.serviceWorker as unknown as ServiceWorkerContainerLike)
      : null
  const baseUrl = import.meta.env.BASE_URL
  return new PwaUpdateManager({
    container,
    scriptUrl: `${baseUrl}sw.js`,
    scope: baseUrl,
    reload: () => window.location.reload(),
  })
}

export function PwaProvider({
  children,
  manager: suppliedManager,
}: {
  children: ReactNode
  manager?: PwaUpdateManager
}) {
  const managerRef = useRef<PwaUpdateManager | null>(null)
  const activeEditRef = useRef(false)
  const storeRef = useRef<ObservationStore | null>(null)
  const deferredInstallRef = useRef<BeforeInstallPromptEvent | null>(null)
  const [updateState, setUpdateState] = useState<PwaUpdateState>(() =>
    suppliedManager ? suppliedManager.getState() : developmentState(),
  )
  const [online, setOnline] = useState(
    () => typeof navigator === 'undefined' || navigator.onLine !== false,
  )
  const [installPromptAvailable, setInstallPromptAvailable] = useState(false)
  const [installed, setInstalled] = useState(() => isStandaloneDisplay())

  useEffect(() => {
    const manager = suppliedManager ?? createDefaultManager()
    if (!manager) return
    managerRef.current = manager
    const unsubscribe = manager.subscribe(setUpdateState)
    void manager.start()

    const handleOnline = () => {
      setOnline(true)
      void manager.checkForUpdates()
    }
    const handleOffline = () => setOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)

    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
      unsubscribe()
      manager.stop()
      if (managerRef.current === manager) managerRef.current = null
    }
  }, [suppliedManager])

  useEffect(() => {
    const handleBeforeInstall = (event: Event) => {
      event.preventDefault()
      deferredInstallRef.current = event as BeforeInstallPromptEvent
      setInstallPromptAvailable(true)
    }
    const handleInstalled = () => {
      deferredInstallRef.current = null
      setInstallPromptAvailable(false)
      setInstalled(true)
    }
    window.addEventListener('beforeinstallprompt', handleBeforeInstall)
    window.addEventListener('appinstalled', handleInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall)
      window.removeEventListener('appinstalled', handleInstalled)
    }
  }, [])

  const applyUpdate = useCallback(async (): Promise<boolean> => {
    const manager = managerRef.current
    if (!manager) return false
    return manager.applyUpdate(async (): Promise<UpdatePrepareResult> => {
      if (activeEditRef.current) {
        return {
          ready: false,
          reason:
            'Finish or close the open day editor before restarting to update.',
        }
      }
      const store = storeRef.current
      if (store) {
        try {
          await store.waitForPendingWrites()
        } catch {
          return {
            ready: false,
            reason:
              'Pending changes could not be saved. The update was not applied.',
          }
        }
        if (activeEditRef.current) {
          return {
            ready: false,
            reason:
              'Finish or close the open day editor before restarting to update.',
          }
        }
        if (store.getSnapshot().saveState === 'error') {
          return {
            ready: false,
            reason:
              'Changes could not be saved. Resolve the save error before restarting to update.',
          }
        }
      }
      return { ready: true }
    })
  }, [])

  const checkForUpdates = useCallback(async () => {
    await managerRef.current?.checkForUpdates()
  }, [])

  const promptInstall = useCallback(async (): Promise<InstallPromptOutcome> => {
    const promptEvent = deferredInstallRef.current
    if (!promptEvent) return 'unavailable'
    try {
      await promptEvent.prompt()
      const choice = await promptEvent.userChoice
      deferredInstallRef.current = null
      setInstallPromptAvailable(false)
      return choice.outcome
    } catch {
      return 'unavailable'
    }
  }, [])

  const setActiveEdit = useCallback((active: boolean) => {
    activeEditRef.current = active
  }, [])

  const registerObservationStore = useCallback((store: ObservationStore) => {
    storeRef.current = store
    return () => {
      if (storeRef.current === store) storeRef.current = null
    }
  }, [])

  const stateValue = useMemo<PwaStateValue>(
    () => ({ updateState, online, installPromptAvailable, installed }),
    [updateState, online, installPromptAvailable, installed],
  )
  const actionsValue = useMemo<PwaActionsValue>(
    () => ({
      applyUpdate,
      checkForUpdates,
      promptInstall,
      setActiveEdit,
      registerObservationStore,
    }),
    [
      applyUpdate,
      checkForUpdates,
      promptInstall,
      setActiveEdit,
      registerObservationStore,
    ],
  )

  return (
    <PwaStateContext.Provider value={stateValue}>
      <PwaActionsContext.Provider value={actionsValue}>
        {children}
      </PwaActionsContext.Provider>
    </PwaStateContext.Provider>
  )
}

export function usePwa() {
  const state = useContext(PwaStateContext)
  const actions = useContext(PwaActionsContext)
  if (!state || !actions) throw new Error('usePwa requires PwaProvider')
  return { ...state, ...actions }
}

export function useOptionalPwaActions(): PwaActionsValue | null {
  return useContext(PwaActionsContext)
}
