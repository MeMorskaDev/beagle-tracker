import { parseDateKey } from './dates'
import type { Observation, ObservationStatus, TagSnapshot } from './types'

export class InvalidObservationError extends Error {
  constructor() {
    // Do not include rejected payloads, notes or dates in error messages.
    super('Observation data is invalid. No records have been replaced.')
    this.name = 'InvalidObservationError'
  }
}

function object(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new InvalidObservationError()
  }
  return value as Record<string, unknown>
}

function nonempty(value: unknown): string {
  if (typeof value !== 'string' || !value.trim())
    throw new InvalidObservationError()
  return value
}

function timestamp(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString() !== value
  ) {
    throw new InvalidObservationError()
  }
  return value
}

function snapshot(value: unknown): TagSnapshot {
  const tag = object(value)
  const id = nonempty(tag.id)
  const code = nonempty(tag.code)
  const name = nonempty(tag.name)
  const colour = nonempty(tag.colour)
  if (
    !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(id) ||
    !/^[A-Z0-9]{1,3}$/.test(code) ||
    !/^#[0-9A-Fa-f]{6}$/.test(colour)
  )
    throw new InvalidObservationError()
  return { id, code, name, colour }
}

function status(value: unknown): ObservationStatus | undefined {
  if (value === undefined) return undefined
  const record = object(value)
  if (record.kind === 'good' && !('tags' in record)) return { kind: 'good' }
  if (
    record.kind !== 'symptoms' ||
    !Array.isArray(record.tags) ||
    !record.tags.length
  ) {
    throw new InvalidObservationError()
  }
  const tags = record.tags.map(snapshot)
  if (new Set(tags.map((tag) => tag.id)).size !== tags.length)
    throw new InvalidObservationError()
  return { kind: 'symptoms', tags }
}

/** Validate both writes and decrypted reads; never return untrusted extra fields. */
export function validateObservationCollection(value: unknown): Observation[] {
  if (!Array.isArray(value)) throw new InvalidObservationError()
  const ids = new Set<string>()
  const periods = new Set<string>()
  return value.map((item) => {
    const record = object(item)
    const id = nonempty(record.id)
    const date = nonempty(record.date)
    if (
      !parseDateKey(date) ||
      (record.period !== 'morning' && record.period !== 'evening')
    ) {
      throw new InvalidObservationError()
    }
    const period = record.period
    const identity = `${date}:${period}`
    if (ids.has(id) || periods.has(identity))
      throw new InvalidObservationError()
    ids.add(id)
    periods.add(identity)
    const observationStatus = status(record.status)
    if (record.note !== undefined && typeof record.note !== 'string')
      throw new InvalidObservationError()
    const note =
      typeof record.note === 'string' && record.note.trim()
        ? record.note
        : undefined
    if (!observationStatus && !note) throw new InvalidObservationError()
    const createdAt = timestamp(record.createdAt)
    const updatedAt = timestamp(record.updatedAt)
    if (updatedAt < createdAt) throw new InvalidObservationError()
    return {
      id,
      date,
      period,
      status: observationStatus,
      note,
      createdAt,
      updatedAt,
    }
  })
}
