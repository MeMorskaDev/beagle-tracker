export interface SessionLease {
  release(): void
}

export interface SessionCoordinator {
  acquire(): Promise<SessionLease | null>
}

/** Web Locks is released automatically if the tab closes or crashes. */
export function createWebLocksSessionCoordinator(
  name = 'beagle-tracker-active-session',
): SessionCoordinator {
  return {
    acquire() {
      const locks =
        typeof navigator !== 'undefined' ? navigator.locks : undefined
      if (!locks) return Promise.resolve(null)
      return new Promise<SessionLease | null>((resolve, reject) => {
        let settled = false
        let releaseHold: (() => void) | undefined
        const hold = new Promise<void>((resolveHold) => {
          releaseHold = resolveHold
        })
        locks
          .request(
            name,
            { mode: 'exclusive', ifAvailable: true },
            async (lock) => {
              if (!lock) {
                if (!settled) {
                  settled = true
                  resolve(null)
                }
                return
              }
              if (!settled) {
                settled = true
                let released = false
                resolve({
                  release() {
                    if (released) return
                    released = true
                    releaseHold?.()
                  },
                })
              }
              await hold
            },
          )
          .catch((error: unknown) => {
            if (!settled) {
              settled = true
              reject(error)
            }
          })
      })
    },
  }
}
