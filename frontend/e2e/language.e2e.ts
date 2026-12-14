import { expect, test } from '@playwright/test'

test('the header language picker changes the whole interface and is remembered', async ({ page }) => {
  await page.goto('/')
  const picker = page.getByRole('combobox').first()
  await picker.selectOption('en')
  await expect(page.getByRole('heading', { name: 'Your livestock, cared for.' })).toBeVisible()
  await expect(page.locator('.brand-subtitle')).toHaveText('Namaskara! Welcome back.')
  await expect(page.locator('nav').last().getByText('Animals')).toBeVisible()

  await picker.selectOption('hi')
  await expect(page.getByRole('heading', { name: 'आपके पशुओं की देखभाल।' })).toBeVisible()
  await expect(page.locator('.brand-subtitle')).toHaveText('नमस्कार! वापसी पर स्वागत है।')
  await expect(page.locator('nav').last().getByText('पशु', { exact: true })).toBeVisible()
  await expect(page.getByText('Your livestock, cared for.')).toHaveCount(0)

  await page.reload() // the choice is saved on the phone
  await expect(page.getByRole('heading', { name: 'आपके पशुओं की देखभाल।' })).toBeVisible()

  await page.getByRole('combobox').first().selectOption('kn')
  await expect(page.getByRole('heading', { name: 'ನಿಮ್ಮ ಜಾನುವಾರುಗಳ ಆರೈಕೆ.' })).toBeVisible()
  await page.locator('nav').last().getByRole('button').nth(2).click() // WATCH
  await expect(page.getByRole('heading', { level: 1 })).toContainText('ಜ್ಞಾಪನೆ')
})
