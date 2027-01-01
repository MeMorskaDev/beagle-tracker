import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import {
  completeSetup,
  openSettingsSection,
  setupFreshApp,
  TEST_PIN,
} from './vault'

const BACKUP_PASSWORD = 'synthetic-backup-password'

async function addNoteOnDay(page: import('@playwright/test').Page) {
  const day = page.locator('time[datetime="2026-12-15"]').locator('..')
  await day.click()
  const editor = page.getByRole('dialog')
  const morning = editor.getByRole('group', { name: 'Morning', exact: true })
  await morning.getByRole('button', { name: 'Good', exact: true }).click()
  await morning.locator('summary').click()
  await morning
    .getByLabel('Morning note', { exact: true })
    .fill('Synthetic backup secret note')
  await expect(editor.getByRole('status')).toContainText(
    'Saved to encrypted device storage.',
  )
  await page.keyboard.press('Escape')
}

test('exports encrypted backup and monthly CSV/PNG, updates reminder only after successful export, then restores on a clean profile', async ({
  page,
  browser,
}) => {
  await page.clock.install({ time: new Date(2026, 11, 15, 12) })
  await setupFreshApp(page)
  await addNoteOnDay(page)

  const initialMetadata = await page.evaluate(() => {
    const raw = localStorage.getItem('beagle:backup-metadata:v1')
    return raw ? (JSON.parse(raw) as Record<string, unknown>) : null
  })
  expect(initialMetadata).not.toBeNull()
  expect(initialMetadata?.lastBackupAt).toBeUndefined()

  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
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
  const backupPath = await backupDownload.path()
  if (!backupPath) throw new Error('Encrypted backup download path missing')
  const backupText = readFileSync(backupPath, 'utf8')
  expect(backupText).not.toContain('Synthetic backup secret note')
  expect(backupText).not.toContain(TEST_PIN)
  expect(backupText).not.toContain(BACKUP_PASSWORD)
  const backupContainer = JSON.parse(backupText) as {
    format: string
    kind: string
    kdf: { iterations: number }
  }
  expect(backupContainer.format).toBe('beagle-encrypted-container')
  expect(backupContainer.kind).toBe('full-backup')
  expect(backupContainer.kdf.iterations).toBe(600000)
  await expect(page.getByText('Encrypted backup downloaded.')).toBeVisible()
  const exportedMetadata = await page.evaluate(() => {
    const raw = localStorage.getItem('beagle:backup-metadata:v1')
    return raw ? (JSON.parse(raw) as Record<string, unknown>) : null
  })
  expect(typeof exportedMetadata?.lastBackupAt).toBe('string')

  // Monthly CSV and PNG exports for the selected month are in Settings.
  await page.getByRole('link', { name: 'Calendar', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Calendar', exact: true }),
  ).toBeVisible()
  await expect(page.locator('#monthly-export')).toHaveCount(0)
  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await openSettingsSection(page, 'monthly-exports')
  await expect(
    page.getByRole('heading', { name: 'December 2026' }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Export CSV' })).toBeVisible()
  await page
    .getByLabel(
      /I understand the CSV export contains sensitive health information/i,
    )
    .check()
  const [csvDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export CSV' }).click(),
  ])
  expect(csvDownload.suggestedFilename()).toBe('beagle-2026-12.csv')
  const csvPath = await csvDownload.path()
  if (!csvPath) throw new Error('CSV download path missing')
  const csv = readFileSync(csvPath, 'utf8')
  expect(csv.split('\r\n')[0]).toContain('date,period,status')
  expect(csv).toContain('2026-12-15,morning,good')
  expect(csv).toContain('Synthetic backup secret note')
  expect(csv.split('\r\n').filter(Boolean)).toHaveLength(2)

  const [pngDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export PNG snapshot' }).click(),
  ])
  expect(pngDownload.suggestedFilename()).toBe('beagle-2026-12.png')
  const pngPath = await pngDownload.path()
  if (!pngPath) throw new Error('PNG download path missing')
  const png = readFileSync(pngPath)
  expect([...png.subarray(0, 8)]).toEqual([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ])
  expect(png.byteLength).toBeGreaterThan(10_000)

  // Restore in a clean browser context (fresh IndexedDB and localStorage).
  const cleanContext = await browser.newContext()
  const cleanPage = await cleanContext.newPage()
  try {
    await cleanPage.clock.install({ time: new Date(2026, 11, 15, 12) })
    await cleanPage.goto(new URL('/beagle-tracker/', page.url()).toString())
    await completeSetup(cleanPage)
    await cleanPage.getByRole('link', { name: 'Settings' }).click()
    await expect(
      cleanPage.getByRole('heading', { name: 'Settings' }),
    ).toBeVisible()
    await openSettingsSection(cleanPage, 'backup')

    const fileInput = cleanPage.getByLabel('Choose backup file to restore')
    await fileInput.setInputFiles(backupPath)
    await cleanPage
      .getByLabel('Backup password for selected file', { exact: true })
      .fill('wrong-backup-password')
    await cleanPage.getByRole('button', { name: 'Decrypt and preview' }).click()
    await expect(cleanPage.getByRole('alert')).toContainText(
      'Incorrect backup password or damaged backup file',
    )
    await expect(
      cleanPage.getByRole('heading', { name: 'Backup preview' }),
    ).toHaveCount(0)

    await cleanPage
      .getByLabel('Backup password for selected file', { exact: true })
      .fill(BACKUP_PASSWORD)
    await cleanPage.getByRole('button', { name: 'Decrypt and preview' }).click()
    await expect(
      cleanPage.getByRole('heading', { name: 'Backup preview' }),
    ).toBeVisible()
    const replaceButton = cleanPage.getByRole('button', {
      name: 'Replace all observations and tags',
    })
    await expect(replaceButton).toBeDisabled()
    await cleanPage
      .getByLabel(
        /I understand that restoring replaces all current observations and symptom tags/i,
      )
      .check()
    await replaceButton.click()
    await expect(
      cleanPage.getByText(/Backup restored\. 1 observation across 1 day/),
    ).toBeVisible()

    const cleanMetadata = await cleanPage.evaluate(() => {
      const raw = localStorage.getItem('beagle:backup-metadata:v1')
      return raw ? (JSON.parse(raw) as Record<string, unknown>) : null
    })
    expect(cleanMetadata?.lastBackupAt).toBeUndefined()

    await cleanPage.getByRole('link', { name: 'Calendar', exact: true }).click()
    const restoredDay = cleanPage
      .locator('time[datetime="2026-12-15"]')
      .locator('..')
    await expect(restoredDay).toContainText('✓')
    await restoredDay.click()
    await expect(
      cleanPage.getByLabel('Morning note', { exact: true }),
    ).toHaveValue('Synthetic backup secret note')
  } finally {
    await cleanContext.close()
  }
})
