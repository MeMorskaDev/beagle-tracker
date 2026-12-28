import { describe, expect, it, vi } from 'vitest'
import {
  PwaUpdateManager,
  type ServiceWorkerContainerLike,
  type ServiceWorkerLike,
  type ServiceWorkerRegistrationLike,
} from './update-manager'

class FakeWorker implements ServiceWorkerLike {
  state = 'installing'
  messages: unknown[] = []
  private listeners = new Set<() => void>()

  postMessage(message: unknown) {
    this.messages.push(message)
  }

  addEventListener(_type: 'statechange', listener: () => void) {
    this.listeners.add(listener)
  }

  removeEventListener(_type: 'statechange', listener: () => void) {
    this.listeners.delete(listener)
  }

  setState(state: string) {
    this.state = state
    this.listeners.forEach((listener) => listener())
  }
}

class FakeRegistration implements ServiceWorkerRegistrationLike {
  active: FakeWorker | null = null
  installing: FakeWorker | null = null
  waiting: FakeWorker | null = null
  update = vi.fn(async () => {})
  private listeners = new Set<() => void>()

  addEventListener(_type: 'updatefound', listener: () => void) {
    this.listeners.add(listener)
  }

  removeEventListener(_type: 'updatefound', listener: () => void) {
    this.listeners.delete(listener)
  }

  emitUpdateFound() {
    this.listeners.forEach((listener) => listener())
  }
}

class FakeContainer implements ServiceWorkerContainerLike {
  controller: FakeWorker | null = null
  registration: FakeRegistration
  register = vi.fn(async () => this.registration)
  private listeners = new Set<() => void>()

  constructor(registration = new FakeRegistration()) {
    this.registration = registration
  }

  addEventListener(_type: 'controllerchange', listener: () => void) {
    this.listeners.add(listener)
  }

  removeEventListener(_type: 'controllerchange', listener: () => void) {
    this.listeners.delete(listener)
  }

  emitControllerChange() {
    this.listeners.forEach((listener) => listener())
  }
}

function createManager(
  overrides: {
    container?: FakeContainer | null
    online?: () => boolean
    reload?: () => void
    checkIntervalMs?: number
  } = {},
) {
  const container =
    overrides.container === undefined
      ? new FakeContainer()
      : overrides.container
  const reload = overrides.reload ?? vi.fn()
  const intervals: { handler: () => void; milliseconds: number }[] = []
  const manager = new PwaUpdateManager({
    container,
    scriptUrl: '/beagle-tracker/sw.js',
    scope: '/beagle-tracker/',
    online: overrides.online ?? (() => true),
    reload,
    checkIntervalMs: overrides.checkIntervalMs ?? 60_000,
    setIntervalFn: (handler, milliseconds) => {
      intervals.push({ handler, milliseconds })
      return intervals.length
    },
    clearIntervalFn: vi.fn(),
    now: () => 123456,
  })
  return {
    manager,
    container: container as FakeContainer,
    reload,
    intervals,
  }
}

describe('PWA update manager', () => {
  it('registers the service worker and reports offline readiness', async () => {
    const { manager, container } = createManager()
    container.controller = new FakeWorker()
    const states: boolean[] = []
    manager.subscribe((state) => states.push(state.offlineReady))
    await manager.start()
    expect(container.register).toHaveBeenCalledWith('/beagle-tracker/sw.js', {
      scope: '/beagle-tracker/',
    })
    expect(manager.getState()).toMatchObject({
      support: 'supported',
      registration: 'registered',
      updateReady: false,
    })
    expect(container.registration.update).toHaveBeenCalledTimes(1)
    expect(manager.getState().lastCheckedAt).toBe(123456)
    expect(states).toContain(true)
  })

  it('reports unsupported when service workers are unavailable', async () => {
    const { manager } = createManager({ container: null })
    await manager.start()
    expect(manager.getState()).toMatchObject({
      support: 'unsupported',
      registration: 'unsupported',
      offlineReady: false,
    })
  })

  it('detects a waiting update and requests skip-waiting only after safety approval', async () => {
    const { manager, container, reload } = createManager()
    await manager.start()
    const oldWorker = new FakeWorker()
    oldWorker.state = 'activated'
    container.registration.active = oldWorker
    container.controller = oldWorker
    const waiting = new FakeWorker()
    waiting.state = 'installed'
    container.registration.installing = waiting
    container.registration.waiting = waiting
    container.registration.emitUpdateFound()
    waiting.setState('installed')

    expect(manager.getState()).toMatchObject({
      updateReady: true,
      updateReadyId: 1,
    })

    const blocked = vi.fn(async () => ({
      ready: false,
      reason: 'Finish or close the open day editor.',
    }))
    expect(await manager.applyUpdate(blocked)).toBe(false)
    expect(blocked).toHaveBeenCalledTimes(1)
    expect(waiting.messages).toEqual([])
    expect(manager.getState()).toMatchObject({
      updateReady: true,
      applying: false,
      applyError: 'Finish or close the open day editor.',
    })

    const ready = vi.fn(async () => ({ ready: true }))
    expect(await manager.applyUpdate(ready)).toBe(true)
    expect(waiting.messages).toEqual([{ type: 'SKIP_WAITING' }])
    expect(manager.getState().applying).toBe(true)
    expect(reload).not.toHaveBeenCalled()

    container.emitControllerChange()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('checks updates at launch, periodically while online, and on demand', async () => {
    let online = true
    const { manager, container, intervals } = createManager({
      online: () => online,
      checkIntervalMs: 15_000,
    })
    await manager.start()
    expect(container.registration.update).toHaveBeenCalledTimes(1)
    await manager.checkForUpdates()
    expect(container.registration.update).toHaveBeenCalledTimes(2)

    expect(intervals).toHaveLength(1)
    expect(intervals[0].milliseconds).toBe(15_000)
    intervals[0].handler()
    await Promise.resolve()
    expect(container.registration.update).toHaveBeenCalledTimes(3)

    online = false
    await manager.checkForUpdates()
    expect(container.registration.update).toHaveBeenCalledTimes(3)
    manager.stop()
  })

  it('keeps the installed version usable when an update check fails', async () => {
    const { manager, container } = createManager()
    container.registration.update.mockRejectedValueOnce(
      new Error('Synthetic network failure'),
    )
    await manager.start()
    await Promise.resolve()
    expect(manager.getState()).toMatchObject({
      registration: 'registered',
      checking: false,
      updateReady: false,
      checkError: expect.stringMatching(/installed version/),
    })
  })

  it('reports registration failure without breaking the running app', async () => {
    const { manager, container } = createManager()
    container.register.mockRejectedValueOnce(new Error('Synthetic failure'))
    await manager.start()
    expect(manager.getState()).toMatchObject({
      support: 'supported',
      registration: 'failed',
      error: expect.stringMatching(/keep working while online/),
    })
  })
})
