import { parse } from 'yaml'
import type { TagConfiguration, TagDefinition } from '../domain/types'

export const TAG_CONFIG_CACHE_KEY = 'beagle:last-known-good-tags:v1'

export interface TagConfigStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export interface TagConfigResult {
  config: TagConfiguration
  source: 'network' | 'last-known-good'
  warning?: string
}

export interface TagConfigLoadOptions {
  fetcher?: typeof fetch
  storage?: TagConfigStorage | null
  url?: string
}

export class TagConfigurationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TagConfigurationError'
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function requiredString(
  source: Record<string, unknown>,
  key: string,
  tagIndex: number,
): string {
  const value = source[key]
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.trim() !== value
  ) {
    throw new TagConfigurationError(
      `Tag ${tagIndex + 1} has an invalid ${key}.`,
    )
  }
  return value
}

function validateTag(value: unknown, index: number): TagDefinition {
  if (!isRecord(value)) {
    throw new TagConfigurationError(`Tag ${index + 1} must be an object.`)
  }

  const id = requiredString(value, 'id', index)
  const code = requiredString(value, 'code', index)
  const name = requiredString(value, 'name', index)
  const colour = requiredString(value, 'colour', index)
  const active = value.active
  const description = value.description ?? ''

  if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(id)) {
    throw new TagConfigurationError(`Tag ${index + 1} has an invalid id.`)
  }
  if (!/^[A-Z0-9]{1,3}$/.test(code)) {
    throw new TagConfigurationError(`Tag ${index + 1} has an invalid code.`)
  }
  if (name.length > 120) {
    throw new TagConfigurationError(`Tag ${index + 1} has an invalid name.`)
  }
  if (
    typeof description !== 'string' ||
    description.length > 500 ||
    description.trim() !== description
  ) {
    throw new TagConfigurationError(
      `Tag ${index + 1} has an invalid description.`,
    )
  }
  if (!/^#[0-9A-Fa-f]{6}$/.test(colour)) {
    throw new TagConfigurationError(`Tag ${index + 1} has an invalid colour.`)
  }
  if (typeof active !== 'boolean') {
    throw new TagConfigurationError(
      `Tag ${index + 1} must define active as true or false.`,
    )
  }

  return { id, code, name, description, colour, active }
}

export function validateTagConfiguration(
  value: unknown,
  options: { allowEmpty?: boolean } = {},
): TagConfiguration {
  if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.tags)) {
    throw new TagConfigurationError(
      'Tag configuration must use version 1 and contain a tags list.',
    )
  }
  if (!options.allowEmpty && value.tags.length === 0) {
    throw new TagConfigurationError(
      'Tag configuration must contain at least one tag.',
    )
  }

  const tags = value.tags.map(validateTag)
  const ids = new Set<string>()
  const activeCodes = new Set<string>()

  for (const tag of tags) {
    if (ids.has(tag.id)) {
      throw new TagConfigurationError(`Tag id "${tag.id}" is duplicated.`)
    }
    ids.add(tag.id)

    if (tag.active) {
      if (activeCodes.has(tag.code)) {
        throw new TagConfigurationError(
          `Active tag code "${tag.code}" is duplicated.`,
        )
      }
      activeCodes.add(tag.code)
    }
  }

  return { version: 1, tags }
}

export function parseTagConfiguration(source: string): TagConfiguration {
  let parsed: unknown
  try {
    parsed = parse(source, { uniqueKeys: true })
  } catch {
    throw new TagConfigurationError('Tag configuration is not valid YAML.')
  }

  return validateTagConfiguration(parsed)
}

export function resolveTagConfiguration(
  downloadedSource: string | null,
  cachedSource: string | null,
): TagConfigResult {
  if (downloadedSource !== null) {
    try {
      return {
        config: parseTagConfiguration(downloadedSource),
        source: 'network',
      }
    } catch {
      // An invalid update must never replace the last known valid tag configuration.
    }
  }

  if (cachedSource !== null) {
    try {
      return {
        config: parseTagConfiguration(cachedSource),
        source: 'last-known-good',
        warning:
          'The latest tag configuration could not be used. Beagle is showing the last valid version saved on this device.',
      }
    } catch {
      // Fall through to the blocking setup message when neither copy is valid.
    }
  }

  throw new TagConfigurationError(
    'Tag configuration is unavailable or invalid, and no valid saved version is available. Try again when online or reload after the configuration is restored.',
  )
}

function getBrowserStorage(): TagConfigStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

export async function loadTagConfiguration(
  options: TagConfigLoadOptions = {},
): Promise<TagConfigResult> {
  const fetcher = options.fetcher ?? fetch
  const storage =
    options.storage === undefined ? getBrowserStorage() : options.storage
  const url = options.url ?? `${import.meta.env.BASE_URL}config/tags.yaml`

  let downloadedSource: string | null = null
  try {
    const response = await fetcher(url, { cache: 'no-cache' })
    if (!response.ok) throw new Error('Tag configuration request failed.')
    downloadedSource = await response.text()
  } catch {
    // Try the last-known-good copy below; the app may be offline.
  }

  let cachedSource: string | null = null
  try {
    cachedSource = storage?.getItem(TAG_CONFIG_CACHE_KEY) ?? null
  } catch {
    // Configuration can still be used from the network without browser storage.
  }

  const result = resolveTagConfiguration(downloadedSource, cachedSource)
  if (result.source === 'network' && storage) {
    try {
      storage.setItem(TAG_CONFIG_CACHE_KEY, JSON.stringify(result.config))
    } catch {
      return {
        ...result,
        warning:
          'The current tag configuration loaded, but a local fallback could not be saved. Offline tag configuration may be unavailable.',
      }
    }
  }
  return result
}
