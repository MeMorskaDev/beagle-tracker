export class VaultIntegrityError extends Error {
  constructor() {
    super(
      'Encrypted data could not be verified. Existing data has not been replaced.',
    )
    this.name = 'VaultIntegrityError'
  }
}

export class UnsupportedVaultVersionError extends Error {
  constructor() {
    super(
      'This data uses an unsupported version. Use a compatible Beagle version; do not reset storage.',
    )
    this.name = 'UnsupportedVaultVersionError'
  }
}

export class VaultConflictError extends Error {
  constructor() {
    super(
      'Data changed in another session. Keep your edits and reopen the latest data before trying again.',
    )
    this.name = 'VaultConflictError'
  }
}

export class VaultNotInitializedError extends Error {
  constructor() {
    super('Encrypted storage has not been set up.')
    this.name = 'VaultNotInitializedError'
  }
}

export class VaultAlreadyExistsError extends Error {
  constructor() {
    super('Existing encrypted data must not be replaced by setup.')
    this.name = 'VaultAlreadyExistsError'
  }
}

export class VaultStorageError extends Error {
  constructor(readonly reason: 'quota' | 'unavailable' | 'transaction') {
    super(
      reason === 'quota'
        ? 'Device storage is full. Changes have not been saved.'
        : reason === 'unavailable'
          ? 'Encrypted device storage is unavailable. Existing data has not been reset.'
          : 'The storage transaction failed. Changes have not been saved.',
    )
    this.name = 'VaultStorageError'
  }
}

export function storageError(error: unknown): VaultStorageError {
  const name =
    typeof error === 'object' && error !== null && 'name' in error
      ? error.name
      : ''
  return new VaultStorageError(
    name === 'QuotaExceededError' ? 'quota' : 'transaction',
  )
}
