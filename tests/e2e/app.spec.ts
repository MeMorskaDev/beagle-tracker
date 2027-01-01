import { expect, test } from '@playwright/test'
import {
  completeSetup,
  inspectRawVault,
  lockNow,
  openSettingsSection,
  setupFreshApp,
  TEST_PIN,
  TEST_PIN_CHANGED,
  unlockWithPin,
} from './vault'

test('uses the monthly calendar, tag legend and persistent static-host navigation', async ({
  page,
}) => {
  await setupFreshApp(page)

  await expect(
    page.getByRole('heading', { name: 'Calendar', exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('columnheader', { name: 'Monday' })).toBeVisible()
  await page.getByText('ⓘ Tags').click()
  await expect(page.getByText('Apocalypse')).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Previous month' }),
  ).toBeVisible()

  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await page.getByRole('button', { name: 'Dark' }).click()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.reload()
  await unlockWithPin(page)
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await expect(page.locator('html')).toHaveClass(/dark/)
})

test('fits a narrow phone viewport without horizontal scrolling', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await page.goto('/')
  await expect(
    page.getByRole('heading', { name: 'Set up your PIN' }),
  ).toBeVisible()
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    )
    .toBe(true)
  await completeSetup(page)
  await expect(
    page.getByRole('heading', { name: 'Calendar', exact: true }),
  ).toBeVisible()
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    )
    .toBe(true)
})

test('edits encrypted periods by keyboard, confirms deletion and restores focus', async ({
  page,
}) => {
  await page.clock.install({ time: new Date(2026, 11, 15, 12) })
  await setupFreshApp(page)
  const day = page
    .getByRole('cell')
    .filter({ has: page.locator('time[datetime="2026-12-15"]') })
    .getByRole('button')
  await day.focus()
  await page.keyboard.press('Enter')
  const editor = page.getByRole('dialog')
  await expect(editor).toBeVisible()
  const morning = editor.getByRole('group', { name: 'Morning', exact: true })
  const evening = editor.getByRole('group', { name: 'Evening', exact: true })
  await morning.getByRole('button', { name: 'Good', exact: true }).click()
  await morning.getByRole('button', { name: 'C: Constipation' }).click()
  await morning.getByRole('button', { name: 'D: Dyspepsia' }).click()
  await expect(
    morning.getByRole('button', { name: 'Good', exact: true }),
  ).toHaveAttribute('aria-pressed', 'false')
  await evening.getByRole('button', { name: 'Good', exact: true }).click()
  await morning.locator('summary').click()
  await morning
    .getByLabel('Morning note', { exact: true })
    .fill('Synthetic browser fixture')
  await expect(editor.getByRole('status')).toContainText(
    'Saved to encrypted device storage.',
  )
  // Native modal focus wraps, rather than escaping into the calendar.
  await editor.getByRole('button', { name: 'Delete day', exact: true }).focus()
  await page.keyboard.press('Tab')
  await expect(
    editor.getByRole('button', { name: 'Close editor' }),
  ).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(
    editor.getByRole('button', { name: 'Delete day', exact: true }),
  ).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(editor).not.toBeVisible()
  await expect(day).toBeFocused()
  await expect(day.locator('.calendar-tag')).toHaveText(['C', 'D'])
  await expect(day).toContainText('✓')
  await day.click()
  await expect(editor.getByLabel('Morning note', { exact: true })).toBeVisible()
  await expect(editor.getByLabel('Morning note', { exact: true })).toHaveValue(
    'Synthetic browser fixture',
  )
  await editor.getByRole('button', { name: 'Delete day', exact: true }).click()
  const confirmation = page.getByRole('alertdialog')
  await expect(
    confirmation.getByRole('button', { name: 'Keep day' }),
  ).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(editor).toBeVisible()
  await expect(
    editor.getByRole('button', { name: 'Delete day', exact: true }),
  ).toBeFocused()
  await expect(editor.getByLabel('Morning note', { exact: true })).toHaveValue(
    'Synthetic browser fixture',
  )
  await editor.getByRole('button', { name: 'Delete day', exact: true }).click()
  await confirmation.getByRole('button', { name: 'Confirm delete day' }).click()
  await expect(
    editor.getByRole('button', { name: 'Delete day', exact: true }),
  ).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(day).not.toContainText('✓')
  await page.getByText('Monthly summary', { exact: true }).click()
  await expect(page.locator('.summary-counts')).toContainText('62')
  await expect(
    page.locator('time[datetime="2026-12-16"]').locator('..'),
  ).toBeDisabled()
})

