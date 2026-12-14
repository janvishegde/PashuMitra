import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

// Full-stack scenarios. They need the backend on :8000 (REQUIRE_AUTH off, development) and are
// skipped otherwise. Sign-in codes are rate limited (5 per 10 min per address, in memory), so start a
// fresh backend before each run. They leave rows in the DEV database: clean with
//   ./pashumitra/bin/python scripts/clean_e2e_data.py
test.describe.configure({ mode: 'serial' })

const stamp = Date.now()
const PHONE = `98765${String(stamp).slice(-5)}`
const NAME = `E2E-FS-${stamp}`
const TAG = `TAG${String(stamp).slice(-8)}`

async function signIn(page: Page, phone: string) {
  await nav(page, /^find a vet/i)
  await page.getByLabel('Phone number').fill(phone)
  await page.getByRole('button', { name: 'Get code' }).click()
  const mock = await page.getByText(/^MOCK: \d+/).innerText()
  await page.getByLabel('Code', { exact: true }).fill(mock.replace(/\D/g, ''))
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByText(/Signed in as/)).toBeVisible()
}
const nav = (page: Page, tab: RegExp) => page.getByRole('button', { name: tab }).last().click()
async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([])
}
const openSettings = (page: Page) => page.getByRole('button', { name: 'Settings and help' }).first().click()
const syncBadge = (page: Page) => page.getByRole('status', { name: /Sync status/ })

test.beforeEach(async ({ request }) => {
  const health = await request.get('http://localhost:8000/health').catch(() => null)
  test.skip(!health || !health.ok(), 'backend is not running on :8000')
})

test('registers an animal, signs in, becomes owner and sets consent', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('combobox').first().selectOption('en')
  await nav(page, /^animals/i)
  await page.getByLabel(/^name/i).fill(NAME)
  await page.getByLabel(/ear tag number/i).fill(TAG)
  await page.getByRole('button', { name: 'Save animal' }).click()
  await expect(syncBadge(page)).toContainText(/all saved/i, { timeout: 20_000 })

  await nav(page, /^find a vet/i)
  await page.getByLabel('Phone number').fill(PHONE)
  await page.getByRole('button', { name: 'Get code' }).click()
  const mock = await page.getByText(/^MOCK: \d+/).innerText()
  await page.getByLabel('Code', { exact: true }).fill(mock.replace(/\D/g, ''))
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByText(/Signed in as/)).toBeVisible()
  await page.getByRole('button', { name: /Make me the owner/ }).click()
  await expect(page.getByText(/You are now the owner/)).toBeVisible()
  await expectNoAxeViolations(page) // signed-in ACT page

  await openSettings(page)
  const location = page.getByLabel(/Share my location with a vet/)
  await expect(location).not.toBeChecked()
  await location.click() // controlled by the server answer, so it flips a moment later
  await expect(location).toBeChecked()
  await page.reload()
  await openSettings(page)
  await expect(page.getByLabel(/Share my location with a vet/)).toBeChecked({ timeout: 10_000 })
  await expect(page.getByLabel(/Back up my animal photos/)).not.toBeChecked() // off by default
  await expectNoAxeViolations(page) // signed-in settings page with consent and cooperative panels

  await nav(page, /^animals/i)
  await page.getByRole('button', { name: NAME, exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Changes recorded on the server' })).toBeVisible()
  await expect(page.getByText(/animal created \(v1\)/)).toBeVisible({ timeout: 10_000 })
  await expect(page.getByText(/name_or_label: \(empty\) → E2E-FS-/)).toBeVisible()
})

