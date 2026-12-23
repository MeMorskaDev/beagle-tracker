import { describe, expect, it } from 'vitest'
import {
  InvalidObservationError,
  validateObservationCollection,
} from './observation-validation'

const observation = {
  id: 'synthetic-observation',
  date: '2026-01-01',
  period: 'morning',
  status: { kind: 'good' },
  note: 'Synthetic note',
  createdAt: '2026-01-01T12:00:00.000Z',
  updatedAt: '2026-01-01T12:00:00.000Z',
}

describe('observation storage validation', () => {
  it('accepts historical and note-only observations without consulting current YAML', () => {
    const historical = {
      ...observation,
      status: {
        kind: 'symptoms',
        tags: [
          {
            id: 'retired',
            code: 'Z',
            name: 'Historical name',
            colour: '#abcdef',
          },
        ],
      },
    }
    expect(validateObservationCollection([historical])).toEqual([historical])
    expect(
      validateObservationCollection([{ ...observation, status: undefined }])[0]
        .note,
    ).toBe('Synthetic note')
    expect(validateObservationCollection([])).toEqual([])
  })

  it.each([
    { date: '2026-02-30' },
    { period: 'noon' },
    { note: 123 },
    { status: { kind: 'good', tags: [] } },
    { status: { kind: 'symptoms', tags: [] } },
    { status: { kind: 'unknown' } },
    { status: undefined, note: '   ' },
    { createdAt: 'invalid timestamp' },
    { updatedAt: '2025-12-31T12:00:00.000Z' },
    {
      status: {
        kind: 'symptoms',
        tags: [{ id: 'c', code: 'C', name: 'Synthetic', colour: 'red' }],
      },
    },
  ])(
    'rejects invalid content without echoing the rejected payload (%j)',
    (changes) => {
      expect(() =>
        validateObservationCollection([{ ...observation, ...changes }]),
      ).toThrow(InvalidObservationError)
    },
  )

  it('rejects duplicate IDs, periods and tag IDs before writing', () => {
    expect(() =>
      validateObservationCollection([
        observation,
        { ...observation, id: 'another' },
      ]),
    ).toThrow(InvalidObservationError)
    expect(() =>
      validateObservationCollection([
        observation,
        { ...observation, period: 'evening' },
      ]),
    ).toThrow(InvalidObservationError)
    const tag = { id: 'c', code: 'C', name: 'Synthetic C', colour: '#aabbcc' }
    expect(() =>
      validateObservationCollection([
        { ...observation, status: { kind: 'symptoms', tags: [tag, tag] } },
      ]),
    ).toThrow(InvalidObservationError)
  })
})
