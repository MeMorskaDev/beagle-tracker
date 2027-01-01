import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  loadTagConfiguration,
  TagConfigurationError,
  validateTagConfiguration,
} from '../config/tag-config'
import type { TagConfiguration } from '../domain/types'

export interface TagConfigurationSession {
  readonly tagConfiguration: TagConfiguration | null
  saveTagConfiguration(config: TagConfiguration): Promise<void>
  resetTagConfiguration(): Promise<void>
  reloadTagConfiguration(): Promise<TagConfiguration | null>
}

export type TagConfigurationState =
  | { status: 'loading' }
  | {
      status: 'ready'
      config: TagConfiguration
      source: 'user' | 'network' | 'last-known-good'
      warning?: string
    }
  | { status: 'error'; message: string }

interface TagConfigurationContextValue {
  state: TagConfigurationState
  saving: boolean
  saveError: string
  save: (config: TagConfiguration) => Promise<void>
  reset: () => Promise<void>
  refresh: () => Promise<void>
  clearSaveError: () => void
}

const TagConfigurationContext =
  createContext<TagConfigurationContextValue | null>(null)

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof TagConfigurationError && error.message
    ? error.message
    : error instanceof Error && error.message
      ? error.message
      : fallback
}

async function loadDefaultConfiguration(): Promise<TagConfigurationState> {
  try {
    const result = await loadTagConfiguration()
    return {
      status: 'ready',
      config: result.config,
      source: result.source,
      warning: result.warning,
    }
  } catch (error) {
    return {
      status: 'error',
      message: errorMessage(
        error,
        'The public tag configuration could not be loaded.',
      ),
    }
  }
}

export function TagConfigurationProvider({
  children,
  session,
}: {
  children: ReactNode
  session?: TagConfigurationSession
}) {
  const [state, setState] = useState<TagConfigurationState>(() =>
    session?.tagConfiguration
      ? { status: 'ready', config: session.tagConfiguration, source: 'user' }
      : { status: 'loading' },
  )
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')

  useEffect(() => {
    if (session?.tagConfiguration) return
    let current = true
    loadDefaultConfiguration().then((next) => {
      if (current) setState(next)
    })
    return () => {
      current = false
    }
  }, [session])

  const refresh = useCallback(async () => {
    setState({ status: 'loading' })
    try {
      const saved = session ? await session.reloadTagConfiguration() : null
      if (saved) {
        setState({ status: 'ready', config: saved, source: 'user' })
      } else {
        setState(await loadDefaultConfiguration())
      }
    } catch (error) {
      setState({
        status: 'error',
        message: errorMessage(error, 'Tag configuration could not be loaded.'),
      })
    }
  }, [session])

  const save = useCallback(
    async (next: TagConfiguration) => {
      if (!session) {
        throw new Error('Saving tags requires an unlocked encrypted vault.')
      }
      setSaving(true)
      setSaveError('')
      try {
        const validated = validateTagConfiguration(next, { allowEmpty: true })
        await session.saveTagConfiguration(validated)
        setState({ status: 'ready', config: validated, source: 'user' })
      } catch (error) {
        const message = errorMessage(
          error,
          'The tag configuration could not be saved to encrypted storage. Your previous tags remain unchanged.',
        )
        setSaveError(message)
        throw error
      } finally {
        setSaving(false)
      }
    },
    [session],
  )

  const reset = useCallback(async () => {
    setSaving(true)
    setSaveError('')
    try {
      // Load the defaults before removing the override so a failed load cannot
      // leave the app without a usable configuration.
      const result = await loadTagConfiguration()
      await session?.resetTagConfiguration()
      setState({
        status: 'ready',
        config: result.config,
        source: result.source,
        warning: result.warning,
      })
    } catch (error) {
      const message = errorMessage(
        error,
        'The default tag configuration could not be loaded. Your current tags remain unchanged.',
      )
      setSaveError(message)
      throw error
    } finally {
      setSaving(false)
    }
  }, [session])

  const clearSaveError = useCallback(() => setSaveError(''), [])

  const value = useMemo(
    () => ({
      state,
      saving,
      saveError,
      save,
      reset,
      refresh,
      clearSaveError,
    }),
    [state, saving, saveError, save, reset, refresh, clearSaveError],
  )

  return (
    <TagConfigurationContext.Provider value={value}>
      {children}
    </TagConfigurationContext.Provider>
  )
}

export function useTagConfiguration() {
  const context = useContext(TagConfigurationContext)
  if (!context) {
    throw new Error('useTagConfiguration requires TagConfigurationProvider')
  }
  return context
}
