import { useTheme, type TextSize, type Theme } from '../app/ThemeProvider'

const themes: Theme[] = ['light', 'dark', 'system']
const textSizes: TextSize[] = ['small', 'medium', 'large']

function formatOption(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1)
}

export default function SettingsPage() {
  const { theme, setTheme, textSize, setTextSize } = useTheme()

  return (
    <section className="settings-page" aria-labelledby="settings-title">
      <header className="settings-heading">
        <p className="eyebrow">BEAGLE PREFERENCES</p>
        <h1 id="settings-title">Settings</h1>
        <p className="intro-copy">Make Beagle comfortable to use.</p>
      </header>

      <fieldset className="settings-group">
        <legend>Appearance</legend>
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
      </fieldset>

      <p className="settings-future">
        Security, storage health and backup controls will be introduced in their
        planned phases.
      </p>
    </section>
  )
}
