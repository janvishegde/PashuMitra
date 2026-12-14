import { expect, test } from '@playwright/test'

// BL-9.7: with the network off, an animal can be saved and shows in the list.
test('saves an animal while offline', async ({ page, context }) => {
  await page.goto('/')
  await page.getByRole('combobox').first().selectOption('en')
  await page.getByRole('button', { name: /^animals/i }).last().click()
  await context.setOffline(true)
  const name = `E2E-${Date.now()}`
  await page.getByLabel(/^name/i).fill(name)
  await page.getByRole('button', { name: 'Save animal' }).click()
  await expect(page.locator('strong', { hasText: name })).toBeVisible()
  await context.setOffline(false)
})
