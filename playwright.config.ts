import { defineConfig, devices } from '@playwright/test'

const baseURL = 'http://127.0.0.1:5173/beagle-tracker/'
const previewURL = 'http://127.0.0.1:4173/beagle-tracker/'
const productionSpecs = /(?:pwa|hardening|accessibility)\.spec\.ts$/

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  // Browser suites include a service-worker update test that temporarily edits
  // the built sw.js; serial execution avoids cross-project races.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: productionSpecs,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'production',
      testMatch: productionSpecs,
      fullyParallel: false,
      use: { ...devices['Desktop Chrome'], baseURL: previewURL },
    },
  ],
  webServer: [
    {
      command: 'npm run dev -- --host 127.0.0.1',
      url: baseURL,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    {
      command:
        'npm run build && npm run preview -- --host 127.0.0.1 --port 4173',
      url: previewURL,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
})
