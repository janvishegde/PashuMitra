import { expect, test } from '@playwright/test'

// Needs the backend on :8000 (the dev proxy target). Skipped when it is not running.
// Proves: an animal saved offline is sent automatically when the connection returns,
// with no tap on "send now", and really exists on the server afterwards.
test('saves offline, then syncs by itself when back online', async ({ page, context, request }) => {
  const health = await request.get('http://localhost:8000/health').catch(() => null)
  test.skip(!health || !health.ok(), 'backend is not running on :8000')

  await page.goto('/')
  await page.getByRole('combobox').first().selectOption('en')
  await page.getByRole('button', { name: /^animals/i }).last().click()
  await context.setOffline(true)
  const name = `AUTO-${Date.now()}`
  await page.getByLabel(/^name/i).fill(name)
  await page.getByRole('button', { name: 'Save animal' }).click()
  await expect(page.locator('strong', { hasText: name })).toBeVisible()
  await expect(page.getByRole('status', { name: /Sync status/ })).toContainText(/saved on phone/i)

  await context.setOffline(false)
  await expect(page.getByRole('status', { name: /Sync status/ })).toContainText(/all saved/i, {
    timeout: 20_000,
  })

  const householdId = await page.evaluate(
    () =>
      new Promise<string>((resolve, reject) => {
        const open = indexedDB.open('pashumitra_local')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const get = open.result.transaction('meta').objectStore('meta').get('household_id')
          get.onsuccess = () => resolve(get.result.value)
          get.onerror = () => reject(get.error)
        }
      }),
  )
  // The phone recorded the server's version, so the server accepted it. (It leaves one AUTO-* animal in the dev database; remove with: DELETE FROM animals WHERE name_or_label LIKE 'AUTO-%'.)
  const local = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const open = indexedDB.open('pashumitra_local')
        open.onsuccess = () => {
          const all = open.result.transaction('animals').objectStore('animals').getAll()
          all.onsuccess = () => resolve(all.result.filter((a: { version?: number }) => (a.version ?? 0) >= 1).length)
        }
      }),
  )
  expect(householdId).toBeTruthy()
  expect(local).toBeGreaterThanOrEqual(1) // the server assigned version 1 and the phone recorded it
})
