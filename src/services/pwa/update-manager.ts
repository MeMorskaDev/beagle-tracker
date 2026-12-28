export interface ServiceWorkerLike {
  state?: string
  postMessage(message: unknown): void
  addEventListener(type: 'statechange', listener: () => void): void
  removeEventListener(type: 'statechange', listener: () => void): void
}

export interface ServiceWorkerRegistrationLike {
  active: ServiceWorkerLike | null
  installing: ServiceWorkerLike | null
  waiting: ServiceWorkerLike | null
  update(): Promise<void>
  addEventListener?(type: 'updatefound', listener: () => void): void
  removeEventListener?(type: 'updatefound', listener: () => void): void
}

export interface ServiceWorkerContainerLike {
  controller: ServiceWorkerLike | null
  register(
    scriptURL: string,
    options?: RegistrationOptions,
  ): Promise<ServiceWorkerRegistrationLike>
  addEventListener(type: 'controllerchange', listener: () => void): void
  removeEventListener(type: 'controllerchange', listener: () => void): void
  ready?: Promise<ServiceWorkerRegistrationLike>
}

export type PwaSupportState = 'supported' | 'unsupported'
export type PwaRegistrationState =
  'pending' | 'registered' | 'failed' | 'disabled' | 'unsupported'

export interface PwaUpdateState {
  support: PwaSupportState
  registration: PwaRegistrationState
  offlineReady: boolean
  updateReady: boolean
  checking: boolean
  applying: boolean
  updateReadyId?: number
  lastCheckedAt?: number
  error?: string
  checkError?: string
  applyError?: string
}

export interface UpdatePrepareResult {
  ready: boolean
  reason?: string
}

export interface PwaUpdateManagerOptions {
  container: ServiceWorkerContainerLike | null
  scriptUrl: string
  scope: string
  online?: () => boolean
  reload?: () => void
  checkIntervalMs?: number
  setIntervalFn?: (handler: () => void, milliseconds: number) => unknown
  clearIntervalFn?: (handle: unknown) => void
  now?: () => number
}

export const DEFAULT_UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000

function initialState(unsupported: boolean): PwaUpdateState {
  return {
    support: unsupported ? 'unsupported' : 'supported',
    registration: unsupported ? 'unsupported' : 'pending',
    offlineReady: false,
    updateReady: false,
    checking: false,
    applying: false,
  }
}

export class PwaUpdateManager {
  private state: PwaUpdateState
  private listeners = new Set<(state: PwaUpdateState) => void>()
  private registration: ServiceWorkerRegistrationLike | null = null
  private waitingWorker: ServiceWorkerLike | null = null
  private intervalHandle: unknown
  private started = false
  private stopped = false
  private activating = false
  private updateReadyId = 0
  private observedWorkers = new WeakSet<ServiceWorkerLike>()
  private workerListeners = new Map<ServiceWorkerLike, () => void>()
  private readonly container: ServiceWorkerContainerLike | null
  private readonly scriptUrl: string
  private readonly scope: string
  private readonly online: () => boolean
  private readonly reload: () => void
  private readonly checkIntervalMs: number
  private readonly setIntervalFn: (
    handler: () => void,
    milliseconds: number,
  ) => unknown
  private readonly clearIntervalFn: (handle: unknown) => void
  private readonly now: () => number

  constructor(options: PwaUpdateManagerOptions) {
    this.container = options.container
    this.scriptUrl = options.scriptUrl
    this.scope = options.scope
    this.online =
      options.online ??
      (() => (typeof navigator === 'undefined' ? true : navigator.onLine))
    this.reload =
      options.reload ??
      (() => {
        if (typeof window !== 'undefined') window.location.reload()
      })
    this.checkIntervalMs =
      options.checkIntervalMs ?? DEFAULT_UPDATE_CHECK_INTERVAL_MS
    this.setIntervalFn =
      options.setIntervalFn ??
      ((handler, milliseconds) =>
        globalThis.setInterval(handler, milliseconds) as unknown)
    this.clearIntervalFn =
      options.clearIntervalFn ??
      ((handle) => globalThis.clearInterval(handle as number))
    this.now = options.now ?? (() => Date.now())
    this.state = initialState(!this.container)
  }

  getState = (): PwaUpdateState => this.state

