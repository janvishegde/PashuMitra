import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

// Automated checks catch only part of accessibility problems. They do not replace a manual
// screen-reader and low-literacy review (stays pending in the manual verification register).
const TABS = ['HOME', 'ANIMALS', 'HEALTH', 'ASSISTANT', 'VET', 'ABOUT']

for (const lang of ['en', 'kn', 'hi']) {
  TABS.forEach((tab, index) => {
    test(`axe (${lang}): ${tab} has no detectable violations`, async ({ page }) => {
      await page.goto('/')
      await page.getByRole('combobox').first().selectOption(lang)
      // The tab bar keeps the same order in every language, so click by position.
      await page.locator('nav').last().getByRole('button').nth(index).click()
      const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
      expect(results.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([])
    })
  })
}

// Guards the checks above: each tab position must really open a different page, otherwise
// the axe tests would be scanning the same screen six times.
test('tab positions open six different pages', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('combobox').first().selectOption('en')
  const headings: string[] = []
  for (let i = 0; i < TABS.length; i++) {
    await page.locator('nav').last().getByRole('button').nth(i).click()
    headings.push((await page.locator('h1').first().innerText()).trim())
  }
  expect(new Set(headings).size).toBe(6)
})