test('encrypted entries survive navigation and reload and editor fits large text', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await page.clock.install({ time: new Date(2026, 11, 15, 12) })
  await setupFreshApp(page)
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Large', exact: true }).click()
  await page.getByRole('button', { name: 'Dark', exact: true }).click()
  await page.getByRole('link', { name: 'Calendar', exact: true }).click()
  const day = page.locator('time[datetime="2026-12-15"]').locator('..')
  await day.click()
  const editor = page.getByRole('dialog')
  await editor
    .getByRole('group', { name: 'Morning', exact: true })
    .getByRole('button', { name: 'Good', exact: true })
    .click()
  await expect(editor.getByRole('status')).toContainText(
    'Saved to encrypted device storage.',
  )
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    )
    .toBe(true)
  await expect
    .poll(() =>
      editor.evaluate((element) => element.scrollWidth <= element.clientWidth),
    )
    .toBe(true)
  await page.keyboard.press('Escape')
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('link', { name: 'Calendar', exact: true }).click()
  await expect(day).toContainText('✓')
  expect(
    await page.evaluate(() =>
      Object.values(localStorage).some((value) =>
        value.includes('"kind":"good"'),
      ),
    ),
  ).toBe(false)
  await page.reload()
  await unlockWithPin(page)
  await expect(
    page.getByRole('heading', { name: 'Calendar', exact: true }),
  ).toBeVisible()
  await expect(day).toContainText('✓')
})

