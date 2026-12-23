import type { Observation, ObservationStatus, Period } from '../domain/types'

export interface ObservationRepository {
  // Resolve only after the complete replacement has committed atomically.
  replaceAll(observations: readonly Observation[]): Promise<void>
}

export type SaveState = 'idle' | 'saving' | 'session' | 'error'

export interface ObservationState {
  observations: readonly Observation[]
  saveState: SaveState
}

/** Phase 2 deliberately has no browser-storage adapter. Use synthetic data only. */
export function createMemoryRepository(): ObservationRepository {
  return new MemoryObservationRepository()
}

class MemoryObservationRepository implements ObservationRepository {
  records: readonly Observation[] = []

  async replaceAll(observations: readonly Observation[]) {
    this.records = structuredClone(observations)
  }
}

export class ObservationStore {
  private state: ObservationState = { observations: [], saveState: 'idle' }
  private listeners = new Set<() => void>()
  private queue: Promise<void> = Promise.resolve()
  private revision = 0

  constructor(private repository: ObservationRepository) {}

  getSnapshot = () => this.state
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private publish(state: ObservationState) {
    this.state = state
    this.listeners.forEach((listener) => listener())
  }

  private commit(observations: readonly Observation[]) {
    const revision = ++this.revision
    this.publish({ observations, saveState: 'saving' })
    // Serialize replacements, including clear/delete, so an old write cannot
    // resurrect deleted records. Superseded, not-yet-started writes are skipped.
    this.queue = this.queue.then(async () => {
      if (revision !== this.revision) return
      try {
        await this.repository.replaceAll(structuredClone(observations))
        if (revision === this.revision) {
          this.publish({ observations, saveState: 'session' })
        }
      } catch {
        if (revision === this.revision) {
          this.publish({ observations, saveState: 'error' })
        }
      }
    })
  }

  edit(
    date: string,
    period: Period,
    status?: ObservationStatus,
    note?: string,
  ) {
    const previous = this.state.observations.find(
      (item) => item.date === date && item.period === period,
    )
    const others = this.state.observations.filter(
      (item) => item.date !== date || item.period !== period,
    )
    const normalizedStatus =
      status?.kind === 'symptoms' && !status.tags.length ? undefined : status
    if (!normalizedStatus && !note?.trim()) {
      this.commit(others)
      return
    }
    const now = new Date().toISOString()
    this.commit([
      ...others,
      {
        id: previous?.id ?? crypto.randomUUID(),
        date,
        period,
        status: normalizedStatus,
        note: note?.trim() ? note : undefined,
        createdAt: previous?.createdAt ?? now,
        updatedAt: now,
      },
    ])
  }

  deleteDay(date: string) {
    this.commit(this.state.observations.filter((item) => item.date !== date))
  }

  retry = () => this.commit(this.state.observations)
}
