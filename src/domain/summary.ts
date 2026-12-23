import { getDaysInMonth } from './dates'
import type { Observation, TagSnapshot } from './types'

export interface TagFrequency {
  id: string
  count: number
  variants: TagSnapshot[]
}

export function calculateMonthlySummary(
  observations: readonly Observation[],
  year: number,
  month: number,
) {
  const prefix = `${year.toString().padStart(4, '0')}-${month.toString().padStart(2, '0')}-`
  let good = 0
  let symptoms = 0
  const tags = new Map<string, TagFrequency>()
  for (const observation of observations) {
    if (!observation.date.startsWith(prefix)) continue
    if (observation.status?.kind === 'good') good++
    if (observation.status?.kind !== 'symptoms') continue
    symptoms++
    const seen = new Set<string>()
    for (const tag of observation.status.tags) {
      if (seen.has(tag.id)) continue
      seen.add(tag.id)
      const frequency = tags.get(tag.id) ?? {
        id: tag.id,
        count: 0,
        variants: [],
      }
      frequency.count++
      if (
        !frequency.variants.some(
          (variant) =>
            variant.code === tag.code &&
            variant.name === tag.name &&
            variant.colour === tag.colour,
        )
      )
        frequency.variants.push(tag)
      tags.set(tag.id, frequency)
    }
  }
  return {
    good,
    symptoms,
    // Includes future dates and note-only periods: this measures missing status.
    unrecorded: getDaysInMonth(year, month) * 2 - good - symptoms,
    tags: [...tags.values()].sort((a, b) => a.id.localeCompare(b.id)),
  }
}