test('stores only ciphertext at rest and locks and unlocks with the encrypted PIN', async ({
  page,
}) => {
  await page.clock.install({ time: new Date(2026, 11, 15, 12) })
  const recoveryKey = await setupFreshApp(page)
  const day = page.locator('time[datetime="2026-12-15"]').locator('..')
  await day.click()
  const editor = page.getByRole('dialog')
  const morning = editor.getByRole('group', { name: 'Morning', exact: true })
  await morning.getByRole('button', { name: 'Good', exact: true }).click()
  await morning.locator('summary').click()
  await morning
    .getByLabel('Morning note', { exact: true })
    .fill('Synthetic confidential note')
  await expect(editor.getByRole('status')).toContainText(
    'Saved to encrypted device storage.',
  )
  await page.keyboard.press('Escape')

  const stored = await inspectRawVault(page)
  expect(stored.stores.sort()).toEqual([
    'credentials',
    'metadata',
    'records',
    'settings',
  ])
  expect(stored.recordCount).toBe(1)
  expect(stored.recordFields).toEqual([
    ['ciphertext', 'formatVersion', 'id', 'iv'],
  ])
  expect(stored.metadata[0]).toMatchObject({
    id: 'vault',
    formatVersion: 1,
  })
  expect(stored.metadata[0].revision).toBeGreaterThanOrEqual(1)
  expect(stored.metadata[0].fields).toEqual([
    'formatVersion',
    'id',
    'manifest',
    'revision',
    'vaultId',
  ])
  expect(stored.credentials[0]).toMatchObject({
    id: 'credentials',
    formatVersion: 1,
    kdf: {
      algorithm: 'PBKDF2',
      hash: 'SHA-256',
      derivedKey: 'AES-256-GCM',
      iterations: 600000,
    },
  })
  expect(stored.credentials[0].fields).not.toContain('pinPlaintext')
  expect(stored.allText).not.toContain(TEST_PIN)
  expect(stored.allText).not.toContain(recoveryKey)
  expect(stored.allText).not.toContain(recoveryKey.replaceAll('-', ''))
  expect(stored.allText).not.toContain('Synthetic confidential note')
  expect(stored.allText).not.toContain('2026-12-15')
  expect(
    await page.evaluate(() =>
      Object.values(localStorage).some(
        (value) =>
          value.includes('123456') ||
          value.includes('Synthetic confidential note'),
      ),
    ),
  ).toBe(false)
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0)

  await lockNow(page)
  await page.getByLabel('PIN', { exact: true }).fill('000000')
  await page.getByRole('button', { name: 'Unlock', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Incorrect PIN.')
  await expect(
    page.getByRole('heading', { name: 'Calendar', exact: true }),
  ).toHaveCount(0)
  await page.getByLabel('PIN', { exact: true }).fill(TEST_PIN)
  await page.getByRole('button', { name: 'Unlock', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Calendar', exact: true }),
  ).toBeVisible({ timeout: 10_000 })
  await expect(day).toContainText('✓')
  await day.click()
  await expect(page.getByLabel('Morning note', { exact: true })).toHaveValue(
    'Synthetic confidential note',
  )
})

test('recovers access with the recovery key and sets a new PIN', async ({
  page,
}) => {
  await page.clock.install({ time: new Date(2026, 11, 15, 12) })
  const recoveryKey = await setupFreshApp(page)
  const day = page.locator('time[datetime="2026-12-15"]').locator('..')
  await day.click()
  const editor = page.getByRole('dialog')
  const morning = editor.getByRole('group', { name: 'Morning', exact: true })
  await morning.getByRole('button', { name: 'Good', exact: true }).click()
  await morning.locator('summary').click()
  await morning
    .getByLabel('Morning note', { exact: true })
    .fill('Synthetic recovery note')
  await expect(editor.getByRole('status')).toContainText(
    'Saved to encrypted device storage.',
  )
  await page.keyboard.press('Escape')
  await lockNow(page)

  await page
    .getByRole('button', { name: 'Forgot PIN? Use recovery key' })
    .click()
  await page.getByLabel('Recovery key', { exact: true }).fill(recoveryKey)
  await page.getByLabel('New PIN', { exact: true }).fill(TEST_PIN_CHANGED)
  await page
    .getByLabel('Confirm new PIN', { exact: true })
    .fill(TEST_PIN_CHANGED)
  await page.getByRole('button', { name: 'Recover and set new PIN' }).click()
  await expect(
    page.getByRole('heading', { name: 'Calendar', exact: true }),
  ).toBeVisible({ timeout: 10_000 })
  await expect(day).toContainText('✓')
  await day.click()
  await expect(page.getByLabel('Morning note', { exact: true })).toHaveValue(
    'Synthetic recovery note',
  )
  await page.keyboard.press('Escape')

  await lockNow(page)
  await page.getByLabel('PIN', { exact: true }).fill(TEST_PIN)
  await page.getByRole('button', { name: 'Unlock', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Incorrect PIN.')
  await page.getByLabel('PIN', { exact: true }).fill(TEST_PIN_CHANGED)
  await page.getByRole('button', { name: 'Unlock', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Calendar', exact: true }),
  ).toBeVisible({ timeout: 10_000 })
  await expect(day).toContainText('✓')
})

test('progressive throttling persists across reload and blocks the correct PIN until the delay elapses', async ({
  page,
}) => {
  await page.clock.install({ time: new Date(2026, 11, 15, 12) })
  await setupFreshApp(page)
  await lockNow(page)

  for (let attempt = 1; attempt <= 4; attempt++) {
    await page.getByLabel('PIN', { exact: true }).fill('000000')
    await page.getByRole('button', { name: 'Unlock', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText('Incorrect PIN.')
  }
  await expect(page.getByRole('alert')).toContainText('Try again in 5 seconds.')

  await page.reload()
  await expect(
    page.getByRole('heading', { name: 'Unlock Beagle' }),
  ).toBeVisible()
  await page.getByLabel('PIN', { exact: true }).fill(TEST_PIN)
  await page.getByRole('button', { name: 'Unlock', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(
    'Too many incorrect attempts.',
  )
  await expect(
    page.getByRole('heading', { name: 'Calendar', exact: true }),
  ).toHaveCount(0)

  await page.clock.fastForward(5_000)
  await page.getByLabel('PIN', { exact: true }).fill(TEST_PIN)
  await page.getByRole('button', { name: 'Unlock', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Calendar', exact: true }),
  ).toBeVisible({ timeout: 10_000 })
})

test('changes PIN and replaces the recovery key while preserving observations', async ({
  page,
}) => {
  await page.clock.install({ time: new Date(2026, 11, 15, 12) })
  const oldRecoveryKey = await setupFreshApp(page)
  const day = page.locator('time[datetime="2026-12-15"]').locator('..')
  await day.click()
  const editor = page.getByRole('dialog')
  await editor
    .getByRole('group', { name: 'Morning', exact: true })
    .getByRole('button', { name: 'Good', exact: true })
    .click()
  await expect(editor.getByRole('status')).toContainText(
    'Saved to encrypted device storage.',
  )
  await page.keyboard.press('Escape')

  await page.getByRole('link', { name: 'Settings' }).click()
  await openSettingsSection(page, 'security')
  await page.getByLabel('Current PIN', { exact: true }).fill(TEST_PIN)
  await page.getByLabel('New PIN', { exact: true }).fill(TEST_PIN_CHANGED)
  await page
    .getByLabel('Confirm new PIN', { exact: true })
    .fill(TEST_PIN_CHANGED)
  await page.getByRole('button', { name: 'Change PIN' }).click()
  await expect(
    page.getByText('PIN changed. Existing observations were preserved.'),
  ).toBeVisible()
  await lockNow(page)
  await page.getByLabel('PIN', { exact: true }).fill(TEST_PIN)
  await page.getByRole('button', { name: 'Unlock', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Incorrect PIN.')
  await page.getByLabel('PIN', { exact: true }).fill(TEST_PIN_CHANGED)
  await page.getByRole('button', { name: 'Unlock', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible({
    timeout: 10_000,
  })
  await page.getByRole('link', { name: 'Calendar', exact: true }).click()
  await expect(day).toContainText('✓')

  await page.getByRole('link', { name: 'Settings' }).click()
  await openSettingsSection(page, 'security')
  await page
    .getByLabel('Current PIN to regenerate recovery key')
    .fill(TEST_PIN_CHANGED)
  await page.getByRole('button', { name: 'Generate new recovery key' }).click()
  const newRecoveryKey = await page
    .getByLabel('Recovery key (save now)')
    .inputValue()
  expect(newRecoveryKey).not.toBe(oldRecoveryKey)
  await page.getByLabel(/I have saved this new recovery key/i).check()
  await page.getByRole('button', { name: 'Confirm new recovery key' }).click()
  await expect(page.getByText(/Recovery key replaced/)).toBeVisible()
  await lockNow(page)

  await page
    .getByRole('button', { name: 'Forgot PIN? Use recovery key' })
    .click()
  await page.getByLabel('Recovery key', { exact: true }).fill(oldRecoveryKey)
  await page.getByLabel('New PIN', { exact: true }).fill('111111')
  await page.getByLabel('Confirm new PIN', { exact: true }).fill('111111')
  await page.getByRole('button', { name: 'Recover and set new PIN' }).click()
  await expect(page.getByRole('alert')).toContainText(
    'Recovery key did not unlock this data.',
  )
  await page.getByLabel('Recovery key', { exact: true }).fill(newRecoveryKey)
  await page.getByLabel('New PIN', { exact: true }).fill('111111')
  await page.getByLabel('Confirm new PIN', { exact: true }).fill('111111')
  await page.getByRole('button', { name: 'Recover and set new PIN' }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible({
    timeout: 10_000,
  })
  await page.getByRole('link', { name: 'Calendar', exact: true }).click()
  await expect(day).toContainText('✓')
})

test('allows one active unlocked session across tabs', async ({
  page,
  context,
}) => {
  await setupFreshApp(page)
  const second = await context.newPage()
  try {
    await second.goto('/')
    await expect(
      second.getByRole('heading', { name: 'Unlock Beagle' }),
    ).toBeVisible()
    await second.getByLabel('PIN', { exact: true }).fill(TEST_PIN)
    await second.getByRole('button', { name: 'Unlock', exact: true }).click()
    await expect(second.getByRole('alert')).toContainText(
      'Another Beagle tab is already unlocked.',
    )
    await expect(
      second.getByRole('heading', { name: 'Calendar', exact: true }),
    ).toHaveCount(0)

    await lockNow(page)
    await second.getByLabel('PIN', { exact: true }).fill(TEST_PIN)
    await second.getByRole('button', { name: 'Unlock', exact: true }).click()
    await expect(
      second.getByRole('heading', { name: 'Calendar', exact: true }),
    ).toBeVisible({ timeout: 10_000 })
  } finally {
    await second.close()
  }
})

test('highlights a whole day when both Morning and Evening are Good', async ({
  page,
}) => {
  await page.clock.install({ time: new Date(2026, 11, 15, 12) })
  await setupFreshApp(page)
  const day = page.locator('time[datetime="2026-12-15"]').locator('..')
  const cell = day.locator('..')
  await expect(cell).not.toHaveClass(/calendar-day-all-good/)

  await day.click()
  const editor = page.getByRole('dialog')
  const morning = editor.getByRole('group', { name: 'Morning', exact: true })
  const evening = editor.getByRole('group', { name: 'Evening', exact: true })
  await morning.getByRole('button', { name: 'Good', exact: true }).click()
  await expect(cell).not.toHaveClass(/calendar-day-all-good/)
  await evening.getByRole('button', { name: 'Good', exact: true }).click()
  await expect(editor.getByRole('status')).toContainText(
    'Saved to encrypted device storage.',
  )
  await page.keyboard.press('Escape')

  await expect(cell).toHaveClass(/calendar-day-all-good/)
  await expect(day.locator('.period-good')).toHaveCount(2)

  await day.click()
  await evening.getByRole('button', { name: /^Good/ }).click()
  await expect(editor.getByRole('status')).toContainText(
    'Saved to encrypted device storage.',
  )
  await page.keyboard.press('Escape')
  await expect(cell).not.toHaveClass(/calendar-day-all-good/)
  await expect(day.locator('.period-good')).toHaveCount(1)
})

test('backup reminder opens and focuses the Backup and restore Settings section', async ({
  page,
}) => {
  await page.clock.install({ time: new Date(2026, 11, 15, 12) })
  await setupFreshApp(page)
  await page.evaluate(() => {
    localStorage.setItem(
      'beagle:backup-metadata:v1',
      JSON.stringify({
        enabled: true,
        intervalDays: 30,
        initializedAt: '2026-01-01T00:00:00.000Z',
        lastBackupAt: '2026-01-01T00:00:00.000Z',
        nextReminderAt: '2026-01-31T00:00:00.000Z',
      }),
    )
  })
  await page.reload()
  await unlockWithPin(page)
  await expect(page.locator('aside.backup-reminder')).toBeVisible()
  await page.getByRole('link', { name: 'Export backup' }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  const backupSection = page.locator('#backup')
  await expect(backupSection).toHaveAttribute('open', '')
  await expect(backupSection).toBeFocused()
  await expect(
    page.getByLabel('New backup password', { exact: true }),
  ).toBeVisible()
})

test('auto-locks after configured inactivity', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 15, 12) })
  await setupFreshApp(page)
  await page.getByRole('link', { name: 'Settings' }).click()
  await openSettingsSection(page, 'security')
  await page.getByLabel('Auto-lock after inactivity').selectOption('1')
  await page.getByRole('link', { name: 'Calendar', exact: true }).click()
  await page.clock.fastForward(61_000)
  await expect(
    page.getByRole('heading', { name: 'Unlock Beagle' }),
  ).toBeVisible()
})
