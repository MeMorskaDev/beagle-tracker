export class BackupError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BackupError'
  }
}

export class BackupValidationError extends BackupError {
  constructor(
    message = 'This file is not a valid Beagle backup. No data was changed.',
  ) {
    super(message)
    this.name = 'BackupValidationError'
  }
}

export class UnsupportedBackupVersionError extends BackupError {
  constructor() {
    super(
      'This backup format version is not supported by this version of Beagle. No data was changed.',
    )
    this.name = 'UnsupportedBackupVersionError'
  }
}

export class BackupPasswordError extends BackupError {
  constructor(message = 'Use a backup password of at least 8 characters.') {
    super(message)
    this.name = 'BackupPasswordError'
  }
}

export class BackupDecryptionError extends BackupError {
  constructor() {
    super(
      'Incorrect backup password or damaged backup file. No data was changed.',
    )
    this.name = 'BackupDecryptionError'
  }
}
