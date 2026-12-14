import { expect, test } from '@playwright/test'

// Ask page: chat tab, and the emergency check which only ever advises calling a vet.
test('ask page has a chat tab and an emergency check that leads to the vet page', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('combobox').first().selectOption('en')
  await page.getByRole('button', { name: /^Assistant/ }).last().click()
  await expect(page.getByRole('heading', { level: 1, name: 'Ask PashuMitra' })).toBeVisible()
  await expect(page.getByPlaceholder(/Type a question/)).toBeVisible()
  await page.screenshot({ path: 'test-results/ask-chat.png', fullPage: true })

  await page.getByRole('button', { name: 'Emergency check', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Find the nearest vet' })).toHaveCount(0)
  await page.getByRole('group').filter({ hasText: /Yes/ }).first().getByRole('button', { name: 'Yes' }).click()
  await expect(page.getByRole('button', { name: 'Find the nearest vet' })).toBeVisible()
  await page.getByRole('button', { name: 'Find the nearest vet' }).click()
  await expect(page.getByRole('heading', { level: 1 }).first()).toContainText(/vet/i)
})
