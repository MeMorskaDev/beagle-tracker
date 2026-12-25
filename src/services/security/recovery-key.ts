import { RecoveryKeyFormatError } from './errors'

// Crockford Base32 alphabet: excludes I, L, O and U to reduce transcription errors.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const DECODE = new Map<string, number>(
  [...ALPHABET].map((character, index) => [character, index]),
)
DECODE.set('O', 0)
DECODE.set('I', 1)
DECODE.set('L', 1)

export const RECOVERY_KEY_ENTROPY_BYTES = 20 // 160 bits, above the 128-bit minimum.
export const RECOVERY_KEY_BODY_CHARACTERS = 32 // 160 / 5
export const RECOVERY_KEY_CHECKSUM_CHARACTERS = 4 // 16 bits with zero padding
export const RECOVERY_KEY_GROUPS = 9 // 32 key characters + 4 checksum characters.
export const RECOVERY_KEY_GROUP_SIZE = 4

function encodeBase32(bytes: Uint8Array): string {
  let bits = 0
  let value = 0
  let output = ''
  for (const byte of bytes) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      bits -= 5
      output += ALPHABET[(value >> bits) & 31]
    }
    value &= bits ? (1 << bits) - 1 : 0
  }
  if (bits > 0) output += ALPHABET[(value << (5 - bits)) & 31]
  return output
}

function decodeBase32(characters: string): Uint8Array {
  let bits = 0
  let value = 0
  const bytes: number[] = []
  for (const character of characters) {
    const index = DECODE.get(character)
    if (index === undefined) throw new RecoveryKeyFormatError('format')
    value = (value << 5) | index
    bits += 5
    if (bits >= 8) {
      bits -= 8
      bytes.push((value >> bits) & 0xff)
      value &= bits ? (1 << bits) - 1 : 0
    }
  }
  // Non-zero padding bits indicate a non-canonical or mistyped key.
  if (bits > 0 && value !== 0) throw new RecoveryKeyFormatError('format')
  return Uint8Array.from(bytes)
}

/** CRC-16/CCITT-FALSE (polynomial 0x1021, initial value 0xFFFF). */
export function recoveryKeyChecksum(bytes: Uint8Array): number {
  let crc = 0xffff
  for (const byte of bytes) {
    crc ^= byte << 8
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
    }
  }
  return crc
}

function checksumCharacters(bytes: Uint8Array): string {
  const crc = recoveryKeyChecksum(bytes)
  return encodeBase32(Uint8Array.of(crc >> 8, crc & 0xff))
}

function groupCharacters(characters: string): string {
  const groups: string[] = []
  for (
    let offset = 0;
    offset < characters.length;
    offset += RECOVERY_KEY_GROUP_SIZE
  ) {
    groups.push(characters.slice(offset, offset + RECOVERY_KEY_GROUP_SIZE))
  }
  return groups.join('-')
}

export function encodeRecoveryKey(bytes: Uint8Array): string {
  if (bytes.byteLength !== RECOVERY_KEY_ENTROPY_BYTES) {
    throw new RecoveryKeyFormatError('format')
  }
  const body = encodeBase32(bytes)
  return groupCharacters(`${body}${checksumCharacters(bytes)}`)
}

/** Generate 160 bits of randomness and return the only plaintext-only key form. */
export function generateRecoveryKey(): string {
  const bytes = crypto.getRandomValues(
    new Uint8Array(RECOVERY_KEY_ENTROPY_BYTES),
  )
  try {
    return encodeRecoveryKey(bytes)
  } finally {
    bytes.fill(0)
  }
}

/**
 * Accepts lowercase, omitted hyphens/spaces and Crockford O/I/L aliases.
 * Returns the canonical uppercase hyphenated form or throws a generic error.
 */
export function normalizeRecoveryKey(input: string): string {
  const compact = input.replace(/[\s-]+/g, '').toUpperCase()
  if (
    compact.length !==
    RECOVERY_KEY_BODY_CHARACTERS + RECOVERY_KEY_CHECKSUM_CHARACTERS
  ) {
    throw new RecoveryKeyFormatError('format')
  }
  const canonicalCharacters = [...compact]
    .map((character) => {
      if (character === 'I' || character === 'L') return '1'
      if (character === 'O') return '0'
      if (!DECODE.has(character)) throw new RecoveryKeyFormatError('format')
      return character
    })
    .join('')
  const bodyCharacters = canonicalCharacters.slice(
    0,
    RECOVERY_KEY_BODY_CHARACTERS,
  )
  const checksum = canonicalCharacters.slice(RECOVERY_KEY_BODY_CHARACTERS)
  const bytes = decodeBase32(bodyCharacters)
  decodeBase32(checksum) // Validates alphabet and canonical padding.
  if (checksum !== checksumCharacters(bytes)) {
    throw new RecoveryKeyFormatError('checksum')
  }
  return groupCharacters(canonicalCharacters)
}

export function recoveryKeyKdfInput(normalizedKey: string): string {
  return normalizeRecoveryKey(normalizedKey).replaceAll('-', '')
}
