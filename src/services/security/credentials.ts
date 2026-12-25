import {
  bufferByteLength,
  unwrapDataEncryptionKey,
  wrapDataEncryptionKey,
  type EncryptedPayload,
} from './encryption'
import { PinFormatError, RecoveryKeyFormatError } from './errors'
import { recoveryKeyKdfInput, normalizeRecoveryKey } from './recovery-key'
import {
  UnsupportedVaultVersionError,
  VaultIntegrityError,
} from '../storage/errors'

export const CREDENTIAL_FORMAT_VERSION = 1
export const PIN_PATTERN = /^\d{6}$/
export const PBKDF2_ITERATIONS = 600_000
export const CREDENTIAL_SALT_BYTES = 16
export const MIN_KDF_ITERATIONS = 100_000
export const MAX_KDF_ITERATIONS = 5_000_000

export interface KdfParameters {
  algorithm: 'PBKDF2'
  hash: 'SHA-256'
  derivedKey: 'AES-256-GCM'
  iterations: number
}

export const PRODUCTION_KDF_PARAMETERS: KdfParameters = {
  algorithm: 'PBKDF2',
  hash: 'SHA-256',
  derivedKey: 'AES-256-GCM',
  iterations: PBKDF2_ITERATIONS,
}

export interface WrappedCredential {
  salt: ArrayBuffer
  wrappedKey: EncryptedPayload
}

export interface CredentialMetadata {
  id: 'credentials'
  formatVersion: typeof CREDENTIAL_FORMAT_VERSION
  vaultId: string
  kdf: KdfParameters
  pin: WrappedCredential
  recovery: WrappedCredential
  failedAttempts: number
  nextAllowedAttemptAt?: number
}

const opaqueId =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function validatePin(pin: string): void {
  if (!PIN_PATTERN.test(pin)) throw new PinFormatError()
}

export function isRecoveryKeyFormatError(error: unknown): boolean {
  return error instanceof RecoveryKeyFormatError
}

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new VaultIntegrityError()
  }
  return value as Record<string, unknown>
}

export function validateKdfParameters(value: unknown): KdfParameters {
  const kdf = record(value)
  if (
    kdf.algorithm !== 'PBKDF2' ||
    kdf.hash !== 'SHA-256' ||
    kdf.derivedKey !== 'AES-256-GCM' ||
    typeof kdf.iterations !== 'number' ||
    !Number.isSafeInteger(kdf.iterations) ||
    kdf.iterations < MIN_KDF_ITERATIONS ||
    kdf.iterations > MAX_KDF_ITERATIONS
  ) {
    throw new VaultIntegrityError()
  }
  return {
    algorithm: 'PBKDF2',
    hash: 'SHA-256',
    derivedKey: 'AES-256-GCM',
    iterations: kdf.iterations,
  }
}

export function validateWrappedCredential(value: unknown): WrappedCredential {
  const wrapped = record(value)
  const saltLength = bufferByteLength(wrapped.salt)
  if (saltLength !== CREDENTIAL_SALT_BYTES) throw new VaultIntegrityError()
  const payload = record(wrapped.wrappedKey)
  if (payload.formatVersion !== 1) throw new UnsupportedVaultVersionError()
  const ivLength = bufferByteLength(payload.iv)
  const ciphertextLength = bufferByteLength(payload.ciphertext)
  if (ivLength !== 12 || ciphertextLength === null || ciphertextLength < 16) {
    throw new VaultIntegrityError()
  }
  return {
    salt: wrapped.salt as ArrayBuffer,
    wrappedKey: {
      formatVersion: 1,
      iv: payload.iv as ArrayBuffer,
      ciphertext: payload.ciphertext as ArrayBuffer,
    },
  }
}

export function validateCredentialMetadata(value: unknown): CredentialMetadata {
  const metadata = record(value)
  if (metadata.formatVersion !== CREDENTIAL_FORMAT_VERSION) {
    throw new UnsupportedVaultVersionError()
  }
  if (
    metadata.id !== 'credentials' ||
    typeof metadata.vaultId !== 'string' ||
    !opaqueId.test(metadata.vaultId)
  ) {
    throw new VaultIntegrityError()
  }
  if (
    typeof metadata.failedAttempts !== 'number' ||
    !Number.isSafeInteger(metadata.failedAttempts) ||
    metadata.failedAttempts < 0 ||
    (metadata.nextAllowedAttemptAt !== undefined &&
      (typeof metadata.nextAllowedAttemptAt !== 'number' ||
        !Number.isFinite(metadata.nextAllowedAttemptAt) ||
        metadata.nextAllowedAttemptAt < 0))
  ) {
    throw new VaultIntegrityError()
  }
  const validated: CredentialMetadata = {
    id: 'credentials',
    formatVersion: CREDENTIAL_FORMAT_VERSION,
    vaultId: metadata.vaultId,
    kdf: validateKdfParameters(metadata.kdf),
    pin: validateWrappedCredential(metadata.pin),
    recovery: validateWrappedCredential(metadata.recovery),
    failedAttempts: metadata.failedAttempts,
  }
  if (typeof metadata.nextAllowedAttemptAt === 'number') {
    validated.nextAllowedAttemptAt = metadata.nextAllowedAttemptAt
  }
  return validated
}

