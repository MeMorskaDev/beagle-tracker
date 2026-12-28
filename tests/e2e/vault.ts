import { expect, type Page } from '@playwright/test'

export const TEST_PIN = '123456'
export const TEST_PIN_CHANGED = '654321'

export async function completeSetup(page: Page, pin = TEST_PIN) {
  await expect(
    page.getByRole('heading', { name: 'Set up your PIN' }),
  ).toBeVisible()
  await page.getByLabel('Create PIN').fill(pin)
  await page.getByLabel('Confirm PIN').fill(pin)
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Save your recovery key' }),
  ).toBeVisible()
  const recoveryKey = await page
    .getByLabel('Recovery key (save now)')
    .inputValue()
  await page
    .getByLabel(/I have saved this recovery key in a safe place/i)
    .check()
  await page.getByRole('button', { name: 'Create encrypted tracker' }).click()
  await expect(
    page.getByRole('heading', { name: 'Calendar', exact: true }),
  ).toBeVisible({ timeout: 15_000 })
  return recoveryKey
}

export async function setupFreshApp(page: Page, pin = TEST_PIN) {
  await page.goto('/')
  return completeSetup(page, pin)
}

export async function unlockWithPin(page: Page, pin = TEST_PIN) {
  await expect(
    page.getByRole('heading', { name: 'Unlock Beagle' }),
  ).toBeVisible()
  await page.getByLabel('PIN', { exact: true }).fill(pin)
  await page.getByRole('button', { name: 'Unlock', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Unlock Beagle' })).toBeHidden(
    { timeout: 10_000 },
  )
}

export async function openSettingsSection(
  page: Page,
  id:
    | 'appearance'
    | 'backup'
    | 'monthly-exports'
    | 'security'
    | 'storage'
    | 'offline',
) {
  const details = page.locator(`#${id}`)
  if (
    !(await details.evaluate((element) => (element as HTMLDetailsElement).open))
  ) {
    await details.locator(':scope > summary').click()
  }
  await expect(details).toHaveAttribute('open', '')
}

export async function lockNow(page: Page) {
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('button', { name: 'Lock now' })
    .click()
  await expect(
    page.getByRole('heading', { name: 'Unlock Beagle' }),
  ).toBeVisible()
}

export interface RawVaultInspection {
  stores: string[]
  recordFields: string[][]
  recordCount: number
  metadata: Array<Record<string, unknown>>
  credentials: Array<Record<string, unknown>>
  allText: string
}

export async function inspectRawVault(page: Page): Promise<RawVaultInspection> {
  return page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('beagle-vault')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const readAll = (name: string) =>
      new Promise<unknown[]>((resolve, reject) => {
        const transaction = database.transaction(name, 'readonly')
        const request = transaction.objectStore(name).getAll()
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
    const toText = (value: unknown): string => {
      if (typeof value === 'string') return value
      if (value instanceof ArrayBuffer) {
        return new TextDecoder('utf-8', { fatal: false }).decode(
          new Uint8Array(value),
        )
      }
      if (ArrayBuffer.isView(value)) {
        return new TextDecoder('utf-8', { fatal: false }).decode(
          new Uint8Array(value.buffer, value.byteOffset, value.byteLength),
        )
      }
      if (Array.isArray(value)) return value.map(toText).join('\n')
      if (value && typeof value === 'object') {
        return Object.entries(value)
          .map(([key, item]) => `${key}:${toText(item)}`)
          .join('\n')
      }
      return String(value)
    }
    try {
      const stores = Array.from(database.objectStoreNames)
      const records = stores.includes('records') ? await readAll('records') : []
      const metadata = stores.includes('metadata')
        ? await readAll('metadata')
        : []
      const credentials = stores.includes('credentials')
        ? await readAll('credentials')
        : []
      const recordObjects = records as Array<Record<string, unknown>>
      const metadataObjects = metadata as Array<Record<string, unknown>>
      const credentialObjects = credentials as Array<Record<string, unknown>>
      return {
        stores,
        recordCount: records.length,
        recordFields: recordObjects.map((record) => Object.keys(record).sort()),
        metadata: metadataObjects.map((row) => ({
          fields: Object.keys(row).sort(),
          id: row.id,
          formatVersion: row.formatVersion,
          revision: row.revision,
          vaultId: row.vaultId,
        })),
        credentials: credentialObjects.map((row) => ({
          fields: Object.keys(row).sort(),
          id: row.id,
          formatVersion: row.formatVersion,
          vaultId: row.vaultId,
          kdf: row.kdf,
          failedAttempts: row.failedAttempts,
          hasNextAllowedAttemptAt: row.nextAllowedAttemptAt !== undefined,
          pinFields:
            row.pin && typeof row.pin === 'object'
              ? Object.keys(row.pin as object).sort()
              : [],
          recoveryFields:
            row.recovery && typeof row.recovery === 'object'
              ? Object.keys(row.recovery as object).sort()
              : [],
        })),
        allText: toText({ records, metadata, credentials }),
      }
    } finally {
      database.close()
    }
  })
}
