import { expect, test, type Browser, type Page } from '@playwright/test'

// Two people on a running server: one asks to be a driver, another (the operator) verifies them.
// Needs the backend with the made-up demo data (SEED_DEMO=true), which has one operator.
test.describe.configure({ mode: 'serial' })

const stamp = String(Date.now())
const DRIVER_PHONE = `96${stamp.slice(-8)}`
const OPERATOR_PHONE = '+910000020009' // the made-up demo operator (SEED_DEMO=true)

async function openAs(browser: Browser, phone: string): Promise<Page> {
  const { baseURL, storageState } = test.info().project.use
  const context = await browser.newContext({ baseURL, storageState, ignoreHTTPSErrors: true })
  const page = await context.newPage()
  await page.goto('/')
  await page.getByRole('combobox').first().selectOption('en')
  await page.getByRole('button', { name: 'Settings and help' }).first().click()
  // Tests run side by side and share the demo operator: a newer code cancels an older one.
  await expect(async () => {
    await page.reload()
    await page.getByRole('button', { name: 'Settings and help' }).first().click()
    await page.getByLabel('Phone number').fill(phone)
    await page.getByRole('button', { name: 'Get code' }).click()
    const mock = await page.getByText(/^MOCK: \d+/).innerText()
    await page.getByLabel('Code', { exact: true }).fill(mock.replace(/\D/g, ''))
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(page.getByText(/Signed in as/)).toBeVisible({ timeout: 3000 })
  }).toPass()
  return page
}

test.beforeEach(async ({ request }) => {
  const health = await request.get('/health').catch(() => null)
  test.skip(!health || !health.ok(), 'backend is not running')
})

test('a driver asks, the operator verifies, and nobody verifies themselves', async ({ browser }) => {
  const driver = await openAs(browser, DRIVER_PHONE)
  await expect(driver.getByRole('heading', { name: 'Who are you?' })).toBeVisible()
  await driver.getByRole('button', { name: /Transport driver/ }).click()
  await driver.getByLabel('Vehicle type').fill('Pickup')
  await driver.getByLabel('How many animals it can carry').fill('4')
  await driver.getByLabel('Area you drive in').fill('Test taluk')
  await expect(driver.getByRole('button', { name: 'Send for verification' })).toBeDisabled()
  await driver.getByLabel(/I agree that PashuMitra keeps/).check()
  await driver.getByRole('button', { name: 'Send for verification' }).click()
  await expect(driver.getByText(/^Sent\./)).toBeVisible()
  await expect(driver.getByText(/Waiting to be verified/)).toBeVisible()

  // Only an operator sees the list of requests.
  await expect(driver.getByTestId('role-request')).toHaveCount(0)

  const operator = await openAs(browser, OPERATOR_PHONE)
  await operator.getByRole('navigation').getByRole('button', { name: 'Operator' }).click()
  await operator.getByRole('button', { name: 'Refresh' }).click()
  const row = operator.getByTestId('role-request').filter({ hasText: DRIVER_PHONE })
  await expect(row).toContainText('Pickup')
  await row.getByRole('button', { name: 'Approve', exact: true }).click()
  await expect(operator.getByText('Decision saved.')).toBeVisible()
  await expect(row).toHaveCount(0)

  // Verified: the driver now gets the driver's screen and menu, not the animal app.
  await driver.reload()
  await expect(driver.getByRole('heading', { level: 1, name: 'Transport driver' })).toBeVisible()
  await expect(driver.getByRole('button', { name: /^animals/i })).toHaveCount(0)
  await driver.getByRole('button', { name: 'Settings and help' }).first().click()
  await expect(driver.getByText('Verified')).toBeVisible()
  await driver.context().close()
  await operator.context().close()
})
