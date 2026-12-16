import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

// The closable supplier panel on Home. Needs the backend with the made-up demo data
// (SEED_DEMO=true), which includes two fictional suppliers in "DEMO District".
test.describe.configure({ mode: 'serial' })

const stamp = String(Date.now())
const OWNER_PHONE = `91${stamp.slice(-8)}`

async function signInAsOwner(page: Page) {
  await page.getByRole('button', { name: /^animals/i }).last().click()
  await page.getByLabel(/^name/i).fill(`E2E-OF-${stamp}`)
  await page.getByRole('button', { name: 'Save animal' }).click()
  await expect(page.getByRole('status', { name: /Sync status/ })).toContainText(/all saved/i, { timeout: 20_000 })
  await page.getByRole('button', { name: 'Settings and help' }).first().click()
  await page.getByLabel('Phone number').fill(OWNER_PHONE)
  await page.getByRole('button', { name: 'Get code' }).click()
  const mock = await page.getByText(/^MOCK: \d+/).innerText()
  await page.getByLabel('Code', { exact: true }).fill(mock.replace(/\D/g, ''))
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByText(/Signed in as/)).toBeVisible()
  await page.getByRole('button', { name: /Make me the owner/ }).click()
  await expect(page.getByText(/You are now the owner/)).toBeVisible()
}

test.beforeEach(async ({ request }) => {
  const health = await request.get('/health').catch(() => null)
  test.skip(!health || !health.ok(), 'backend is not running')
})

test('offers appear only for a household, are labelled, and stay closed for a week', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('combobox').first().selectOption('en')
  // Not signed in: no panel.
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByText('Advertisement', { exact: true })).toHaveCount(0)

  await signInAsOwner(page)
  await page.reload()
  const panel = page.getByRole('dialog', { name: /Feed and medicine shops/ })
  await expect(panel).toBeVisible()
  await expect(panel.getByText('Advertisement', { exact: true })).toBeVisible()
  await panel.getByLabel('Your district').selectOption('DEMO District')
  await expect(panel.getByTestId('supplier-offer')).toHaveCount(4)
  await expect(panel.getByTestId('supplier-offer').filter({ hasText: 'DEMO Gokula Cattle Feed' })).toContainText('made-up example')
  await panel.getByRole('button', { name: 'Medicine shops' }).click()
  const shop = panel.getByTestId('supplier-offer').filter({ hasText: 'DEMO Kamadhenu Vet Medicals' })
  await expect(shop).toBeVisible()
  for (const text of await panel.getByTestId('supplier-offer').allInnerTexts()) expect(text).not.toMatch(/price|₹|%/i)

  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([])

  // Contacting a shop asks first, then shares.
  await shop.getByRole('button', { name: 'Ask them to contact me' }).click()
  await expect(shop).toContainText('Share my name and phone with this shop?')
  await shop.getByRole('button', { name: 'Yes, share' }).click()
  await expect(panel.getByText(/^Shared\./)).toBeVisible()

  // Closing keeps it away, also after a reload.
  await panel.getByRole('button', { name: /Close this panel/ }).click()
  await expect(panel).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByText('Advertisement', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: /^animals/i }).last().click()
  await expect(page.getByText('Advertisement', { exact: true })).toHaveCount(0)
})
