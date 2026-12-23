import { webcrypto } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  decryptJson,
  encryptJson,
  generateDataEncryptionKey,
  unwrapDataEncryptionKey,
  wrapDataEncryptionKey,
} from './encryption'
import {
  UnsupportedVaultVersionError,
  VaultIntegrityError,
} from '../storage/errors'

beforeEach(() => {
  vi.stubGlobal('crypto', webcrypto)
})

describe('Web Crypto encryption primitives', () => {
  it('rejects encryption with keys that do not meet the AES-256 contract', async () => {
    const key = await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 128 },
      true,
      ['encrypt', 'decrypt'],
    )
    await expect(
      encryptJson(key, { fixture: true }, ['record']),
    ).rejects.toThrow('AES-256-GCM')
  })
  it('round-trips Unicode JSON with a new 96-bit IV on every encryption', async () => {
    const key = await generateDataEncryptionKey()
    expect(key.algorithm).toMatchObject({ name: 'AES-GCM', length: 256 })
    const value = { note: 'Synthetic café 🌿', period: 'morning' }
    const first = await encryptJson(key, value, ['synthetic-record'])
    const second = await encryptJson(key, value, ['synthetic-record'])
    expect(first.iv.byteLength).toBe(12)
    expect(new Uint8Array(first.iv)).not.toEqual(new Uint8Array(second.iv))
    expect(await decryptJson(key, first, ['synthetic-record'])).toEqual(value)
    expect(await decryptJson(key, second, ['synthetic-record'])).toEqual(value)
    expect(new TextDecoder().decode(first.ciphertext)).not.toContain(value.note)
  })

  it('rejects incorrect keys, changed context and corrupt payloads without exposing content', async () => {
    const key = await generateDataEncryptionKey()
    const otherKey = await generateDataEncryptionKey()
    const payload = await encryptJson(
      key,
      { note: 'Synthetic private fixture' },
      ['record-a'],
    )
    await expect(
      decryptJson(otherKey, payload, ['record-a']),
    ).rejects.toBeInstanceOf(VaultIntegrityError)
    await expect(
      decryptJson(key, payload, ['record-b']),
    ).rejects.toBeInstanceOf(VaultIntegrityError)
    const corrupted = structuredClone(payload)
    new Uint8Array(corrupted.ciphertext)[0] ^= 1
    await expect(
      decryptJson(key, corrupted, ['record-a']),
    ).rejects.toBeInstanceOf(VaultIntegrityError)
    await expect(
      decryptJson(key, { ...payload, iv: new ArrayBuffer(0) }, ['record-a']),
    ).rejects.toBeInstanceOf(VaultIntegrityError)
    await expect(
      decryptJson(
        key,
        { ...payload, formatVersion: 2 } as unknown as typeof payload,
        ['record-a'],
      ),
    ).rejects.toBeInstanceOf(UnsupportedVaultVersionError)
    expect(await decryptJson(key, payload, ['record-a'])).toEqual({
      note: 'Synthetic private fixture',
    })
  })

  it('wraps one DEK independently and unwraps non-exportable session keys', async () => {
    const key = await generateDataEncryptionKey()
    const wrappingKey = await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      false,
      ['wrapKey', 'unwrapKey'],
    )
    const otherWrappingKey = await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      false,
      ['wrapKey', 'unwrapKey'],
    )
    const payload = await encryptJson(key, { fixture: true }, ['record'])
    const first = await wrapDataEncryptionKey(key, wrappingKey, [
      'synthetic-vault',
      'credential-one',
    ])
    const second = await wrapDataEncryptionKey(key, otherWrappingKey, [
      'synthetic-vault',
      'credential-two',
    ])
    const firstKey = await unwrapDataEncryptionKey(wrappingKey, first, [
      'synthetic-vault',
      'credential-one',
    ])
    const secondKey = await unwrapDataEncryptionKey(otherWrappingKey, second, [
      'synthetic-vault',
      'credential-two',
    ])
    expect(firstKey.extractable).toBe(false)
    await expect(crypto.subtle.exportKey('raw', firstKey)).rejects.toThrow()
    expect(await decryptJson(firstKey, payload, ['record'])).toEqual({
      fixture: true,
    })
    expect(await decryptJson(secondKey, payload, ['record'])).toEqual({
      fixture: true,
    })
    const rewrappable = await unwrapDataEncryptionKey(
      wrappingKey,
      first,
      ['synthetic-vault', 'credential-one'],
      'rewrap',
    )
    const replacement = await wrapDataEncryptionKey(
      rewrappable,
      otherWrappingKey,
      ['synthetic-vault', 'replacement'],
    )
    const replacementKey = await unwrapDataEncryptionKey(
      otherWrappingKey,
      replacement,
      ['synthetic-vault', 'replacement'],
    )
    expect(await decryptJson(replacementKey, payload, ['record'])).toEqual({
      fixture: true,
    })
    await expect(
      unwrapDataEncryptionKey(otherWrappingKey, first, [
        'synthetic-vault',
        'credential-one',
      ]),
    ).rejects.toBeInstanceOf(VaultIntegrityError)
    await expect(
      unwrapDataEncryptionKey(wrappingKey, first, [
        'synthetic-vault',
        'credential-two',
      ]),
    ).rejects.toBeInstanceOf(VaultIntegrityError)
  })
})
