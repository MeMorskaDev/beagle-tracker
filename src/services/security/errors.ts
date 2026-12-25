export class PinFormatError extends Error {
  constructor() {
    super('Enter exactly six numeric digits.')
    this.name = 'PinFormatError'
  }
}

export class InvalidPinError extends Error {
  constructor(
    readonly attempts: number,
    readonly nextAllowedAttemptAt?: number,
  ) {
    super('Incorrect PIN.')
    this.name = 'InvalidPinError'
  }
}

export class RetryThrottleError extends Error {
  constructor(readonly retryAfterMs: number) {
    super('Too many incorrect attempts.')
    this.name = 'RetryThrottleError'
  }
}

export class InvalidRecoveryKeyError extends Error {
  constructor() {
    super('Recovery key did not unlock this data.')
    this.name = 'InvalidRecoveryKeyError'
  }
}

export class RecoveryKeyFormatError extends Error {
  constructor(readonly reason: 'format' | 'checksum') {
    super('Recovery key is invalid. Check the characters and checksum.')
    this.name = 'RecoveryKeyFormatError'
  }
}

export class SessionConflictError extends Error {
  constructor() {
    super(
      'Another Beagle tab is already unlocked. Lock or close the other tab, then try again.',
    )
    this.name = 'SessionConflictError'
  }
}

export class CredentialLockedError extends Error {
  constructor() {
    super('The encrypted session is locked.')
    this.name = 'CredentialLockedError'
  }
}
