import {
  VaultIntegrityError,
  UnsupportedVaultVersionError,
} from '../storage/errors'

export const ENCRYPTION_FORMAT_VERSION = 1

export interface EncryptedPayload {
  formatVersion: typeof ENCRYPTION_FORMAT_VERSION
  iv: ArrayBuffer
  ciphertext: ArrayBuffer
}

const encoder = new TextEncoder()
const arrayBufferByteLength = Object.getOwnPropertyDescriptor(
  ArrayBuffer.prototype,
  'byteLength',
)!.get!

export function bufferByteLength(value: unknown): number | null {
  try {
    // The intrinsic getter accepts genuine ArrayBuffers from other realms too;
    // instanceof does not (e.g. Web Crypto/structured-clone in test runtimes).
    return arrayBufferByteLength.call(value) as number
  } catch {
    return null
  }
}

function additionalData(
  context: readonly (string | number)[],
): Uint8Array<ArrayBuffer> {
  return encoder.encode(
    JSON.stringify(['beagle', ENCRYPTION_FORMAT_VERSION, ...context]),
  )
}

function parameters(
  context: readonly (string | number)[],
  iv: ArrayBuffer,
): AesGcmParams {
  return {
    name: 'AES-GCM',
    iv,
    additionalData: additionalData(context),
    tagLength: 128,
  }
}

function requireAes256Key(key: CryptoKey, usage: KeyUsage) {
  const algorithm = key?.algorithm as AesKeyAlgorithm | undefined
  if (
    key?.type !== 'secret' ||
    algorithm?.name !== 'AES-GCM' ||
    algorithm.length !== 256 ||
    !key.usages.includes(usage)
  ) {
    throw new Error('An AES-256-GCM key with the required usage is needed.')
  }
}

function validPayload(payload: EncryptedPayload) {
  if (!payload || payload.formatVersion !== ENCRYPTION_FORMAT_VERSION)
    throw new UnsupportedVaultVersionError()
  const length = bufferByteLength(payload.ciphertext)
  if (bufferByteLength(payload.iv) !== 12 || length === null || length < 16) {
    throw new VaultIntegrityError()
  }
}

/** Setup-only: exportable so the DEK can be wrapped, never persisted in plaintext. */
export async function generateDataEncryptionKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
    'decrypt',
  ])
}

export async function encryptJson(
  key: CryptoKey,
  value: unknown,
  context: readonly (string | number)[],
): Promise<EncryptedPayload> {
  requireAes256Key(key, 'encrypt')
  const plaintext = encoder.encode(JSON.stringify(value))
  const iv = crypto.getRandomValues(new Uint8Array(12)).buffer
  try {
    const ciphertext = await crypto.subtle.encrypt(
      parameters(context, iv),
      key,
      plaintext,
    )
    return { formatVersion: ENCRYPTION_FORMAT_VERSION, iv, ciphertext }
  } finally {
    plaintext.fill(0)
  }
}

export async function decryptJson(
  key: CryptoKey,
  payload: EncryptedPayload,
  context: readonly (string | number)[],
): Promise<unknown> {
  validPayload(payload)
  let plaintext: Uint8Array<ArrayBuffer> | undefined
  try {
    requireAes256Key(key, 'decrypt')
    plaintext = new Uint8Array(
      await crypto.subtle.decrypt(
        parameters(context, payload.iv),
        key,
        payload.ciphertext,
      ),
    )
    return JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(plaintext),
    ) as unknown
  } catch {
    throw new VaultIntegrityError()
  } finally {
    plaintext?.fill(0)
  }
}

export async function wrapDataEncryptionKey(
  key: CryptoKey,
  wrappingKey: CryptoKey,
  context: readonly (string | number)[],
): Promise<EncryptedPayload> {
  requireAes256Key(key, 'encrypt')
  requireAes256Key(wrappingKey, 'wrapKey')
  const iv = crypto.getRandomValues(new Uint8Array(12)).buffer
  const ciphertext = await crypto.subtle.wrapKey(
    'raw',
    key,
    wrappingKey,
    parameters(['key-wrap', ...context], iv),
  )
  return { formatVersion: ENCRYPTION_FORMAT_VERSION, iv, ciphertext }
}

/** Rewrapping is a short-lived authenticated operation, not a session-key mode. */
export async function unwrapDataEncryptionKey(
  wrappingKey: CryptoKey,
  payload: EncryptedPayload,
  context: readonly (string | number)[],
  purpose: 'session' | 'rewrap' = 'session',
): Promise<CryptoKey> {
  validPayload(payload)
  try {
    requireAes256Key(wrappingKey, 'unwrapKey')
    return await crypto.subtle.unwrapKey(
      'raw',
      payload.ciphertext,
      wrappingKey,
      parameters(['key-wrap', ...context], payload.iv),
      { name: 'AES-GCM', length: 256 },
      purpose === 'rewrap',
      ['encrypt', 'decrypt'],
    )
  } catch {
    throw new VaultIntegrityError()
  }
}
