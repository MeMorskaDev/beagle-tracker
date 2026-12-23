import {
  createContext,
  useContext,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import {
  createMemoryRepository,
  ObservationStore,
} from '../services/observation-store'

const Context = createContext<ObservationStore | null>(null)

export function ObservationProvider({
  children,
  store: suppliedStore,
}: {
  children: ReactNode
  store?: ObservationStore
}) {
  const [store] = useState(
    () => suppliedStore ?? new ObservationStore(createMemoryRepository()),
  )
  return <Context.Provider value={store}>{children}</Context.Provider>
}

export function useObservations() {
  const store = useContext(Context)
  if (!store) throw new Error('ObservationProvider is required.')
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot)
  return { ...state, store }
}
