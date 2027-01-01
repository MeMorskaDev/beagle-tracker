import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { APP_VERSION } from '../config/app-meta'
import { useTheme, type TextSize, type Theme } from '../app/ThemeProvider'
import BackupSettingsPanel from '../features/backup/BackupSettingsPanel'
import MonthlyExportSettingsPanel from '../features/backup/MonthlyExportSettingsPanel'
import SecuritySettingsPanel from '../features/security/SecuritySettingsPanel'
import StorageHealthPanel from '../features/settings/StorageHealthPanel'
import TagSettingsPanel from '../features/settings/TagSettingsPanel'
import PwaSettingsPanel from '../features/pwa/PwaSettingsPanel'
import SettingsSection from '../features/settings/SettingsSection'

const themes: Theme[] = ['light', 'dark', 'system']
const textSizes: TextSize[] = ['small', 'medium', 'large']

type SectionId =
  | 'appearance'
  | 'tags'
  | 'backup'
  | 'monthly-exports'
  | 'security'
  | 'storage'
  | 'offline'

const initialOpenSections: Record<SectionId, boolean> = {
  appearance: true,
  tags: false,
  backup: false,
  'monthly-exports': false,
  security: false,
  storage: false,
  offline: false,
}

function formatOption(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1)
}

export default function SettingsPage() {
  const { theme, setTheme, textSize, setTextSize } = useTheme()
  const location = useLocation()
  const focusBackup = Boolean(
    (location.state as { focusBackup?: boolean } | null)?.focusBackup,
  )
  const [openSections, setOpenSections] = useState<Record<SectionId, boolean>>(
    () => ({ ...initialOpenSections, backup: focusBackup }),
  )

  function setSectionOpen(id: SectionId, open: boolean) {
    setOpenSections((current) =>
      current[id] === open ? current : { ...current, [id]: open },
    )
  }

  useEffect(() => {
    if (!focusBackup || !openSections.backup) return
    const target = document.getElementById('backup')
    if (target && typeof target.scrollIntoView === 'function') {
      target.scrollIntoView({ block: 'start' })
    }
    target?.focus()
  }, [focusBackup, openSections.backup])

  return (
    <section className="settings-page" aria-labelledby="settings-title">
      <header className="settings-heading">
        <p className="eyebrow">BEAGLE PREFERENCES</p>
        <h1 id="settings-title">Settings</h1>
        <p className="intro-copy">Make Beagle comfortable to use.</p>
      </header>

      <SettingsSection
        id="appearance"
        title="Appearance"
        hint="Theme and text size"
        open={openSections.appearance}
        onOpenChange={(open) => setSectionOpen('appearance', open)}
      >
        <p className="settings-label">Theme</p>
        <div className="setting-options" role="group" aria-label="Theme">
          {themes.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={theme === option}
              className="setting-option"
              onClick={() => setTheme(option)}
            >
              {formatOption(option)}
            </button>
          ))}
        </div>
        <p className="settings-help">
          System follows your device’s appearance setting.
        </p>

        <p className="settings-label">Text size</p>
        <div className="setting-options" role="group" aria-label="Text size">
          {textSizes.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={textSize === option}
              className="setting-option"
              onClick={() => setTextSize(option)}
            >
              {formatOption(option)}
            </button>
          ))}
        </div>
      </SettingsSection>

      <SettingsSection
        id="tags"
        title="Symptoms and tags"
        hint="Add, edit, order, enable or remove tags"
        open={openSections.tags}
        onOpenChange={(open) => setSectionOpen('tags', open)}
      >
        <TagSettingsPanel />
      </SettingsSection>

      <SettingsSection
        id="backup"
        title="Backup and restore"
        hint="Full backup, restore and reminders"
        open={openSections.backup}
        onOpenChange={(open) => setSectionOpen('backup', open)}
      >
        <BackupSettingsPanel />
      </SettingsSection>

      <SettingsSection
        id="monthly-exports"
        title="Monthly exports"
        hint="Selected month JSON, CSV and PNG"
        open={openSections['monthly-exports']}
        onOpenChange={(open) => setSectionOpen('monthly-exports', open)}
      >
        <MonthlyExportSettingsPanel />
      </SettingsSection>

      <SettingsSection
        id="security"
        title="Security and recovery"
        hint="PIN, auto-lock and recovery key"
        open={openSections.security}
        onOpenChange={(open) => setSectionOpen('security', open)}
      >
        <SecuritySettingsPanel />
      </SettingsSection>

      <SettingsSection
        id="storage"
        title="Storage health"
        hint="Persistence, usage and backup dates"
        open={openSections.storage}
        onOpenChange={(open) => setSectionOpen('storage', open)}
      >
        <StorageHealthPanel />
      </SettingsSection>

      <SettingsSection
        id="offline"
        title="Offline, installation and updates"
        hint="Install app, offline cache and updates"
        open={openSections.offline}
        onOpenChange={(open) => setSectionOpen('offline', open)}
      >
        <PwaSettingsPanel />
      </SettingsSection>

      <p className="settings-future">Beagle version {APP_VERSION}</p>
    </section>
  )
}
