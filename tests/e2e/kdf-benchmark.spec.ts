import { expect, test } from '@playwright/test'
import { inspectRawVault, setupFreshApp, unlockWithPin } from './vault'

test('runs the native benchmark locally without approving policy or persisting its report', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await setupFreshApp(page)
  await expect(page.getByText('ⓘ Tags')).toBeVisible()
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.bringToFront()
  await expect(
    page.getByText('Android 13 / Chrome 159', { exact: true }),
  ).toBeVisible()
  const before = await page.evaluate(() =>
    Object.fromEntries(Object.entries(localStorage)),
  )
  const databasesBefore = await page.evaluate(() => indexedDB.databases())
  const vaultBefore = await inspectRawVault(page)
  const requests: string[] = []
  page.on('request', (request) => {
    if (['fetch', 'xhr'].includes(request.resourceType()))
      requests.push(request.url())
  })
  await page.getByRole('button', { name: 'Run local KDF benchmark' }).click()
  await expect(
    page.getByLabel('Benchmark report (select to copy)'),
  ).toBeVisible()
  const report = JSON.parse(
    await page.getByLabel('Benchmark report (select to copy)').inputValue(),
  )
  expect(report.targetHardwareVerified).toBe(false)
  expect(report.purpose).toContain('not production policy approval')
  expect(report.result.iterations).toBe(600000)
  expect(report.result.samplesMs).toHaveLength(3)
  expect(report.result.minimumMs).toBeGreaterThanOrEqual(0)
  expect(report.result.medianMs).toBeGreaterThanOrEqual(report.result.minimumMs)
  expect(report.result.maximumMs).toBeGreaterThanOrEqual(report.result.medianMs)
  expect(requests).toEqual([])
  expect(
    await page.evaluate(() => Object.fromEntries(Object.entries(localStorage))),
  ).toEqual(before)
  expect(await page.evaluate(() => indexedDB.databases())).toEqual(
    databasesBefore,
  )
  expect(await inspectRawVault(page)).toEqual(vaultBefore)
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    )
    .toBe(true)
  await page.reload()
  await unlockWithPin(page)
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await expect(
    page.getByLabel('Benchmark report (select to copy)'),
  ).toHaveCount(0)
})
