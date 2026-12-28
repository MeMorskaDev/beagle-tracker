import { useState } from 'react'
import { usePwa } from '../../app/PwaProvider'
import { PLATFORM_TARGET } from '../../config/platform-target'
import { formatBackupTimestamp } from '../backup/format'
import InstallGuide from './InstallGuide'

function offlineSummary(
  state: ReturnType<typeof usePwa>['updateState'],
): string {
  if (state.registration === 'registered') {
    return state.offlineReady
      ? 'Offline support is ready. The app shell and public tag configuration are cached; personal data stays in encrypted device storage.'
      : 'Offline support is being prepared for this device.'
  }
  if (state.registration === 'pending') return 'Preparing offline support…'
  if (state.registration === 'disabled') {
    return 'Offline support is not registered in this development server build. Use the production build to test offline use.'
  }
  if (state.registration === 'failed') {
    return (
      state.error ??
      'Offline support could not be enabled. Beagle will keep working while online.'
    )
  }
  return 'Offline installation is unavailable in this browser. Beagle still works while online.'
}

export default function PwaSettingsPanel() {
  const {
    updateState,
    online,
    installPromptAvailable,
    installed,
    checkForUpdates,
    applyUpdate,
  } = usePwa()
  const [showGuide, setShowGuide] = useState(false)
  const [checkMessage, setCheckMessage] = useState('')
  const canCheck =
    updateState.registration === 'registered' && !updateState.checking && online

  async function check() {
    setCheckMessage('')
    await checkForUpdates()
    setCheckMessage('Update check finished.')
  }

  return (
    <fieldset className="settings-group pwa-settings">
      <legend>Offline, installation and updates</legend>
      <p className="settings-help">
        Beagle caches only the application shell, public tag configuration,
        manifest and icons for offline use. Observations, backups, PINs,
        recovery keys and decrypted data are never stored in Cache Storage.
      </p>
      <p>
        Offline support:{' '}
        <strong>
          {updateState.registration === 'registered'
            ? updateState.offlineReady
              ? 'Ready'
              : 'Preparing'
            : updateState.registration === 'pending'
              ? 'Preparing'
              : updateState.registration === 'failed'
                ? 'Error'
                : 'Unavailable'}
        </strong>
      </p>
      <p className="settings-help">{offlineSummary(updateState)}</p>
      <p>
        Connection: <strong>{online ? 'Online' : 'Offline'}</strong>
        {!online &&
          ' — using the last successfully cached app and configuration.'}
      </p>
      {updateState.support === 'unsupported' && (
        <p className="settings-help" role="status">
          Offline installation and update checks are not supported by this
          browser. The tracker still works while online.
        </p>
      )}

      <div className="pwa-update-section">
        <p className="settings-label">Application updates</p>
        <p>
          Update status:{' '}
          <strong>
            {updateState.updateReady
              ? 'Update ready'
              : updateState.checking
                ? 'Checking…'
                : updateState.checkError
                  ? 'Check failed'
                  : 'Up to date'}
          </strong>
        </p>
        <p className="settings-help">
          Last checked:{' '}
          {formatBackupTimestamp(
            updateState.lastCheckedAt
              ? new Date(updateState.lastCheckedAt).toISOString()
              : undefined,
            'Not checked yet',
          )}
          . Updates are checked at launch and periodically while online.
        </p>
        {updateState.checkError && (
          <p className="vault-error" role="alert">
            {updateState.checkError}
          </p>
        )}
        {updateState.applyError && (
          <p className="vault-error" role="alert">
            {updateState.applyError}
          </p>
        )}
        {checkMessage && <p role="status">{checkMessage}</p>}
        <div className="pwa-action-row">
          <button
            type="button"
            className="today-button"
            disabled={!canCheck}
            onClick={() => {
              void check()
            }}
          >
            {updateState.checking
              ? 'Checking for updates…'
              : 'Check for updates'}
          </button>
          {updateState.updateReady && (
            <button
              type="button"
              className="primary-button"
              disabled={updateState.applying}
              onClick={() => {
                void applyUpdate()
              }}
            >
              {updateState.applying ? 'Preparing update…' : 'Restart to update'}
            </button>
          )}
        </div>
        <p className="settings-help">
          Updates are downloaded in the background and are applied only after
          you confirm and pending changes have finished saving.
        </p>
      </div>

      <div className="pwa-install-section">
        <p className="settings-label">Installation</p>
        <p className="settings-help">
          Compatibility baseline: {PLATFORM_TARGET.label} and desktop Chrome.
          Keep Chrome updated.
        </p>
        {installed ? (
          <p>Beagle is installed on this device.</p>
        ) : (
          <>
            {installPromptAvailable && (
              <p className="settings-help">
                Chrome can install Beagle now using the installation guide.
              </p>
            )}
            <button
              type="button"
              className="today-button"
              aria-expanded={showGuide}
              onClick={() => setShowGuide((value) => !value)}
            >
              {showGuide ? 'Hide installation guide' : 'Installation guide'}
            </button>
          </>
        )}
        {showGuide && <InstallGuide onDismiss={() => setShowGuide(false)} />}
      </div>
    </fieldset>
  )
}
