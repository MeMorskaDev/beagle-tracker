import { useState } from 'react'
import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import CalendarPage from '../pages/CalendarPage'
import SettingsPage from '../pages/SettingsPage'
import BackupReminderBanner from '../features/backup/BackupReminderBanner'
import InstallGuide from '../features/pwa/InstallGuide'
import UpdateNotice from '../features/pwa/UpdateNotice'
import {
  dismissInstallGuide,
  isInstallGuideDismissed,
} from '../services/pwa/install-guide'
import { usePwa } from './PwaProvider'
import { useVaultSession } from './VaultSessionProvider'

export default function AppFrame() {
  const { requestLock, locking, lockError, clearLockError } = useVaultSession()
  const { installed } = usePwa()
  const location = useLocation()
  const [showInstallGuide, setShowInstallGuide] = useState(
    () => !installed && !isInstallGuideDismissed(),
  )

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
          <button
            type="button"
            className="nav-link nav-button"
            disabled={locking}
            onClick={() => {
              void requestLock()
            }}
          >
            {locking ? 'Locking…' : 'Lock now'}
          </button>
        </nav>
      </header>

      <main className="main-content">
        <UpdateNotice />
        {showInstallGuide && !installed && (
          <InstallGuide
            firstVisit
            onDismiss={() => {
              dismissInstallGuide()
              setShowInstallGuide(false)
            }}
          />
        )}
        <BackupReminderBanner />
        {lockError && (
          <div role="alert" className="configuration-warning lock-error">
            {lockError}{' '}
            <button
              type="button"
              className="today-button"
              onClick={clearLockError}
            >
              Dismiss
            </button>
          </div>
        )}
        <Routes>
          <Route path="/" element={<CalendarPage />} />
          <Route
            path="/settings"
            element={<SettingsPage key={location.key} />}
          />
        </Routes>
      </main>
      <footer className="app-footer">
        Stored encrypted on this device. Back up regularly from Settings.
      </footer>
    </div>
  )
}
