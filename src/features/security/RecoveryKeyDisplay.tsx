import { useState } from 'react'

export async function copyRecoveryKey(key: string): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) return false
    await navigator.clipboard.writeText(key)
    return true
  } catch {
    return false
  }
}

export function downloadRecoveryKey(key: string): void {
  const contents = [
    'Beagle recovery key',
    '',
    key,
    '',
    'Keep this key private. Anyone with this key can unlock your encrypted Beagle data.',
    'Beagle cannot recover your data if both the PIN and this key are lost.',
    '',
  ].join('\n')
  const url = URL.createObjectURL(new Blob([contents], { type: 'text/plain' }))
  try {
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'beagle-recovery-key.txt'
    anchor.click()
  } finally {
    URL.revokeObjectURL(url)
  }
}

export default function RecoveryKeyDisplay({
  recoveryKey,
}: {
  recoveryKey: string
}) {
  const [message, setMessage] = useState('')

  async function copy() {
    const copied = await copyRecoveryKey(recoveryKey)
    setMessage(
      copied
        ? 'Copied recovery key to the clipboard.'
        : 'Clipboard is unavailable. Select the key and copy it manually.',
    )
  }

  function download() {
    try {
      downloadRecoveryKey(recoveryKey)
      setMessage('Downloaded beagle-recovery-key.txt.')
    } catch {
      setMessage('The key could not be downloaded. Copy it manually.')
    }
  }

  return (
    <div className="recovery-key-display">
      <label htmlFor="recovery-key-value">Recovery key (save now)</label>
      <textarea
        id="recovery-key-value"
        className="benchmark-report recovery-key-value"
        rows={3}
        readOnly
        value={recoveryKey}
      />
      <div className="setting-options">
        <button type="button" className="today-button" onClick={copy}>
          Copy recovery key
        </button>
        <button type="button" className="today-button" onClick={download}>
          Download recovery key
        </button>
      </div>
      {message && (
        <p className="settings-help" role="status">
          {message}
        </p>
      )}
    </div>
  )
}
