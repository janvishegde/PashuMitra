import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

// A phone that has never opened the app, at a small phone size.
test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 360, height: 740 } })

async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([])
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)
  // Nothing in the header may hang off either edge (leftward overflow adds no scroll width).
  const clipped = await page.evaluate(() =>
    [...document.querySelectorAll('.app-header button, .app-header select, .app-header [role=status]')]
      .filter((el) => {
        const r = el.getBoundingClientRect()
        return r.width > 0 && (r.left < 0 || r.right > window.innerWidth)
      })
      .map((el) => el.className),
  )
  expect(clipped).toEqual([])
}

test('first run: language, what the app does, permissions, then never again', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.getByRole('button', { name: 'ಕನ್ನಡ' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('ಪಶುಮಿತ್ರಕ್ಕೆ ಸ್ವಾಗತ')
  await page.getByRole('button', { name: 'English' }).click()
  await expectAccessible(page)

  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'What you can do' })).toBeFocused()
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.getByText('PashuMitra is not a vet.')).toBeVisible()
  await expectAccessible(page)
  await page.getByRole('button', { name: 'Start' }).click()
  await page.getByRole('button', { name: 'Continue without signing in' }).click()

  await expect(page.getByRole('navigation')).toBeVisible()
  await expectAccessible(page)
  await page.reload()
  await expect(page.getByRole('navigation')).toBeVisible() // not shown a second time
})

test('settings, help and About are off Home, and the welcome can be replayed', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'English' }).click()
  await page.getByRole('button', { name: 'Skip' }).click()
  await page.getByRole('button', { name: 'Continue without signing in' }).click()
  await expect(page.getByRole('heading', { name: 'About PashuMitra' })).toHaveCount(0)

  await page.getByRole('button', { name: 'Settings and help' }).first().click()
  await expect(page.getByRole('heading', { level: 1, name: 'Settings and help' })).toBeVisible()
  await page.getByText('My animal is very sick. What now?').click()
  await expect(page.getByText('call a veterinarian at once')).toBeVisible()
  await expectAccessible(page)

  await page.getByRole('button', { name: 'Show the welcome screens again' }).click()
  await expect(page.getByRole('button', { name: 'Skip' })).toBeVisible()
})

test('breed, sex and age are saved with the animal', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'English' }).click()
  await page.getByRole('button', { name: 'Skip' }).click()
  await page.getByRole('button', { name: 'Continue without signing in' }).click()
  await page.locator('.bottom-nav button, .side-nav button').filter({ hasText: 'Animals' }).last().click()
  await page.getByLabel(/^name/i).fill('Ganga')
  await page.getByLabel('Breed (if known)').fill('Hallikar')
  await page.getByLabel('Male or female').selectOption('female')
  await page.getByLabel('Years').fill('4')
  await page.getByLabel('Months').fill('2')
  await expectAccessible(page)
  await page.getByRole('button', { name: 'Save animal' }).click()
  await expect(page.getByText(/· Hallikar/)).toBeVisible()

  await page.getByRole('button', { name: 'Ganga', exact: true }).click()
  await expect(page.getByText('About 4 years 2 months')).toBeVisible()
  await expectAccessible(page)
})
