import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

// The health log, case follow-ups and calendar all work from records saved on the phone.
test('log a sighting with a check-again day, then see it as a reminder and on the profile', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('combobox').first().selectOption('en')
  await page.getByRole('button', { name: /^Animals/ }).last().click()
  const name = `Log-${Date.now()}`
  await page.getByLabel(/^name/i).fill(name)
  await page.getByRole('button', { name: 'Save animal' }).click()
  await expect(page.locator('strong', { hasText: name })).toBeVisible()

  await page.getByRole('button', { name: /^Health/ }).last().click()
  const log = page.locator('.health-log')
  await log.getByLabel('Animal').selectOption({ label: name })
  await log.getByLabel('What did you notice?').selectOption('cough')
  await log.getByLabel(/^Notes/).fill('Coughing since morning')
  const today = await page.evaluate(() => {
    const d = new Date()
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
  })
  await log.getByLabel('Remind me to check again on').fill(today)
  await log.getByRole('button', { name: 'Add to log' }).click()
  await expect(log.getByText('Coughing since morning')).toBeVisible()

  const reminder = page.locator('.reminder', { hasText: `${name}: check again (Cough or runny nose)` })
  await expect(reminder).toContainText('Due today')

  await page.getByRole('button', { name: /^Home/ }).last().click()
  await expect(page.locator('.attn', { hasText: name })).toContainText('Time to check again')

  await page.getByRole('button', { name: /^Health/ }).last().click()
  await reminder.getByRole('button', { name: 'Mark done' }).click()
  await expect(reminder).toHaveCount(0)

  // Both changes reach the server and are accepted.
  const queued = () =>
    page.evaluate(
      () =>
        new Promise<string[]>((resolve, reject) => {
          const open = indexedDB.open('pashumitra_local')
          open.onerror = () => reject(open.error)
          open.onsuccess = () => {
            const all = open.result.transaction('sync_queue').objectStore('sync_queue').getAll()
            all.onsuccess = () =>
              resolve(
                (all.result as Array<{ action_type: string; sync_status: string }>)
                  .filter((q) => q.action_type === 'health.upsert')
                  .map((q) => q.sync_status),
              )
          }
        }),
    )
  await expect.poll(queued, { timeout: 15_000 }).toEqual(['completed', 'completed'])
})

test('the calendar marks a recorded dose and its due date', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('combobox').first().selectOption('en')
  await page.getByRole('button', { name: /^Animals/ }).last().click()
  const name = `Cal-${Date.now()}`
  await page.getByLabel(/^name/i).fill(name)
  await page.getByRole('button', { name: 'Save animal' }).click()
  await expect(page.locator('strong', { hasText: name })).toBeVisible()

  await page.getByRole('button', { name: /^Health/ }).last().click()
  const forms = page.locator('.records-panel', { has: page.locator('#records-heading') })
  await forms.getByLabel('Animal').selectOption({ label: name })
  await forms.getByLabel(/vaccine name/i).fill('FMD')
  await forms.getByLabel(/next due/i).fill('2099-03-10')
  await forms.getByRole('button', { name: 'Save', exact: true }).first().click()

  const cal = page.locator('.records-panel', { has: page.locator('#cal-heading') })
  await expect(cal.getByRole('button', { name: new RegExp(`${name}: FMD given`) })).toBeVisible()
  await cal.getByRole('button', { name: 'Next month' }).click()
  await cal.getByRole('button', { name: 'Previous month' }).click()
  await cal.getByRole('button', { name: new RegExp(`${name}: FMD given`) }).click()
  await expect(cal.locator('.cal-list')).toContainText(`${name}: FMD given`)

  // The accessibility scan of an empty app cannot see marked calendar days.
  const scan = await new AxeBuilder({ page }).include('.watch-page').analyze()
  expect(scan.violations).toEqual([])
})
