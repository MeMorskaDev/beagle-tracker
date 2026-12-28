import { useState } from 'react'
import { usePwa } from '../../app/PwaProvider'

export default function UpdateNotice() {
  const { updateState, applyUpdate } = usePwa()
  const [dismissedUpdateId, setDismissedUpdateId] = useState<number | null>(
    null,
  )
  const [dismissedOffline, setDismissedOffline] = useState(false)
  const updateDismissed =
    dismissedUpdateId !== null &&
    dismissedUpdateId === updateState.updateReadyId

  if (updateState.updateReady && !updateDismissed) {
    return (
      <div className="update-notice" role="status" aria-live="polite">
        <p>
          {updateState.applying
            ? 'Waiting for pending changes before restarting to update…'
            : 'A new version of Beagle is ready.'}
        </p>
        <div className="update-notice-actions">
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
          <button
            type="button"
            className="today-button"
            disabled={updateState.applying}
            onClick={() =>
              setDismissedUpdateId(updateState.updateReadyId ?? null)
            }
          >
            Later
          </button>
        </div>
        {updateState.applyError && (
          <p className="vault-error" role="alert">
            {updateState.applyError}
          </p>
        )}
      </div>
    )
  }

  if (updateState.offlineReady && !dismissedOffline) {
    return (
      <div className="offline-notice" role="status">
        <p>Beagle is ready to use offline.</p>
        <button
          type="button"
          className="today-button"
          onClick={() => setDismissedOffline(true)}
        >
          Dismiss
        </button>
      </div>
    )
  }

  return null
}
