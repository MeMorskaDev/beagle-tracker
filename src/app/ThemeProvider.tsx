import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

export type Theme = 'light' | 'dark' | 'system'
export type TextSize = 'small' | 'medium' | 'large'

interface ThemeContextValue {
  theme: Theme
  setTheme: (theme: Theme) => void
  textSize: TextSize
  setTextSize: (textSize: TextSize) => void
}

const THEME_STORAGE_KEY = 'beagle-theme'
const TEXT_SIZE_STORAGE_KEY = 'beagle-text-size'
const ThemeContext = createContext<ThemeContextValue | null>(null)

function readStoredTheme(): Theme {
  try {
    const storedTheme = window.localStorage.getItem(THEME_STORAGE_KEY)
    if (storedTheme === 'light' || storedTheme === 'dark') return storedTheme
  } catch {
    // The theme is a convenience preference; the app remains usable without storage.
  }
  return 'system'
}

function readStoredTextSize(): TextSize {
  try {
    const storedTextSize = window.localStorage.getItem(TEXT_SIZE_STORAGE_KEY)
    if (
      storedTextSize === 'small' ||
      storedTextSize === 'medium' ||
      storedTextSize === 'large'
    ) {
      return storedTextSize
    }
  } catch {
    // The text-size preference is optional and has a safe default.
  }
  return 'medium'
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(readStoredTheme)
  const [textSize, setTextSizeState] = useState<TextSize>(readStoredTextSize)
  const [systemPrefersDark, setSystemPrefersDark] = useState(
    () => window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false,
  )

  const setTheme = useCallback((nextTheme: Theme) => {
    setThemeState(nextTheme)
    try {
      if (nextTheme === 'system') {
        window.localStorage.removeItem(THEME_STORAGE_KEY)
      } else {
        window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme)
      }
    } catch {
      // A failed preference write should not prevent the current session from working.
    }
  }, [])

  const setTextSize = useCallback((nextTextSize: TextSize) => {
    setTextSizeState(nextTextSize)
    try {
      window.localStorage.setItem(TEXT_SIZE_STORAGE_KEY, nextTextSize)
    } catch {
      // A failed preference write should not prevent the current session from working.
    }
  }, [])

  useEffect(() => {
    const mediaQuery = window.matchMedia?.('(prefers-color-scheme: dark)')
    if (!mediaQuery) return

    const handleChange = (event: MediaQueryListEvent) => {
      setSystemPrefersDark(event.matches)
    }
    mediaQuery.addEventListener('change', handleChange)
    return () => mediaQuery.removeEventListener('change', handleChange)
  }, [])

  useEffect(() => {
    const isDark = theme === 'dark' || (theme === 'system' && systemPrefersDark)
    document.documentElement.classList.toggle('dark', isDark)
  }, [theme, systemPrefersDark])

  useEffect(() => {
    document.documentElement.dataset.textSize = textSize
  }, [textSize])

  const value = useMemo(
    () => ({ theme, setTheme, textSize, setTextSize }),
    [theme, setTheme, textSize, setTextSize],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) throw new Error('useTheme must be used within ThemeProvider')
  return context
}
