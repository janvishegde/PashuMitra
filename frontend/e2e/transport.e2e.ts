import { expect, test, type Browser, type Page } from '@playwright/test'

// A family without a vehicle, a nearby verified driver and an operator, in three browsers.
// Needs the backend with the made-up demo data (SEED_DEMO=true), which has one operator.
test.describe.configure({ mode: 'serial' })

const stamp = String(Date.now())
const DRIVER_PHONE = `94${stamp.slice(-8)}`
const OPERATOR_PHONE = '+910000020009' // the made-up demo operator (SEED_DEMO=true)
const OWNER_PHONE = `92${stamp.slice(-8)}`
// A different corner of the map each run, so drivers left by earlier runs are never nearby.
const BASE = 20 + (Number(stamp.slice(-5)) / 100000) * 5
const LAT = BASE.toFixed(2)
const OWNER_LAT = (BASE + 0.02).toFixed(2)
const LON = '77.59'

async function open(browser: Browser): Promise<Page> {
  const { baseURL, storageState } = test.info().project.use
  const context = await browser.newContext({ baseURL, storageState, ignoreHTTPSErrors: true })
  const page = await context.newPage()
  await page.goto('/')
  await page.getByRole('combobox').first().selectOption('en')
  return page
}
async function signInOnSettings(page: Page, phone: string) {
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
}

test.beforeEach(async ({ request }) => {
  const health = await request.get('/health').catch(() => null)
  test.skip(!health || !health.ok(), 'backend is not running')
})

test('a family without a vehicle gets one driver, and the owner decides first', async ({ browser }) => {
  // The driver asks for the role and the operator verifies it.
  const driver = await open(browser)
  await signInOnSettings(driver, DRIVER_PHONE)
  await driver.getByRole('button', { name: /Transport driver/ }).click()
  await driver.getByLabel('Vehicle type').fill('Pickup')
  await driver.getByLabel('How many animals it can carry').fill('4')
  await driver.getByLabel('Area you drive in').fill('Test taluk')
  await driver.getByLabel(/I agree that PashuMitra keeps/).check()
  await driver.getByRole('button', { name: 'Send for verification' }).click()
  await expect(driver.getByText(/^Sent\./)).toBeVisible()

  const operator = await open(browser)
  await signInOnSettings(operator, OPERATOR_PHONE)
  await operator.getByRole('navigation').getByRole('button', { name: 'Operator' }).click()
  await operator.getByRole('button', { name: 'Refresh' }).click()
  const row = operator.getByTestId('role-request').filter({ hasText: DRIVER_PHONE })
  await row.getByRole('button', { name: 'Approve', exact: true }).click()
  await expect(operator.getByText('Decision saved.')).toBeVisible()

  // The driver shares a coarse base and says they can be asked.
  await driver.reload()
  await expect(driver.getByRole('heading', { name: /Driver: requests near you/ })).toBeVisible()
  const driverPanel = driver.getByRole('region', { name: /Driver: requests near you/ })
  await driver.getByLabel('Latitude').fill(LAT)
  await driver.getByLabel('Longitude').fill(LON)
  await expect(driver.getByRole('button', { name: 'Save my base' })).toBeDisabled()
  await driver.getByLabel(/I agree to keep my base place/).check()
  await driver.getByRole('button', { name: 'Save my base' }).click()
  await expect(driver.getByText(/Your base is saved/)).toBeVisible()
  await driver.getByLabel('I can be asked now').click() // follows the server's answer
  await expect(driver.getByLabel('I can be asked now')).toBeChecked()

  // The family saves an animal, signs in, becomes the owner and asks for a vehicle.
  const owner = await open(browser)
  await owner.getByRole('button', { name: /^animals/i }).last().click()
  await owner.getByLabel(/^name/i).fill(`E2E-TR-${stamp}`)
  await owner.getByRole('button', { name: 'Save animal' }).click()
  await expect(owner.getByRole('status', { name: /Sync status/ })).toContainText(/all saved/i, { timeout: 20_000 })
  await signInOnSettings(owner, OWNER_PHONE)
  await owner.getByRole('button', { name: /Make me the owner/ }).click()
  await expect(owner.getByText(/You are now the owner/)).toBeVisible()
  await owner.reload()
  await owner.getByRole('button', { name: 'Settings and help' }).first().click()
  await owner.getByLabel('Pickup place (village, landmark)').fill('Test village')
  await owner.getByLabel('Latitude').fill(OWNER_LAT)
  await owner.getByLabel('Longitude').fill(LON)
  await owner.getByRole('button', { name: 'Ask for a vehicle' }).click()
  const card = owner.getByTestId('transport-request').filter({ hasText: 'Test village' })
  await expect(card).toContainText('Waiting for the owner to approve')

  // Nothing reaches the driver before the owner approves.
  await driverPanel.getByRole('button', { name: 'Refresh' }).click()
  await expect(driver.getByText('No requests yet.')).toBeVisible()

  await card.getByRole('button', { name: 'Approve and ask drivers' }).click()
  await expect(card).toContainText(/drivers asked within 5 km/)

  // The driver sees a distance and a count, not the place, then says yes.
  await driverPanel.getByRole('button', { name: 'Refresh' }).click()
  const offer = driver.getByTestId('driver-offer')
  await expect(offer).toContainText('1 animals')
  await expect(offer).not.toContainText('Test village')
  await offer.getByRole('button', { name: 'Yes, I can take it' }).click()
  await expect(offer).toContainText('Pickup: Test village')
  for (const step of ['I am on the way', 'Animals picked up', 'Delivered']) {
    await offer.getByRole('button', { name: step }).click()
  }

  await owner.reload()
  await owner.getByRole('button', { name: 'Settings and help' }).first().click()
  const done = owner.getByTestId('transport-request').filter({ hasText: 'Test village' })
  await expect(done).toContainText('Delivered')
  await expect(done).toContainText(/Driver:/)

  for (const page of [driver, operator, owner]) await page.context().close()
})
