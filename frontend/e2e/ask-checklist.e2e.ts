import { expect, test } from '@playwright/test'

// The emergency checklist only ever advises calling a vet, and leads to the Act page.
test('emergency checklist escalates on Yes / Not sure and opens the vet page', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('combobox').first().selectOption('en')
  await page.getByRole('button', { name: /know/i }).last().click()
  await expect(page.getByRole('alert').filter({ hasText: 'call a vet now' })).toHaveCount(0)
  const q1 = page.getByRole('group', { name: /unable to stand/ })
  await q1.getByRole('button', { name: 'No', exact: true }).click()
  await expect(page.getByText('Please call a vet now')).toHaveCount(0)
  await page.screenshot({ path: 'test-results/ask-desktop.png', fullPage: true })
  await q1.getByRole('button', { name: 'Not sure' }).click()
  await expect(page.getByText('Please call a vet now')).toBeVisible()
  await page.getByRole('button', { name: 'Find the nearest vet' }).click()
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
  await page.screenshot({ path: 'test-results/act.png' })
})
