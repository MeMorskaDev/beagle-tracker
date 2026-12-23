import { expect, test } from '@playwright/test'

test('opens the foundation shell and navigates between primary sections', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByRole('heading', { name: 'A clearer picture, one day at a time.' })).toBeVisible()
  await expect(page.getByText('No health observations are stored in this foundation release.')).toBeVisible()

  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
})
