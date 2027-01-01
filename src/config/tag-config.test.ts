import { describe, expect, it, vi } from 'vitest'
import source from '../../config/tags.yaml?raw'
import {
  loadTagConfiguration,
  parseTagConfiguration,
  resolveTagConfiguration,
  TAG_CONFIG_CACHE_KEY,
  TagConfigurationError,
  validateTagConfiguration,
} from './tag-config'

describe('tag configuration', () => {
  it('loads the public C, D and A definitions with their configured snapshots', () => {
    const config = parseTagConfiguration(source)

    expect(config.version).toBe(1)
    expect(config.tags.map(({ id, code, name }) => [id, code, name])).toEqual([
      ['constipation', 'C', 'Constipation'],
      ['dyspepsia', 'D', 'Dyspepsia'],
      ['apocalypse', 'A', 'Apocalypse'],
    ])
    expect(config.tags.every((tag) => /^#[\da-f]{6}$/i.test(tag.colour))).toBe(
      true,
    )
  })

  it('rejects duplicate active codes, duplicate IDs, missing fields and invalid colours', () => {
    const duplicateCode = source.replace('code: D', 'code: C')
    const duplicateId = source.replace('id: dyspepsia', 'id: constipation')
    const missingName = source.replace('    name: Constipation\n', '')
    const invalidColour = source.replace('#9E3D32', 'teal')

    expect(() => parseTagConfiguration(duplicateCode)).toThrow(
      /code "C" is duplicated/,
    )
    expect(() => parseTagConfiguration(duplicateId)).toThrow(
      /id "constipation" is duplicated/,
    )
    expect(() => parseTagConfiguration(missingName)).toThrow(/invalid name/)
    expect(() => parseTagConfiguration(invalidColour)).toThrow(/invalid colour/)
  })

  it('accepts an optional description and empty saved tag lists only when allowed', () => {
    const withoutDescription = parseTagConfiguration(
      source.replace('    description: Constipation\n', ''),
    )
    expect(withoutDescription.tags[0].description).toBe('')

    const saved = validateTagConfiguration(
      {
        version: 1,
        tags: [
          {
            id: 'c',
            code: 'C',
            name: 'Synthetic',
            description: '',
            colour: '#112233',
            active: true,
          },
        ],
      },
      { allowEmpty: true },
    )
    expect(saved.tags[0].description).toBe('')

    expect(
      validateTagConfiguration({ version: 1, tags: [] }, { allowEmpty: true }),
    ).toEqual({ version: 1, tags: [] })
    expect(() =>
      validateTagConfiguration({ version: 1, tags: [] }, { allowEmpty: false }),
    ).toThrow(/at least one tag/)
    expect(() =>
      validateTagConfiguration({
        version: 1,
        tags: [
          { id: 'a', code: 'C', name: 'A', colour: '#112233', active: true },
          { id: 'b', code: 'C', name: 'B', colour: '#223344', active: true },
        ],
      }),
    ).toThrow(/code "C" is duplicated/)
  })

  it('uses the last known good configuration when a downloaded update is invalid', () => {
    const result = resolveTagConfiguration('tags: [broken', source)

    expect(result.source).toBe('last-known-good')
    expect(result.warning).toMatch(/last valid version/)
    expect(result.config.tags).toHaveLength(3)
  })

  it('blocks when neither the downloaded nor cached configuration is valid', () => {
    expect(() => resolveTagConfiguration('tags: [broken', null)).toThrow(
      TagConfigurationError,
    )
  })

  it('fetches the static YAML and caches only validated configuration', async () => {
    const storage = {
      getItem: vi.fn(() => null),
      setItem: vi.fn(),
    }
    const fetcher = vi.fn(async () => new Response(source, { status: 200 }))

    const result = await loadTagConfiguration({
      fetcher,
      storage,
      url: '/config/tags.yaml',
    })

    expect(result.source).toBe('network')
    expect(fetcher).toHaveBeenCalledWith('/config/tags.yaml', {
      cache: 'no-cache',
    })
    expect(storage.setItem).toHaveBeenCalledWith(
      TAG_CONFIG_CACHE_KEY,
      JSON.stringify(result.config),
    )
  })

  it('falls back to the cached configuration when the static asset is unreachable', async () => {
    const storage = {
      getItem: vi.fn(() => JSON.stringify(parseTagConfiguration(source))),
      setItem: vi.fn(),
    }
    const fetcher = vi.fn(async () => {
      throw new Error('offline')
    })

    const result = await loadTagConfiguration({ fetcher, storage })

    expect(result.source).toBe('last-known-good')
    expect(result.config.tags).toHaveLength(3)
    expect(storage.setItem).not.toHaveBeenCalled()
  })
})