test('saves a case, drafts an insurance claim and submits it as SIMULATED', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('combobox').first().selectOption('en')
  // Each test has fresh browser storage, so register the animal (with an ear tag) again.
  const name2 = `${NAME}-b`
  await nav(page, /^animals/i)
  await page.getByLabel(/^name/i).fill(name2)
  await page.getByLabel(/ear tag number/i).fill(`${TAG}B`)
  await page.getByRole('button', { name: 'Save animal' }).click()
  await expect(syncBadge(page)).toContainText(/all saved/i, { timeout: 20_000 })

  await nav(page, /^assistant/i)
  await page.getByRole('button', { name: 'Emergency check', exact: true }).click()
  await page.locator('label.animal-form select').selectOption({ index: 1 })
  for (const group of await page.locator('.triage-answers').all()) {
    await group.getByRole('button', { name: 'No', exact: true }).click()
  }
  await page.getByRole('button', { name: 'Save as case' }).click()
  await expect(page.getByText('Case saved on this phone.')).toBeVisible()
  await expect(syncBadge(page)).toContainText(/all saved/i, { timeout: 20_000 })

  await nav(page, /^find a vet/i)
  await page.getByRole('button', { name: /Start a claim draft/ }).click()
  await expect(page.getByText(/Missing: Insurer/)).toBeVisible()
  const submit = page.getByRole('button', { name: /Approve and submit \(simulated\)/ })
  await expect(submit).toBeDisabled() // required fields are still missing

  const fill = async (label: string, value: string) => {
    const input = page.getByLabel(label, { exact: false }).first()
    await input.fill(value)
    await input.blur()
  }
  await fill('Insurer', 'Demo Insurer')
  await fill('Policy number', 'POL-1')
  await fill('Incident date', '2026-12-08')
  await fill('What happened', 'Animal collapsed.')
  const earTag = page.getByLabel(/Photo of the animal with its ear tag/)
  await earTag.click() // controlled by the server answer
  await expect(earTag).toBeChecked()
  await expect(page.getByText(/Missing: nothing/)).toBeVisible({ timeout: 10_000 })
  await expectNoAxeViolations(page) // ACT page with the claim draft open
  await expect(submit).toBeEnabled()
  await submit.click()
  await expect(page.getByText(/SIMULATED submission. Nothing was sent to any insurer/)).toBeVisible()
  await expect(page.getByText(/Reference SIM-/)).toBeVisible()
})

test('owner adds a paravet by phone, sees the consent warning, then removes them', async ({ page, browser }) => {
  const helperPhone = `98765${String(stamp + 1).slice(-5)}`
  const helper = await browser.newPage()
  await helper.goto('/')
  await helper.getByRole('combobox').first().selectOption('en')
  await signIn(helper, helperPhone) // the helper must have signed in once
  await helper.context().close()

  await page.goto('/')
  await page.getByRole('combobox').first().selectOption('en')
  await nav(page, /^animals/i)
  await page.getByLabel(/^name/i).fill(`${NAME}-c`)
  await page.getByRole('button', { name: 'Save animal' }).click()
  await expect(syncBadge(page)).toContainText(/all saved/i, { timeout: 20_000 })
  await signIn(page, `98765${String(stamp + 2).slice(-5)}`)
  await page.getByRole('button', { name: /Make me the owner/ }).click()
  await expect(page.getByText(/You are now the owner/)).toBeVisible()

  await openSettings(page)
  await expect(page.getByRole('heading', { name: 'Households and helpers' })).toBeVisible()
  await page.getByLabel('Phone number of the person to add').fill('9876500000') // never signed in
  await page.getByRole('button', { name: 'Add person' }).click()
  await expect(page.getByText(/must have signed in once/)).toBeVisible()

  await page.getByLabel('Phone number of the person to add').fill(helperPhone)
  await page.getByLabel('Role').selectOption('paravet')
  await page.getByRole('button', { name: 'Add person' }).click()
  await expect(page.getByText(/A paravet sees nothing until you also turn on/)).toBeVisible()
  await expect(page.getByText(/paravet \(assisted entry\)/).first()).toBeVisible()
  await expectNoAxeViolations(page)

  await page.getByRole('button', { name: new RegExp(`Remove ${helperPhone}`) }).click()
  await expect(page.getByRole('button', { name: new RegExp(`Remove ${helperPhone}`) })).toHaveCount(0)
})
