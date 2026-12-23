import { describe, expect, it } from 'vitest'
import { validateObservationContent } from './observations'

describe('observation content validation', () => {
  it('accepts Good and Symptoms observations', () => {
    expect(validateObservationContent({ kind: 'good' })).toEqual([])
    expect(
      validateObservationContent({
        kind: 'symptoms',
        tags: [
          {
            id: 'constipation',
            code: 'C',
            name: 'Constipation',
            colour: '#9E3D32',
          },
        ],
      }),
    ).toEqual([])
  })

  it('accepts a note-only observation', () => {
    expect(
      validateObservationContent(undefined, 'A note without a status'),
    ).toEqual([])
  })

  it('rejects empty records and Symptoms without tags', () => {
    expect(validateObservationContent()).toEqual([
      'An observation must include a status or a note.',
    ])
    expect(validateObservationContent(undefined, '   ')).toEqual([
      'An observation must include a status or a note.',
    ])
    expect(validateObservationContent({ kind: 'symptoms', tags: [] })).toEqual([
      'Symptoms status must include at least one tag.',
    ])
  })
})
