import { webcrypto } from 'node:crypto'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { RecoveryKeyFormatError } from './errors'
import {
  encodeRecoveryKey,
  generateRecoveryKey,
  normalizeRecoveryKey,
  RECOVERY_KEY_ENTROPY_BYTES,
  recoveryKeyChecksum,
  recoveryKeyKdfInput,
} from './recovery-key'

beforeAll(() => {
  vi.stubGlobal('crypto', webcrypto)
})

describe('recovery key encoding and checksum', () => {
  it('uses the standard CRC-16/CCITT-FALSE check value', () => {
    expect(recoveryKeyChecksum(new TextEncoder().encode('123456789'))).toBe(
      0x29b1,
    )
  })

  it('generates a canonical 160-bit key in nine four-character groups', () => {
    const first = generateRecoveryKey()
    const second = generateRecoveryKey()
    expect(first).not.toBe(second)
    expect(first).toMatch(
      /^[0-9A-HJKMNP-TV-Z]{4}(?:-[0-9A-HJKMNP-TV-Z]{4}){8}$/,
    )
    expect(first.replaceAll('-', '')).toHaveLength(36)
    expect(normalizeRecoveryKey(first)).toBe(first)
  })

  it('normalizes case, separators and Crockford aliases', () => {
    const key = encodeRecoveryKey(
      Uint8Array.from({ length: RECOVERY_KEY_ENTROPY_BYTES }, (_, i) => i),
    )
    const noisy = key.toLowerCase().replaceAll('-', ' ')
    expect(normalizeRecoveryKey(` ${noisy} `)).toBe(key)
    const withAliases = key
      .replaceAll('1', 'i')
      .replace(/0/g, 'O')
      .replace(/1/g, 'L')
    expect(normalizeRecoveryKey(withAliases)).toBe(key)
    expect(recoveryKeyKdfInput(noisy)).toBe(key.replaceAll('-', ''))
  })

  it('rejects malformed keys, invalid characters and checksum changes', () => {
    const key = generateRecoveryKey()
    expect(() => normalizeRecoveryKey(`${key}A`)).toThrow(
      RecoveryKeyFormatError,
    )
    expect(() => normalizeRecoveryKey(key.replace(/^./, 'U'))).toThrow(
      RecoveryKeyFormatError,
    )
    const checksumStart = key.length - 4
    const replacement = key[checksumStart] === 'A' ? 'B' : 'A'
    const wrongChecksum =
      key.slice(0, checksumStart) + replacement + key.slice(checksumStart + 1)
    expect(() => normalizeRecoveryKey(wrongChecksum)).toThrow(
      RecoveryKeyFormatError,
    )
    try {
      normalizeRecoveryKey(wrongChecksum)
    } catch (error) {
      expect(error).toMatchObject({ reason: 'checksum' })
    }
  })
})
