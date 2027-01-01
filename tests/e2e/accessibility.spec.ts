import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { openSettingsSection, TEST_PIN } from './vault'

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

async function expectNoAccessibilityViolations(page: Page, context: string) {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze()
  const violations = results.violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact,
    help: violation.help,
    nodes: violation.nodes.map((node) => ({
      target: node.target,
      summary: node.failureSummary,
    })),
  }))
  expect(
    violations,
    `${context}: ${JSON.stringify(violations, null, 2)}`,
  ).toEqual([])
}

async function dismissInstallGuide(page: Page) {
  const notNow = page.getByRole('button', { name: 'Not now' })
  if (await notNow.isVisible().catch(() => false)) await notNow.click()
}

test('passes automated WCAG 2.2 A/AA checks across setup, calendar, editor, settings and dark mode', async ({
  page,
}) => {
  // Avoid mid-transition colour blending while scanning theme changes.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.clock.install({ time: new Date(2026, 11, 15, 12) })
  await page.goto('/')

  await expectNoAccessibilityViolations(page, 'setup PIN screen')
  await page.getByLabel('Create PIN').fill(TEST_PIN)
  await page.getByLabel('Confirm PIN').fill(TEST_PIN)
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Save your recovery key' }),
  ).toBeVisible()
  await expectNoAccessibilityViolations(page, 'recovery key screen')
  await page
    .getByLabel(/I have saved this recovery key in a safe place/i)
    .check()
  await page.getByRole('button', { name: 'Create encrypted tracker' }).click()
  await expect(
    page.getByRole('heading', { name: 'Calendar', exact: true }),
  ).toBeVisible({ timeout: 15_000 })
  await dismissInstallGuide(page)

  await page.getByText('ⓘ Tags').click()
  await page.getByText('Monthly summary', { exact: true }).click()
  await expect(page.locator('#monthly-export')).toHaveCount(0)
  await expectNoAccessibilityViolations(page, 'calendar with expanded panels')

  const day = page.locator('time[datetime="2026-12-15"]').locator('..')
  await day.click()
  const editor = page.getByRole('dialog')
  const morning = editor.getByRole('group', { name: 'Morning', exact: true })
  const evening = editor.getByRole('group', { name: 'Evening', exact: true })
  await morning.getByRole('button', { name: 'Good', exact: true }).click()
  await morning.locator('summary').click()
  await morning
    .getByLabel('Morning note', { exact: true })
    .fill('Synthetic note')
  await evening.getByRole('button', { name: 'Good', exact: true }).click()
  await expect(editor.getByRole('status')).toContainText(
    'Saved to encrypted device storage.',
  )
  await expectNoAccessibilityViolations(page, 'day editor light')
  await page.keyboard.press('Escape')

  const symptomDay = page.locator('time[datetime="2026-12-14"]').locator('..')
  await symptomDay.click()
  const symptomEditor = page.getByRole('dialog')
  const symptomMorning = symptomEditor.getByRole('group', {
    name: 'Morning',
    exact: true,
  })
  await symptomMorning.getByRole('button', { name: 'C: Constipation' }).click()
  await symptomMorning.getByRole('button', { name: 'D: Dyspepsia' }).click()
  await expect(symptomEditor.getByRole('status')).toContainText(
    'Saved to encrypted device storage.',
  )
  await page.keyboard.press('Escape')
  await expect(
    page
      .locator('.calendar-day')
      .filter({ has: page.locator('time[datetime="2026-12-15"]') }),
  ).toHaveClass(/calendar-day-all-good/)
  await expectNoAccessibilityViolations(
    page,
    'calendar with Good and symptom indicators light',
  )

  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await expectNoAccessibilityViolations(page, 'settings light')
  for (const id of [
    'tags',
    'backup',
    'monthly-exports',
    'security',
    'storage',
    'offline',
  ] as const) {
    await openSettingsSection(page, id)
  }
  await expect(
    page.getByRole('heading', { name: 'December 2026' }),
  ).toBeVisible()
  await expectNoAccessibilityViolations(
    page,
    'settings all sections open light',
  )

  await page.getByRole('button', { name: 'Dark' }).click()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await expectNoAccessibilityViolations(page, 'settings dark')
  await page.getByRole('link', { name: 'Calendar', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Calendar', exact: true }),
  ).toBeVisible()
  await expectNoAccessibilityViolations(page, 'calendar dark')
  await day.click()
  await expectNoAccessibilityViolations(page, 'day editor dark')
  await page.keyboard.press('Escape')
})

test('supports keyboard navigation, large text reflow and adequate touch targets', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await page.clock.install({ time: new Date(2026, 11, 15, 12) })
  await page.goto('/')
  await page.getByLabel('Create PIN').fill(TEST_PIN)
  await page.getByLabel('Confirm PIN').fill(TEST_PIN)
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page
    .getByLabel(/I have saved this recovery key in a safe place/i)
    .check()
  await page.getByRole('button', { name: 'Create encrypted tracker' }).click()
  await expect(
    page.getByRole('heading', { name: 'Calendar', exact: true }),
  ).toBeVisible({ timeout: 15_000 })
  await dismissInstallGuide(page)

  await page.getByRole('link', { name: 'Beagle home' }).focus()
  await page.keyboard.press('Tab')
  await expect(
    page.getByRole('link', { name: 'Calendar', exact: true }),
  ).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Settings' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()

  await page.getByRole('button', { name: 'Dark' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.getByRole('button', { name: 'Large', exact: true }).click()
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    )
    .toBe(true)

  const sizes = await page.evaluate(() => {
    const navLinks = Array.from(document.querySelectorAll('nav a, nav button'))
    const options = Array.from(
      document.querySelectorAll(
        '.settings-section-summary, .setting-option, .today-button',
      ),
    )
    return [...navLinks, ...options]
      .filter((element) => element.getClientRects().length > 0)
      .map((element) => {
        const rect = element.getBoundingClientRect()
        return {
          label:
            element.getAttribute('aria-label') ??
            element.textContent?.trim().slice(0, 30),
          width: rect.width,
          height: rect.height,
        }
      })
  })
  for (const size of sizes) {
    expect(
      size.height,
      `${size.label} touch target height`,
    ).toBeGreaterThanOrEqual(44)
  }

  await page.getByRole('link', { name: 'Calendar', exact: true }).click()
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    )
    .toBe(true)
  const day = page.locator('time[datetime="2026-12-15"]').locator('..')
  await expect(day).toHaveAccessibleName(
    /Edit Tuesday, December 15, 2026\. Morning: No status\. Evening: No status/,
  )
})
