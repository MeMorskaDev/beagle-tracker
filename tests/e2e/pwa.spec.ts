import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import {
  completeSetup,
  lockNow,
  openSettingsSection,
  setupFreshApp,
  unlockWithPin,
} from './vault'

const PREVIEW_URL = 'http://127.0.0.1:4173/beagle-tracker/'
const OFFLINE_PIN = '739251'
const BACKUP_PASSWORD = 'synthetic-offline-backup-password'
const SYNTHETIC_NOTE = 'Synthetic offline cache secret note'

async function waitForOfflineServiceWorker(page: Page) {
  await page.waitForFunction(
    async () => {
      if (!('serviceWorker' in navigator)) return false
      const registration = await navigator.serviceWorker.ready
      const cacheNames = await caches.keys()
      return Boolean(
        registration.active &&
        navigator.serviceWorker.controller &&
        cacheNames.length,
      )
    },
    undefined,
    { timeout: 15_000 },
  )
}

async function dismissFirstVisitGuide(page: Page) {
  const notNow = page.getByRole('button', { name: 'Not now' })
  if (await notNow.isVisible().catch(() => false)) await notNow.click()
}

async function openDay(page: Page, date: string) {
  await page.locator(`time[datetime="${date}"]`).locator('..').click()
  return page.getByRole('dialog')
}

