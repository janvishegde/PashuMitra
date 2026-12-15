import { expect, test } from '@playwright/test'

// Checks OUR notification logic in a real browser. Headless Chromium cannot show an operating
// system notification, so Notification is replaced by a recorder. Whether a real phone displays
// it (and how it looks) stays a manual check.
test('turning on notifications announces an overdue reminder once', async ({ page }) => {
  await page.addInitScript(() => {
    const calls: Array<{ title: string; body: string }> = []
    ;(window as unknown as { __notes: typeof calls }).__notes = calls
    class FakeNotification {
      // The browser remembers a granted permission across reloads; mimic that.
      static permission = localStorage.getItem('fake-permission') ?? 'default'
      static async requestPermission() {
        FakeNotification.permission = 'granted'
        localStorage.setItem('fake-permission', 'granted')
        return 'granted'
      }
      constructor(title: string, options: { body: string }) {
        calls.push({ title, body: options.body })
      }
    }
    ;(window as unknown as { Notification: unknown }).Notification = FakeNotification
    // An installed app (the release build) shows them through its service worker instead.
    if ('ServiceWorkerRegistration' in window) {
      ServiceWorkerRegistration.prototype.showNotification = async (title, options) => {
        calls.push({ title, body: options?.body ?? '' })
      }
    }
  })
  await page.goto('/')
  await page.getByRole('combobox').first().selectOption('en')
  const seedVaccination = (id: string, due: string) =>
    page.evaluate(
      ([recordId, dueOn]) =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open('pashumitra_local')
          open.onerror = () => reject(open.error)
          open.onsuccess = () => {
            const tx = open.result.transaction('vaccinations', 'readwrite')
            tx.objectStore('vaccinations').put({
              record_id: recordId, animal_id: 'e2e-a', vaccine_name: 'FMD',
              given_on: '2020-01-01', next_due_on: dueOn, created_at: '2020-01-01T00:00:00Z',
            })
            tx.oncomplete = () => resolve()
            tx.onerror = () => reject(tx.error)
          }
        }),
      [id, due],
    )
  await seedVaccination('e2e-v1', '2020-06-01')
  await page.getByRole('button', { name: 'Turn on phone notifications' }).click()
  await expect(page.getByText(/Phone notifications are on/)).toBeVisible()
  const notes = () => page.evaluate(() => (window as unknown as { __notes: Array<{ title: string; body: string }> }).__notes)
  await expect.poll(async () => (await notes()).length).toBe(1)
  const [first] = await notes()
  expect(first.title).toBe('PashuMitra reminders')
  expect(first.body).toMatch(/1 reminder\(s\) need attention.*not checked by a vet/)

  await page.reload() // permission and "on" persist; the start-up check must stay quiet
  await page.waitForTimeout(800)
  expect(await notes()).toHaveLength(0) // already announced: nothing new on load

  // A NEW overdue reminder is announced when the app comes back into view.
  await seedVaccination('e2e-v2', '2020-07-01')
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect.poll(async () => (await notes()).length).toBe(1)

  await page.getByRole('button', { name: 'Turn off phone notifications' }).click()
  await expect(page.getByRole('button', { name: 'Turn on phone notifications' })).toBeVisible()
})
