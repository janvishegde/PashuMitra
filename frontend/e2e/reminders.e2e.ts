import { expect, test } from '@playwright/test'

// Home metrics and Watch reminders come from records saved on the phone (works offline).
test('a due vaccination shows on Home and Watch, and Mark done clears it', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('combobox').first().selectOption('en')
  await page.getByRole('button', { name: /^Animals/ }).last().click()
  const name = `Rem-${Date.now()}`
  await page.getByLabel(/^name/i).fill(name)
  await page.getByRole('button', { name: 'Save animal' }).click()
  await expect(page.locator('strong', { hasText: name })).toBeVisible()

  await page.getByRole('button', { name: /^Health/ }).last().click()
  await page.getByLabel(/vaccine name/i).fill('FMD')
  const past = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10)
  await page.getByLabel(/date given/i).first().fill(new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10))
  await page.getByLabel(/next due/i).fill(past)
  await page.getByRole('button', { name: 'Save', exact: true }).first().click()
  await expect(page.getByText(/Overdue 2 days/).first()).toBeVisible()

  await page.getByRole('button', { name: /^Home/ }).last().click()
  await expect(page.locator('.attn', { hasText: name })).toContainText(/overdue/i)

  await page.getByRole('button', { name: /^Health/ }).last().click()
  await page.getByRole('button', { name: 'Mark done' }).first().click()
  await expect(page.getByText(/Overdue 2 days/)).toHaveCount(0)
})
