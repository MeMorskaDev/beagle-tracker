import type { ObservationStatus } from './types'

export function validateObservationContent(
  status?: ObservationStatus,
  note?: string,
): string[] {
  const errors: string[] = []

  if (status?.kind === 'symptoms' && status.tags.length === 0) {
    errors.push('Symptoms status must include at least one tag.')
  }

  if (!status && !note?.trim()) {
    errors.push('An observation must include a status or a note.')
  }

  return errors
}
