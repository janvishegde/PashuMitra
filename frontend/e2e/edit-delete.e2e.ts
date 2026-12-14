import { expect, test } from '@playwright/test'

// A wrongly saved animal can be corrected and deleted (works offline, asks before deleting).
test('edits and deletes a saved animal', async ({ page, context }) => {
  await page.goto('/')
  await page.getByRole('combobox').first().selectOption('en')
  await page.getByRole('button', { name: /^animals/i }).last().click()
  await context.setOffline(true)
  const wrong = `Wrng-${Date.now()}`
  await page.getByLabel(/^name/i).fill(wrong)
  await page.getByRole('button', { name: 'Save animal' }).click()
  await expect(page.locator('strong', { hasText: wrong })).toBeVisible()

  await page.getByRole('button', { name: `Edit: ${wrong}` }).click()
  const fixed = `Fixed-${Date.now()}`
  const form = page.getByRole('form', { name: /Correct the details/ })
  await form.getByLabel(/^name/i).fill(fixed)
  await form.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.locator('strong', { hasText: fixed })).toBeVisible()
  await expect(page.locator('strong', { hasText: wrong })).toHaveCount(0)

  await page.getByRole('button', { name: `Delete: ${fixed}` }).click()
  await expect(page.getByRole('alertdialog')).toContainText('health records stay saved')
  await page.getByRole('button', { name: 'Yes, delete' }).click()
  await expect(page.locator('strong', { hasText: fixed })).toHaveCount(0)
  await context.setOffline(false)
})