test.describe('PWA, offline and update lifecycle', () => {
  test('caches only public assets and supports offline unlock, CRUD and exports', async ({
    page,
    context,
  }) => {
    await page.clock.install({ time: new Date(2026, 11, 15, 12) })
    const recoveryKey = await setupFreshApp(page, OFFLINE_PIN)
    await waitForOfflineServiceWorker(page)
    await dismissFirstVisitGuide(page)

    await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible()

    // Create an entry online so the cache-boundary check has real data present.
    const onlineEditor = await openDay(page, '2026-12-15')
    const onlineMorning = onlineEditor.getByRole('group', {
      name: 'Morning',
      exact: true,
    })
    await onlineMorning
      .getByRole('button', { name: 'Good', exact: true })
      .click()
    await onlineMorning.locator('summary').click()
    await onlineMorning
      .getByLabel('Morning note', { exact: true })
      .fill(SYNTHETIC_NOTE)
    await expect(onlineEditor.getByRole('status')).toContainText(
      'Saved to encrypted device storage.',
    )
    await page.keyboard.press('Escape')

    const cacheReport = await page.evaluate(
      async (secrets) => {
        const names = await caches.keys()
        const urls: string[] = []
        const leaks: string[] = []
        for (const name of names) {
          const cache = await caches.open(name)
          for (const request of await cache.keys()) {
            urls.push(request.url)
            const response = await cache.match(request)
            if (!response) continue
            const text = await response.clone().text()
            for (const secret of secrets) {
              if (text.includes(secret))
                leaks.push(`${secret.slice(0, 8)}:${request.url}`)
            }
          }
        }
        return { names, urls, leaks }
      },
      [SYNTHETIC_NOTE, OFFLINE_PIN, recoveryKey, BACKUP_PASSWORD],
    )
    expect(cacheReport.names.length).toBeGreaterThan(0)
    expect(
      cacheReport.names.every((name) => name.startsWith('workbox-precache')),
    ).toBe(true)
    expect(cacheReport.leaks).toEqual([])
    for (const url of cacheReport.urls) {
      const parsed = new URL(url)
      expect(parsed.origin).toBe('http://127.0.0.1:4173')
      expect(parsed.pathname).toMatch(
        /^\/beagle-tracker\/(?:index\.html|manifest\.webmanifest|favicon\.svg|config\/tags\.yaml|icons\/[^/]+\.png|assets\/[^/]+\.(?:js|css))$/,
      )
    }
    expect(
      cacheReport.urls.some((url) =>
        new URL(url).pathname.endsWith('/config/tags.yaml'),
      ),
    ).toBe(true)
    expect(
      cacheReport.urls.some((url) =>
        /\/assets\/index-.*\.js$/.test(new URL(url).pathname),
      ),
    ).toBe(true)

    await context.setOffline(true)
    await page.reload()
    await unlockWithPin(page, OFFLINE_PIN)
    await expect(
      page.getByRole('heading', { name: 'Calendar', exact: true }),
    ).toBeVisible()

    const day = page.locator('time[datetime="2026-12-15"]').locator('..')
    await expect(day).toContainText('✓')
    await day.click()
    const editor = page.getByRole('dialog')
    const morning = editor.getByRole('group', { name: 'Morning', exact: true })
    const evening = editor.getByRole('group', { name: 'Evening', exact: true })
    await expect(
      morning.getByLabel('Morning note', { exact: true }),
    ).toHaveValue(SYNTHETIC_NOTE)
    // Offline CRUD on top of the cached app shell and public tag configuration.
    await evening.getByRole('button', { name: 'D: Dyspepsia' }).click()
    await expect(editor.getByRole('status')).toContainText(
      'Saved to encrypted device storage.',
    )
    await page.keyboard.press('Escape')
    await expect(day).toContainText('D')

    // Reloading while offline relaunches from the cached app version and keeps data.
    await page.reload()
    await unlockWithPin(page, OFFLINE_PIN)
    await expect(day).toContainText('✓')
    await expect(day).toContainText('D')
    await page.getByRole('button', { name: 'Previous month' }).click()
    await expect(
      page.getByRole('heading', { name: /November 2026/ }),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Today' }).click()
    await expect(
      page.getByRole('heading', { name: /December 2026/ }),
    ).toBeVisible()

    // Monthly exports moved to Settings and work offline without network access.
    await page.getByRole('link', { name: 'Settings' }).click()
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
    await openSettingsSection(page, 'monthly-exports')
    await expect(
      page.getByRole('heading', { name: 'December 2026' }),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Previous export month' }).click()
    await expect(
      page.getByRole('heading', { name: 'November 2026' }),
    ).toBeVisible()
    await page.getByRole('button', { name: 'This month' }).click()
    await expect(
      page.getByRole('heading', { name: 'December 2026' }),
    ).toBeVisible()
    await page
      .getByLabel(
        /I understand the CSV export contains sensitive health information/,
      )
      .check()
    const [csvDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export CSV' }).click(),
    ])
    expect(csvDownload.suggestedFilename()).toMatch(/\.csv$/)
    const [pngDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export PNG snapshot' }).click(),
    ])
    expect(pngDownload.suggestedFilename()).toMatch(/\.png$/)

    // Full encrypted backup export also works offline; only public assets are cached.
    await openSettingsSection(page, 'backup')
    await page
      .getByLabel('New backup password', { exact: true })
      .fill(BACKUP_PASSWORD)
    await page
      .getByLabel('Confirm new backup password', { exact: true })
      .fill(BACKUP_PASSWORD)
    const [backupDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export encrypted backup' }).click(),
    ])
    expect(backupDownload.suggestedFilename()).toMatch(
      /^beagle-backup-.*\.encrypted\.json$/,
    )
    await expect(page.getByText('Encrypted backup downloaded.')).toBeVisible()
    await openSettingsSection(page, 'offline')
    await expect(
      page.locator('.pwa-settings').getByText('Offline', { exact: true }),
    ).toBeVisible()

    const urlsAfterOfflineUse = await page.evaluate(async () => {
      const urls: string[] = []
      for (const name of await caches.keys()) {
        const cache = await caches.open(name)
        for (const request of await cache.keys()) urls.push(request.url)
      }
      return urls
    })
    expect(
      urlsAfterOfflineUse.every((url) =>
        /^http:\/\/127\.0\.0\.1:4173\/beagle-tracker\//.test(url),
      ),
    ).toBe(true)
    expect(
      urlsAfterOfflineUse.some(
        (url) =>
          url.includes('beagle-vault') ||
          url.includes('backup') ||
          url.includes('2026-12-15'),
      ),
    ).toBe(false)

    // The offline session can still be locked normally.
    await lockNow(page)
    await expect(
      page.getByRole('heading', { name: 'Unlock Beagle' }),
    ).toBeVisible()
  })

  test('notifies about an update, does not interrupt an active edit, and activates after confirmation', async ({
    page,
  }) => {
    const swPath = resolve('dist', 'sw.js')
    const originalServiceWorker = readFileSync(swPath)
    try {
      await page.clock.install({ time: new Date(2026, 11, 15, 12) })
      await page.goto('/')
      await completeSetup(page)
      await waitForOfflineServiceWorker(page)
      await dismissFirstVisitGuide(page)

      await page.getByRole('link', { name: 'Settings' }).click()
      await openSettingsSection(page, 'offline')
      await expect(
        page.getByRole('button', { name: 'Check for updates' }),
      ).toBeEnabled()

      // Serve a changed worker script to simulate a newly deployed app version.
      writeFileSync(
        swPath,
        `${originalServiceWorker.toString()}\n// synthetic update for lifecycle test\n`,
      )
      await page.getByRole('button', { name: 'Check for updates' }).click()
      await expect(
        page.getByText('A new version of Beagle is ready.'),
      ).toBeVisible({ timeout: 20_000 })

      await page.getByRole('link', { name: 'Calendar', exact: true }).click()
      await page.evaluate(() => {
        ;(
          window as unknown as { __beagleUpdateProbe?: string }
        ).__beagleUpdateProbe = 'still-current-page'
      })
      const editor = await openDay(page, '2026-12-15')
      const morning = editor.getByRole('group', {
        name: 'Morning',
        exact: true,
      })
      await morning.getByRole('button', { name: 'Good', exact: true }).click()
      await expect(editor.getByRole('status')).toContainText(
        'Saved to encrypted device storage.',
      )
      await page.waitForTimeout(500)
      // The ready update must not reload or close the open editor.
      await expect(editor).toBeVisible()
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              (window as unknown as { __beagleUpdateProbe?: string })
                .__beagleUpdateProbe,
          ),
        )
        .toBe('still-current-page')

      await page.keyboard.press('Escape')
      await expect(editor).not.toBeVisible()
      await page
        .locator('.update-notice')
        .getByRole('button', { name: 'Restart to update' })
        .click()
      await expect(
        page.getByRole('heading', { name: 'Unlock Beagle' }),
      ).toBeVisible({ timeout: 20_000 })
      const probeAfterReload = await page.evaluate(
        () =>
          (window as unknown as { __beagleUpdateProbe?: string })
            .__beagleUpdateProbe,
      )
      expect(probeAfterReload).toBeUndefined()

      await unlockWithPin(page)
      await expect(
        page.locator('time[datetime="2026-12-15"]').locator('..'),
      ).toContainText('✓')
      const serviceWorkerState = await page.evaluate(async () => {
        const registration = await navigator.serviceWorker.ready
        return {
          waiting: Boolean(registration.waiting),
          controller: Boolean(navigator.serviceWorker.controller),
        }
      })
      expect(serviceWorkerState).toEqual({
        waiting: false,
        controller: true,
      })
    } finally {
      writeFileSync(swPath, originalServiceWorker)
    }
  })

  test('shows the first-visit installation guide and reopens it from Settings', async ({
    page,
  }) => {
    await page.goto('/')
    await completeSetup(page)
    await expect(
      page.getByRole('heading', { name: 'Install Beagle on your phone' }),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Not now' }).click()
    await expect(
      page.getByRole('heading', { name: 'Install Beagle on your phone' }),
    ).not.toBeVisible()
    expect(
      await page.evaluate(() =>
        localStorage.getItem('beagle:pwa-install-guide-dismissed:v1'),
      ),
    ).toBe('true')

    await page.getByRole('link', { name: 'Settings' }).click()
    await openSettingsSection(page, 'offline')
    await page.getByRole('button', { name: 'Installation guide' }).click()
    await expect(
      page.getByRole('heading', { name: 'Install Beagle on your phone' }),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Hide installation guide' }).click()
    await expect(
      page.getByRole('heading', { name: 'Install Beagle on your phone' }),
    ).not.toBeVisible()
  })

  test('shows a friendly unsupported-browser message for Firefox without starting the tracker', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      userAgent:
        'Mozilla/5.0 (Android 13; Mobile; rv:159.0) Gecko/159.0 Firefox/159.0',
    })
    const page = await context.newPage()
    try {
      await page.goto(PREVIEW_URL)
      await expect(
        page.getByRole('heading', {
          name: 'This browser is not supported yet',
        }),
      ).toBeVisible()
      await expect(page.getByRole('alert')).toContainText(
        'Beagle is not supported in Firefox',
      )
      await expect(
        page.getByRole('heading', { name: 'Set up your PIN' }),
      ).toHaveCount(0)
    } finally {
      await context.close()
    }
  })
})