export function credentialContext(
  vaultId: string,
  kind: 'pin' | 'recovery',
): readonly [string, string, 'pin' | 'recovery'] {
  return ['credential', vaultId, kind]
}

export async function deriveKek(
  passphrase: string,
  salt: ArrayBuffer,
  kdf: KdfParameters,
): Promise<CryptoKey> {
  const validated = validateKdfParameters(kdf)
  if (bufferByteLength(salt) !== CREDENTIAL_SALT_BYTES) {
    throw new VaultIntegrityError()
  }
  const input = new TextEncoder().encode(passphrase)
  let material: CryptoKey
  try {
    material = await crypto.subtle.importKey('raw', input, 'PBKDF2', false, [
      'deriveKey',
    ])
  } finally {
    input.fill(0)
  }
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      hash: validated.hash,
      salt,
      iterations: validated.iterations,
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey'],
  )
}

function randomSalt(): ArrayBuffer {
  return crypto.getRandomValues(new Uint8Array(CREDENTIAL_SALT_BYTES)).buffer
}

export async function createWrappedCredential(
  dek: CryptoKey,
  passphrase: string,
  kdf: KdfParameters,
  context: readonly (string | number)[],
): Promise<WrappedCredential> {
  const salt = randomSalt()
  const kek = await deriveKek(passphrase, salt, kdf)
  return {
    salt,
    wrappedKey: await wrapDataEncryptionKey(dek, kek, context),
  }
}

export async function unwrapCredentialKey(
  wrapped: WrappedCredential,
  passphrase: string,
  kdf: KdfParameters,
  context: readonly (string | number)[],
  purpose: 'session' | 'rewrap' = 'session',
): Promise<CryptoKey> {
  const kek = await deriveKek(passphrase, wrapped.salt, kdf)
  return unwrapDataEncryptionKey(kek, wrapped.wrappedKey, context, purpose)
}

export async function createCredentialSetup({
  vaultId,
  pin,
  recoveryKey,
  dek,
}: {
  vaultId: string
  pin: string
  recoveryKey: string
  dek: CryptoKey
}): Promise<{ metadata: CredentialMetadata; sessionKey: CryptoKey }> {
  validatePin(pin)
  if (!opaqueId.test(vaultId)) throw new VaultIntegrityError()
  const normalizedRecoveryKey = normalizeRecoveryKey(recoveryKey)
  const kdf = { ...PRODUCTION_KDF_PARAMETERS }
  const pinSalt = randomSalt()
  const recoverySalt = randomSalt()
  const pinKek = await deriveKek(pin, pinSalt, kdf)
  const recoveryKek = await deriveKek(
    recoveryKeyKdfInput(normalizedRecoveryKey),
    recoverySalt,
    kdf,
  )
  const pinWrappedKey = await wrapDataEncryptionKey(
    dek,
    pinKek,
    credentialContext(vaultId, 'pin'),
  )
  const recoveryWrappedKey = await wrapDataEncryptionKey(
    dek,
    recoveryKek,
    credentialContext(vaultId, 'recovery'),
  )
  const sessionKey = await unwrapDataEncryptionKey(
    pinKek,
    pinWrappedKey,
    credentialContext(vaultId, 'pin'),
    'session',
  )
  return {
    metadata: {
      id: 'credentials',
      formatVersion: CREDENTIAL_FORMAT_VERSION,
      vaultId,
      kdf,
      pin: { salt: pinSalt, wrappedKey: pinWrappedKey },
      recovery: { salt: recoverySalt, wrappedKey: recoveryWrappedKey },
      failedAttempts: 0,
    },
    sessionKey,
  }
}

export function pinRetryDelayMs(failedAttempts: number): number {
  if (failedAttempts <= 3) return 0
  if (failedAttempts === 4) return 5_000
  if (failedAttempts === 5) return 15_000
  if (failedAttempts === 6) return 30_000
  if (failedAttempts === 7) return 60_000
  return 300_000
}
