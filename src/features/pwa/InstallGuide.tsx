import { useState } from 'react'
import { usePwa } from '../../app/PwaProvider'

export default function InstallGuide({
  firstVisit = false,
  onDismiss,
}: {
  firstVisit?: boolean
  onDismiss?: () => void
}) {
  const { installPromptAvailable, installed, promptInstall } = usePwa()
  const [message, setMessage] = useState('')

  async function install() {
    const outcome = await promptInstall()
    if (outcome === 'accepted') {
      setMessage('Install accepted. Launch Beagle from your home screen.')
    } else if (outcome === 'dismissed') {
      setMessage(
        'Install was dismissed. You can use Chrome’s menu or the address-bar install control later.',
      )
    } else {
      setMessage(
        'The automatic install prompt is unavailable here. Use Chrome’s menu → Add to Home screen or the address-bar install control.',
      )
    }
  }

  return (
    <section
      className={`install-guide${firstVisit ? ' install-guide-first-visit' : ''}`}
      aria-labelledby={
        firstVisit ? 'first-visit-install-title' : 'settings-install-title'
      }
    >
      <div className="install-guide-heading">
        <div>
          <p className="eyebrow">INSTALLATION GUIDE</p>
          <h2
            id={
              firstVisit
                ? 'first-visit-install-title'
                : 'settings-install-title'
            }
          >
            Install Beagle on your phone
          </h2>
        </div>
        {onDismiss && (
          <button type="button" className="today-button" onClick={onDismiss}>
            {firstVisit ? 'Not now' : 'Hide guide'}
          </button>
        )}
      </div>
      <p>
        Installing adds Beagle to your home screen and lets it open and work
        offline after the first successful load.
      </p>
      <ol className="install-guide-steps">
        <li>Open the Beagle website in Android Chrome or desktop Chrome.</li>
        <li>
          Install through Chrome’s install prompt, or open the browser menu and
          choose <strong>Add to Home screen</strong>.
        </li>
        <li>Launch Beagle from your home screen.</li>
        <li>
          Beagle works offline after its first successful load. Updates need an
          internet connection.
        </li>
        <li>
          On first setup, create a six-digit PIN and save the recovery key
          somewhere safe. If you lose both the PIN and recovery key, encrypted
          data cannot be recovered.
        </li>
      </ol>
      {installed ? (
        <p role="status">Beagle is installed on this device.</p>
      ) : installPromptAvailable ? (
        <button type="button" className="primary-button" onClick={install}>
          Install app
        </button>
      ) : (
        <p className="settings-help">
          If an install button is not shown, use Chrome’s menu → Add to Home
          screen, or the install icon in the address bar on desktop Chrome.
        </p>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  )
}
