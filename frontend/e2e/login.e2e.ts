import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

// Someone who has seen the welcome screens but is not signed in.
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 360, height: 740 } })

test('the login page offers every kind of user, and a farmer may skip it', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'English' }).click()
  await page.getByRole('button', { name: 'Skip' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in to PashuMitra' })).toBeVisible()
  await page.getByRole('button', { name: 'I am new here' }).click()
  await expect(page.getByRole('radio')).toHaveCount(7)
  await expect(page.getByRole('radio', { name: /I keep animals/ })).toBeChecked()
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html + ' ' + n.any[0]?.message).join(' | ')}`)).toEqual([])
  await page.getByRole('radio', { name: 'Veterinarian' }).check()
  await expect(page.getByRole('button', { name: 'Continue without signing in' })).toHaveCount(0)
  await page.getByRole('radio', { name: /I keep animals/ }).check()
  await page.getByRole('button', { name: 'Continue without signing in' }).click()
  await expect(page.getByRole('navigation')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('navigation')).toBeVisible() // not asked again
})

// Needs the backend; skipped otherwise.
test('someone new signs in, gives their details and is not asked again', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'English' }).click()
  await page.getByRole('button', { name: 'Skip' }).click()
  const up = await page.request.get('/health').then((r) => r.ok()).catch(() => false)
  test.skip(!up, 'backend not running')
  const phone = `+9198${String(Date.now()).slice(-8)}`
  await page.getByRole('button', { name: 'I am new here' }).click()
  await page.getByLabel('Phone number').fill(phone)
  await page.getByRole('button', { name: 'Get code' }).click()
  const code = (await page.getByText(/MOCK: /).textContent())!.replace(/\D/g, '')
  await page.getByLabel('Code', { exact: true }).fill(code)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByLabel('Full name').fill('Test Farmer')
  await page.getByLabel('Village or town').fill('Kalpanapura')
  await page.getByLabel('District').fill('DEMO District')
  await page.getByLabel(/I agree that PashuMitra/).click()
  await page.getByRole('button', { name: 'Create my account' }).click()
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await expect(page.getByRole('navigation')).toBeVisible()
})
