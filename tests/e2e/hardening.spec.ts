import { devices, expect, test } from '@playwright/test'
import {
  completeSetup,
  openSettingsSection,
  setupFreshApp,
  unlockWithPin,
} from './vault'

declare global {
  interface Window {
    __beagleCspViolations?: string[]
    __beagleInlineExecuted?: boolean
    __beagleOriginalIdbAdd?: typeof IDBObjectStore.prototype.add
  }
}

async function dismissInstallGuideIfVisible(
  page: import('@playwright/test').Page,
) {
  const notNow = page.getByRole('button', { name: 'Not now' })
  if (await notNow.isVisible().catch(() => false)) await notNow.click()
}

test('enforces the production Content Security Policy without blocking core flows', async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.__beagleCspViolations = []
    document.addEventListener('securitypolicyviolation', (event) => {
      window.__beagleCspViolations!.push(
        `${event.violatedDirective} blocked ${event.blockedURI || 'inline'}`,
      )
    })
  })
  await page.clock.install({ time: new Date(2026, 11, 15, 12) })
  await page.goto('/')

  const policy = await page
    .locator('meta[http-equiv="Content-Security-Policy"]')
    .getAttribute('content')
  expect(policy).toContain("default-src 'self'")
  expect(policy).toContain("script-src 'self'")
  expect(policy).toContain("object-src 'none'")
  expect(policy).not.toContain('unsafe-eval')
  expect(policy).not.toContain('unsafe-inline')

  // Prove the policy is enforced by attempting an inline script injection.
  const inlineExecuted = await page.evaluate(() => {
    const script = document.createElement('script')
    script.textContent = 'window.__beagleInlineExecuted = true'
    document.head.appendChild(script)
    script.remove()
    return Boolean(window.__beagleInlineExecuted)
  })
  expect(inlineExecuted).toBe(false)
  await page.evaluate(() => {
    window.__beagleCspViolations = []
  })

  await completeSetup(page)
  await dismissInstallGuideIfVisible(page)

  const day = page.locator('time[datetime="2026-12-15"]').locator('..')
  await day.click()
  const editor = page.getByRole('dialog')
  const morning = editor.getByRole('group', { name: 'Morning', exact: true })
  await morning.getByRole('button', { name: 'Good', exact: true }).click()
  await morning.locator('summary').click()
  await morning
    .getByLabel('Morning note', { exact: true })
    .fill('Synthetic CSP check note')
  await expect(editor.getByRole('status')).toContainText(
    'Saved to encrypted device storage.',
  )
  await page.keyboard.press('Escape')

  await page.getByRole('link', { name: 'Settings' }).click()
  await openSettingsSection(page, 'backup')
  await page
    .getByLabel('New backup password', { exact: true })
    .fill('synthetic-csp-backup-password')
  await page
    .getByLabel('Confirm new backup password', { exact: true })
    .fill('synthetic-csp-backup-password')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export encrypted backup' }).click(),
  ])
  expect(download.suggestedFilename()).toMatch(
    /^beagle-backup-.*\.encrypted\.json$/,
  )
  await expect(page.getByText('Encrypted backup downloaded.')).toBeVisible()

  const violations = await page.evaluate(() => window.__beagleCspViolations!)
  expect(violations).toEqual([])
})

test('quota failure never shows Saved, keeps the draft, blocks lock and succeeds on retry', async ({
  page,
}) => {
  await page.clock.install({ time: new Date(2026, 11, 15, 12) })
  await setupFreshApp(page)
  await dismissInstallGuideIfVisible(page)

  const day = page.locator('time[datetime="2026-12-15"]').locator('..')
  await day.click()
  const editor = page.getByRole('dialog')
  const morning = editor.getByRole('group', { name: 'Morning', exact: true })

  await page.evaluate(() => {
    window.__beagleOriginalIdbAdd = IDBObjectStore.prototype.add
    Object.defineProperty(IDBObjectStore.prototype, 'add', {
      configurable: true,
      writable: true,
      value: () => {
        throw new DOMException('Synthetic quota failure', 'QuotaExceededError')
      },
    })
  })

  await morning.getByRole('button', { name: 'Good', exact: true }).click()
  await expect(editor.getByRole('alert')).toContainText(
    'Device storage is full. Changes have not been saved.',
  )
  await expect(editor).not.toContainText('Saved to encrypted device storage.')
  await expect(editor.getByRole('status')).toHaveCount(0)
  await page.keyboard.press('Escape')

  // The failed draft remains visible in memory and cannot be silently dropped.
  await page.getByRole('button', { name: 'Lock now' }).click()
  await expect(
    page.getByText(/Lock cancelled because changes have not been saved/),
  ).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Calendar', exact: true }),
  ).toBeVisible()

  await page.evaluate(() => {
    if (window.__beagleOriginalIdbAdd) {
      Object.defineProperty(IDBObjectStore.prototype, 'add', {
        configurable: true,
        writable: true,
        value: window.__beagleOriginalIdbAdd,
      })
    }
  })
  await page.getByRole('button', { name: 'Retry', exact: true }).click()
  await expect(page.locator('.save-status')).toContainText(
    'Saved to encrypted device storage.',
  )
  await expect(day).toContainText('✓')

  await page.reload()
  await unlockWithPin(page)
  await expect(day).toContainText('✓')
})