  subscribe = (listener: (state: PwaUpdateState) => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private setState(patch: Partial<PwaUpdateState>) {
    if (this.stopped) return
    this.state = { ...this.state, ...patch }
    this.listeners.forEach((listener) => listener(this.state))
  }

  private hasActiveWorker(
    registration: ServiceWorkerRegistrationLike,
  ): boolean {
    return Boolean(registration.active || this.container?.controller)
  }

  private markUpdateReady(worker: ServiceWorkerLike) {
    const isNew = this.waitingWorker !== worker || !this.state.updateReady
    this.waitingWorker = worker
    if (isNew) this.updateReadyId += 1
    this.setState({
      updateReady: true,
      updateReadyId: this.updateReadyId,
      applyError: undefined,
    })
  }

  private observeWorker(worker: ServiceWorkerLike | null) {
    if (!worker || this.observedWorkers.has(worker)) return
    this.observedWorkers.add(worker)
    const listener = () => this.handleWorkerState(worker)
    this.workerListeners.set(worker, listener)
    worker.addEventListener('statechange', listener)
  }

  private handleWorkerState(worker: ServiceWorkerLike) {
    const registration = this.registration
    if (!registration) return
    if (worker.state === 'installed') {
      const waiting = registration.waiting
      if (waiting && (registration.active || this.container?.controller)) {
        this.markUpdateReady(waiting)
      }
    } else if (worker.state === 'activated') {
      this.setState({ offlineReady: true })
      if (registration.waiting) {
        this.markUpdateReady(registration.waiting)
      }
    }
  }

  private handleUpdateFound = () => {
    const registration = this.registration
    if (!registration) return
    this.observeWorker(registration.installing)
  }

  private handleControllerChange = () => {
    if (!this.activating || this.stopped) return
    this.activating = false
    this.reload()
  }

  private attachRegistration(registration: ServiceWorkerRegistrationLike) {
    registration.addEventListener?.('updatefound', this.handleUpdateFound)
    this.observeWorker(registration.installing)
    if (
      this.container?.ready &&
      typeof this.container.ready.then === 'function'
    ) {
      void this.container.ready
        .then((readyRegistration) => {
          if (this.stopped) return
          this.setState({ offlineReady: true })
          if (readyRegistration.waiting) {
            this.markUpdateReady(readyRegistration.waiting)
          }
        })
        .catch(() => undefined)
    }
  }

  private startPolling() {
    if (this.intervalHandle !== undefined || this.checkIntervalMs <= 0) return
    this.intervalHandle = this.setIntervalFn(() => {
      if (!this.stopped && this.online()) void this.checkForUpdates()
    }, this.checkIntervalMs)
  }

  async start(): Promise<void> {
    if (this.started || this.stopped) return
    this.started = true
    if (!this.container) {
      this.state = initialState(true)
      this.listeners.forEach((listener) => listener(this.state))
      return
    }
    this.container.addEventListener(
      'controllerchange',
      this.handleControllerChange,
    )
    try {
      const registration = await this.container.register(this.scriptUrl, {
        scope: this.scope,
      })
      if (this.stopped) return
      this.registration = registration
      this.attachRegistration(registration)
      this.setState({
        support: 'supported',
        registration: 'registered',
        offlineReady: this.hasActiveWorker(registration),
      })
      if (registration.waiting) this.markUpdateReady(registration.waiting)
      this.startPolling()
      if (this.online()) void this.checkForUpdates()
    } catch {
      this.setState({
        support: 'supported',
        registration: 'failed',
        error:
          'Offline support could not be enabled in this browser. Beagle will keep working while online.',
      })
    }
  }

  async checkForUpdates(): Promise<void> {
    const registration = this.registration
    if (!registration || this.stopped || this.state.checking) return
    if (!this.online()) return
    this.setState({ checking: true, checkError: undefined })
    try {
      await registration.update()
      if (this.stopped) return
      if (registration.waiting) this.markUpdateReady(registration.waiting)
      this.setState({
        lastCheckedAt: this.now(),
      })
    } catch {
      this.setState({
        checkError:
          'Could not check for updates. Beagle will keep using the installed version.',
        lastCheckedAt: this.now(),
      })
    } finally {
      if (!this.stopped) this.setState({ checking: false })
    }
  }

  async applyUpdate(
    prepare: () => Promise<UpdatePrepareResult>,
  ): Promise<boolean> {
    if (this.stopped || this.state.applying || !this.state.updateReady) {
      return false
    }
    const waiting =
      this.registration?.waiting ?? this.waitingWorker ?? undefined
    if (!waiting) {
      this.setState({
        updateReady: false,
        applyError: 'No update is ready to install.',
      })
      return false
    }
    this.setState({ applying: true, applyError: undefined })
    let result: UpdatePrepareResult
    try {
      result = await prepare()
    } catch {
      result = {
        ready: false,
        reason:
          'Pending changes could not be checked. The update was not applied.',
      }
    }
    if (this.stopped) return false
    if (!result.ready) {
      this.setState({
        applying: false,
        applyError: result.reason ?? 'Finish current edits and try again.',
      })
      return false
    }
    const currentWaiting =
      this.registration?.waiting ?? this.waitingWorker ?? undefined
    if (!currentWaiting) {
      this.setState({
        applying: false,
        updateReady: false,
        applyError: 'The update is no longer waiting. Reload to check again.',
      })
      return false
    }
    this.activating = true
    currentWaiting.postMessage({ type: 'SKIP_WAITING' })
    return true
  }

  stop(): void {
    if (this.stopped) return
    this.stopped = true
    if (this.intervalHandle !== undefined) {
      this.clearIntervalFn(this.intervalHandle)
      this.intervalHandle = undefined
    }
    this.container?.removeEventListener(
      'controllerchange',
      this.handleControllerChange,
    )
    this.registration?.removeEventListener?.(
      'updatefound',
      this.handleUpdateFound,
    )
    for (const [worker, listener] of this.workerListeners) {
      worker.removeEventListener('statechange', listener)
    }
    this.workerListeners.clear()
    this.listeners.clear()
  }
}
