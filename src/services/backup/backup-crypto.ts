import {
  CREDENTIAL_SALT_BYTES,
  PRODUCTION_KDF_PARAMETERS,
  validateKdfParameters,
  type KdfParameters,
} from '../security/credentials'
import { bufferByteLength } from '../security/encryption'
import { BackupPasswordError, BackupValidationError } from './errors'

export const BACKUP_KDF_PARAMETERS: KdfParameters = {
  ...PRODUCTION_KDF_PARAMETERS,
}
export const MIN_BACKUP_PASSWORD_LENGTH = 8
export const BACKUP_SALT_BYTES = CREDENTIAL_SALT_BYTES

export function validateNewBackupPassword(password: string): void {
  if (password.length < MIN_BACKUP_PASSWORD_LENGTH) {
    throw new BackupPasswordError()
  }
}

export function requireImportPassword(password: string): void {
  if (!password) {
    throw new BackupPasswordError('Enter the backup password.')
  }
}

export function randomBackupSalt(): ArrayBuffer {
  return crypto.getRandomValues(new Uint8Array(BACKUP_SALT_BYTES)).buffer
}

export async function deriveBackupKey(
  password: string,
  salt: ArrayBuffer,
  kdf: KdfParameters,
): Promise<CryptoKey> {
  if (!password) throw new BackupPasswordError('Enter the backup password.')
  let validated: KdfParameters
  try {
    validated = validateKdfParameters(kdf)
  } catch {
    throw new BackupValidationError()
  }
  if (bufferByteLength(salt) !== BACKUP_SALT_BYTES) {
    throw new BackupValidationError()
  }
  const input = new TextEncoder().encode(password)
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
    ['encrypt', 'decrypt'],
  )
}

export function bytesToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  const chunkSize = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
  }
  return btoa(binary)
}

export function base64ToBytes(value: unknown): ArrayBuffer | null {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length % 4 !== 0 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
      value,
    )
  ) {
    return null
  }
  try {
    const binary = atob(value)
    const bytes = new Uint8Array(binary.length)
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index)
    }
    return bytes.buffer
  } catch {
    return null
  }
}