test('shows persistence-denied storage health without implying durable storage', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.storage, 'persisted', {
      configurable: true,
      value: async () => false,
    })
    Object.defineProperty(navigator.storage, 'persist', {
      configurable: true,
      value: async () => false,
    })
    Object.defineProperty(navigator.storage, 'estimate', {
      configurable: true,
      value: async () => ({
        usage: 900 * 1024 * 1024,
        quota: 1000 * 1024 * 1024,
      }),
    })
  })
  await setupFreshApp(page)
  await dismissInstallGuideIfVisible(page)

  await page.getByRole('link', { name: 'Settings' }).click()
  await openSettingsSection(page, 'storage')
  const panel = page.locator('.storage-health')
  await expect(panel).toContainText('Storage health status: Warning')
  await expect(panel).toContainText('Best effort')
  await panel
    .getByRole('button', { name: 'Request persistent storage' })
    .click()
  await expect(
    panel.getByText(/did not grant persistent storage/),
  ).toBeVisible()
  await expect(panel).toContainText('Best effort')
  await expect(panel).not.toContainText('Storage health status: Healthy')
})

test('does not reset or downgrade a future vault schema and preserves stored data', async ({
  page,
}) => {
  await page.goto('/favicon.svg')
  await page.evaluate(() => {
    return new Promise<void>((resolve, reject) => {
      // Dexie maps schema version 4 to IndexedDB version 40 (×10).
      const request = indexedDB.open('beagle-vault', 40)
      request.onupgradeneeded = () => {
        const db = request.result
        for (const store of [
          'records',
          'metadata',
          'credentials',
          'settings',
          'future-marker',
        ]) {
          db.createObjectStore(store, { keyPath: 'id' })
        }
        request.transaction!.objectStore('metadata').put({
          id: 'future-marker',
          value: 'Synthetic future format',
        })
      }
      request.onsuccess = () => {
        request.result.close()
        resolve()
      }
      request.onerror = () => reject(request.error)
      request.onblocked = () =>
        reject(new Error('Synthetic future database blocked'))
    })
  })

  await page.goto('/')
  await expect(
    page.getByRole('heading', { name: 'Encrypted storage unavailable' }),
  ).toBeVisible()
  const alert = page.getByRole('alert')
  await expect(alert).toContainText('unsupported version')
  await expect(alert).toContainText('do not reset storage')
  await expect(
    page.getByRole('heading', { name: 'Set up your PIN' }),
  ).toHaveCount(0)

  const stored = await page.evaluate(() => {
    return new Promise<{ version: number; marker: unknown }>(
      (resolve, reject) => {
        const request = indexedDB.open('beagle-vault')
        request.onsuccess = () => {
          const db = request.result
          const transaction = db.transaction('metadata', 'readonly')
          const read = transaction.objectStore('metadata').get('future-marker')
          read.onsuccess = () => {
            const result = { version: db.version, marker: read.result }
            db.close()
            resolve(result)
          }
          read.onerror = () => reject(read.error)
        }
        request.onerror = () => reject(request.error)
      },
    )
  })
  expect(stored.version).toBe(40)
  expect(stored.marker).toMatchObject({
    id: 'future-marker',
    value: 'Synthetic future format',
  })

  await page.getByRole('button', { name: 'Check again' }).click()
  await expect(alert).toContainText('unsupported version')
})

test('runs the core flow on an emulated Android Chrome phone viewport without horizontal overflow', async ({
  browser,
}) => {
  const context = await browser.newContext({ ...devices['Pixel 7'] })
  const page = await context.newPage()
  try {
    await page.clock.install({ time: new Date(2026, 11, 15, 12) })
    await page.goto('http://127.0.0.1:4173/beagle-tracker/')
    await completeSetup(page)
    await dismissInstallGuideIfVisible(page)
    const fits = () =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)

    expect(await fits()).toBe(true)
    await page.getByText('Monthly summary', { exact: true }).click()
    expect(await fits()).toBe(true)

    await page.getByRole('link', { name: 'Settings' }).click()
    await page.getByRole('button', { name: 'Dark' }).click()
    await page.getByRole('button', { name: 'Large', exact: true }).click()
    await openSettingsSection(page, 'monthly-exports')
    await page.getByRole('button', { name: 'Previous export month' }).click()
    expect(await fits()).toBe(true)

    await page.getByRole('link', { name: 'Calendar', exact: true }).click()
    const day = page.locator('time[datetime="2026-12-15"]').locator('..')
    await day.tap()
    const editor = page.getByRole('dialog')
    await expect(editor).toBeVisible()
    expect(await fits()).toBe(true)
    await editor
      .getByRole('group', { name: 'Morning', exact: true })
      .getByRole('button', { name: 'Good', exact: true })
      .tap()
    await expect(editor.getByRole('status')).toContainText(
      'Saved to encrypted device storage.',
    )
    await page.keyboard.press('Escape')
    await expect(day).toContainText('✓')
  } finally {
    await context.close()
  }
})
