import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

// Automated checks catch only part of accessibility problems. They do not replace a manual
// screen-reader and low-literacy review (stays pending in the manual verification register).
for (const tab of ['HOME', 'KNOW', 'WATCH', 'ACT']) {
  test(`axe: ${tab} has no detectable violations`, async ({ page }) => {
    await page.goto('/')
    await page.getByRole('combobox').first().selectOption('en')
    await page.getByRole('button', { name: new RegExp(tab, 'i') }).last().click()
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([])
  })
}
