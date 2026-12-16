import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

// Someone who has seen the welcome screens but is not signed in.
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 360, height: 740 } })

test('the login page offers every kind of user, and a farmer may skip it', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'English' }).click()
  await page.getByRole('button', { name: 'Skip' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in to PashuMitra' })).toBeVisible()
  await expect(page.getByRole('radio')).toHaveCount(8)
  await expect(page.getByRole('radio', { name: /I keep animals/ })).toBeChecked()
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([])
  await page.getByRole('radio', { name: 'Veterinarian' }).check()
  await expect(page.getByRole('button', { name: 'Continue without signing in' })).toHaveCount(0)
  await page.getByRole('radio', { name: /I keep animals/ }).check()
  await page.getByRole('button', { name: 'Continue without signing in' }).click()
  await expect(page.getByRole('navigation')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('navigation')).toBeVisible() // not asked again
})
