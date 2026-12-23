import { expect, test } from '@playwright/test'

test('uses the monthly calendar, tag legend and persistent static-host navigation', async ({ page }) => {
  await page.goto('/')

  await expect(
    page.getByRole('heading', { name: 'Calendar', exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('columnheader', { name: 'Monday' })).toBeVisible()
  await page.getByText('ⓘ Tags').click()
  await expect(page.getByText('Apocalypse')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Previous month' })).toBeVisible()

  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await page.getByRole('button', { name: 'Dark' }).click()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await expect(page.locator('html')).toHaveClass(/dark/)
})

test('fits a narrow phone viewport without horizontal scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await page.goto('/')

  await expect(page.getByRole('heading', { name: 'Calendar', exact: true })).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    .toBe(true)
})
