import { expect, test } from '@playwright/test'

test('uses the monthly calendar, tag legend and persistent static-host navigation', async ({
  page,
}) => {
  await page.goto('/')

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
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await expect(page.locator('html')).toHaveClass(/dark/)
})

test('fits a narrow phone viewport without horizontal scrolling', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await page.goto('/')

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

test('edits demo periods by keyboard, confirms deletion and restores focus', async ({
  page,
}) => {
  await page.clock.install({ time: new Date(2026, 11, 15, 12) })
  await page.goto('/')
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
    'Applied in memory only',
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
  await expect(day).toContainText('CD')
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

test('demo entries survive navigation but not reload and editor fits large text', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await page.clock.install({ time: new Date(2026, 11, 15, 12) })
  await page.goto('/')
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
  await expect(day).not.toContainText('✓')
})
