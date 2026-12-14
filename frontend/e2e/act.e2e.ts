import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

// Needs the backend with its demo (SIMULATED) vets. Nothing is really sent anywhere.
async function saveCase(page: Page, name: string, firstAnswer: 'Yes' | 'No') {
  await page.goto('/')
  await page.getByRole('combobox').first().selectOption('en')
  await page.getByRole('button', { name: /^Animals/ }).last().click()
  await page.getByLabel(/^name/i).fill(name)
  await page.getByRole('button', { name: 'Save animal' }).click()
  await expect(page.locator('strong', { hasText: name })).toBeVisible()

  await page.locator('nav').last().getByRole('button').nth(3).click() // Assistant
  await page.getByRole('button', { name: 'Emergency check', exact: true }).click()
  const questions = page.locator('.triage-answers')
  await expect(questions.first()).toBeVisible()
  for (let i = 0; i < (await questions.count()); i++) {
    await questions.nth(i).getByRole('button', { name: i === 0 ? firstAnswer : 'No', exact: true }).click()
  }
  await page.locator('.ask-card--warn select').selectOption({ label: `${name} (No tag)` })
  await page.locator('.ask-card--warn').getByRole('button', { name: /save/i }).click()
  await expect(page.getByText('All saved')).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: /^Find a vet/ }).last().click()
}

async function openFirstVet(page: Page, name: string) {
  await page.getByLabel(/choose your district/i).selectOption('bengaluruUrban')
  await expect(page.getByText(/from the middle of Bengaluru Urban/)).toBeVisible()
  await page.getByRole('button', { name: /^Details and ask/ }).first().click()
  const profile = page.locator('.vet-profile')
  await expect(profile.getByText(/Availability is not confirmed/)).toBeVisible()
  const value = await profile
    .locator('option', { hasText: name })
    .getAttribute('value')
  await profile.getByLabel('Case').selectOption(value!)
  return profile
}

const timeline = (page: Page) => page.locator('.records-panel', { has: page.locator('#timeline-heading') })

test('ask a vet, approve it, see it only simulated, then close the case', async ({ page }) => {
  const name = `Act-${Date.now()}`
  await saveCase(page, name, 'No')
  const profile = await openFirstVet(page, name)
  await expect(profile.locator('.share-preview')).toContainText(name)
  await expect(profile.getByText('Nothing is paid through this app.')).toBeVisible()
  await profile.getByRole('button', { name: 'Ask the owner to approve' }).click()

  await expect(timeline(page).locator('.tl-state')).toHaveText('Waiting for the family owner to approve.')
  const approvals = page.locator('.approvals-panel')
  await approvals.getByLabel(/your name/i).fill('Lakshmi')
  await approvals.locator('li', { hasText: name }).getByRole('button', { name: 'Approve this action' }).click()

  await expect(timeline(page).locator('.tl-state')).toContainText('nothing was really sent')
  await expect(timeline(page).locator('.timeline')).toContainText('Approved by Lakshmi (name not verified)')
  await expect(timeline(page).locator('.timeline')).toContainText('not really sent')

  // The filled screen, which the empty-app accessibility scan cannot see.
  const scan = await new AxeBuilder({ page }).include('.act-page').analyze()
  expect(scan.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([])

  await timeline(page).getByRole('button', { name: 'Close this case' }).click()
  await timeline(page).getByRole('button', { name: 'Yes, close it' }).click()
  await expect(timeline(page).locator('.tl-state')).toHaveText('Case closed.')
  await expect(timeline(page).locator('.timeline')).toContainText('Case closed', { timeout: 15_000 })
})

test('an urgent case says to call now and never claims help is coming', async ({ page }) => {
  const name = `Urg-${Date.now()}`
  await saveCase(page, name, 'Yes')
  const profile = await openFirstVet(page, name)
  await expect(profile.getByRole('alert')).toContainText('Call a vet now')
  await expect(profile.getByRole('link', { name: /^Call / })).toHaveAttribute('href', /^tel:/)
  await profile.getByRole('button', { name: 'Record an urgent request (SIMULATED)' }).click()
  await expect(timeline(page).locator('.tl-state')).toContainText('call the vet yourself')
  await expect(timeline(page).locator('.timeline')).toContainText(/Request to .*\(SIMULATED\)/)
})
