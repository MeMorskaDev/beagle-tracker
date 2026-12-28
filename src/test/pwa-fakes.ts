import { vi } from 'vitest'
import {
  PwaUpdateManager,
  type ServiceWorkerContainerLike,
  type ServiceWorkerLike,
  type ServiceWorkerRegistrationLike,
} from '../services/pwa/update-manager'

export class FakeServiceWorker implements ServiceWorkerLike {
  state = 'activated'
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

export class FakeServiceWorkerRegistration implements ServiceWorkerRegistrationLike {
  active: FakeServiceWorker | null = new FakeServiceWorker()
  installing: FakeServiceWorker | null = null
  waiting: FakeServiceWorker | null = null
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

export class FakeServiceWorkerContainer implements ServiceWorkerContainerLike {
  controller: FakeServiceWorker | null = new FakeServiceWorker()
  registration = new FakeServiceWorkerRegistration()
  register = vi.fn(async () => this.registration)
  private listeners = new Set<() => void>()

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

export function createTestUpdateManager(
  container = new FakeServiceWorkerContainer(),
  reload = vi.fn(),
) {
  const manager = new PwaUpdateManager({
    container,
    scriptUrl: '/beagle-tracker/sw.js',
    scope: '/beagle-tracker/',
    online: () => true,
    reload,
    checkIntervalMs: 60_000,
    setIntervalFn: () => 1,
    clearIntervalFn: vi.fn(),
    now: () => 123456,
  })
  return { manager, container, reload }
}

export async function waitForRegistration(
  container: FakeServiceWorkerContainer,
) {
  await vi.waitFor(() => {
    if (!container.register.mock.calls.length) {
      throw new Error('Service worker not registered yet')
    }
  })
}
