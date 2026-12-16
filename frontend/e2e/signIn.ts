import { expect, type Page } from '@playwright/test'

/** Signs in through the form on screen. A made-up demo number uses that person's demo account
 * (backend/app/services/seed_demo.py); any other number gets a test account of its own. */
const DEMO: Record<string, string> = { '+910000010001': 'savitha', '+910000020009': 'operator' }
const DEMO_PASSWORD = 'pashu-demo-1'
const TEST_PASSWORD = 'e2e-test-password'

export async function signInHere(page: Page, phone: string) {
  const demo = DEMO[phone]
  const username = demo ?? `u${phone.replace(/\D/g, '')}`
  if (!demo) {
    const made = await page.request.post('/api/v1/auth/register', { data: { username, password: TEST_PASSWORD, phone } })
    expect([201, 409]).toContain(made.status())
  }
  await page.getByLabel('Username or email').fill(username)
  await page.getByLabel('Password', { exact: true }).fill(demo ? DEMO_PASSWORD : TEST_PASSWORD)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByText(/Signed in as/)).toBeVisible()
}
