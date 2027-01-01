import type {
  Observation,
  ObservationStatus,
  Period,
  TagConfiguration,
} from '../domain/types'

export interface ObservationRepository {
  // Resolve only after the complete replacement has committed atomically.
  replaceAll(observations: readonly Observation[]): Promise<void>
  restoreBackup?(
    observations: readonly Observation[],
    tagConfiguration: TagConfiguration,
  ): Promise<void>
}

export type SaveState = 'idle' | 'saving' | 'session' | 'saved' | 'error'

export interface ObservationState {
  observations: readonly Observation[]
  saveState: SaveState
  saveError?: string
}

/** In-memory adapter for isolated component tests; app sessions use encryption. */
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
  private state: ObservationState
  private listeners = new Set<() => void>()
  private queue: Promise<void> = Promise.resolve()
  private revision = 0

  constructor(
    private repository: ObservationRepository,
    initialObservations: readonly Observation[] = [],
    readonly mode: 'demo' | 'encrypted' = 'demo',
  ) {
    this.state = { observations: initialObservations, saveState: 'idle' }
  }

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

  private savedState(): SaveState {
    return this.mode === 'encrypted' ? 'saved' : 'session'
  }

  private errorMessage(error: unknown): string {
    const message =
      error instanceof Error && error.message.trim() ? error.message : ''
    const recognized = new Set([
      'VaultConflictError',
      'VaultStorageError',
      'VaultIntegrityError',
      'UnsupportedVaultVersionError',
    ])
    if (error instanceof Error && recognized.has(error.name) && message) {
      return message
    }
    return this.mode === 'encrypted'
      ? 'Changes could not be saved to encrypted device storage. Your latest edits remain in memory.'
      : 'Changes could not be applied. Your latest edits remain in memory.'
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
          this.publish({ observations, saveState: this.savedState() })
        }
      } catch (error) {
        if (revision === this.revision) {
          this.publish({
            observations,
            saveState: 'error',
            saveError: this.errorMessage(error),
          })
        }
      }
    })
  }

  /**
   * Replace the complete collection after a validated backup restore.
   * Existing in-memory observations stay visible until the repository commits,
   * and a failed replacement leaves them unchanged. Queued earlier writes
   * cannot overwrite the restore because they run before it in this queue.
   */
  async restoreAll(
    observations: readonly Observation[],
    tagConfiguration?: TagConfiguration,
  ): Promise<void> {
    const candidate = structuredClone(observations) as Observation[]
    const operation = this.queue.then(async () => {
      if (tagConfiguration && this.repository.restoreBackup) {
        await this.repository.restoreBackup(candidate, tagConfiguration)
      } else {
        await this.repository.replaceAll(candidate)
      }
      this.revision += 1
      this.publish({ observations: candidate, saveState: this.savedState() })
    })
    this.queue = operation.catch(() => {
      /* Keep the queue usable after failure. */
    })
    return operation
  }

  /** Locking waits for all queued and in-flight replacements to settle. */
  async waitForPendingWrites(): Promise<void> {
    while (true) {
      const queue = this.queue
      await queue
      if (queue === this.queue && this.state.saveState !== 'saving') return
    }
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
