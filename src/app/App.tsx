import { HashRouter, Link, NavLink, Route, Routes } from 'react-router-dom'
import CalendarPage from '../pages/CalendarPage'
import SettingsPage from '../pages/SettingsPage'
import { ThemeProvider } from './ThemeProvider'
import { ObservationProvider } from './ObservationProvider'

function AppFrame() {
  return (
    <div className="app-shell min-h-screen px-4 sm:px-6">
      <header className="app-header">
        <Link className="brand" to="/" aria-label="Beagle home">
          <svg
            aria-hidden="true"
            className="brand-mark"
            viewBox="0 0 40 40"
            fill="none"
          >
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
        </Link>

        <nav className="app-nav" aria-label="Main navigation">
          <NavLink
            className={({ isActive }) =>
              `nav-link${isActive ? ' nav-link-active' : ''}`
            }
            end
            to="/"
          >
            Calendar
          </NavLink>
          <NavLink
            className={({ isActive }) =>
              `nav-link${isActive ? ' nav-link-active' : ''}`
            }
            to="/settings"
          >
            Settings
          </NavLink>
        </nav>
      </header>

      <main className="main-content">
        <Routes>
          <Route path="/" element={<CalendarPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </main>
      <footer className="app-footer">
        Designed for private, on-device tracking.
      </footer>
    </div>
  )
}

export default function App() {
  return (
    <HashRouter>
      <ThemeProvider>
        <ObservationProvider>
          <AppFrame />
        </ObservationProvider>
      </ThemeProvider>
    </HashRouter>
  )
}
