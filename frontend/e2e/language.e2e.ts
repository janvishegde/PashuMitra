import { expect, test } from '@playwright/test'

test('the header language picker changes the whole interface and is remembered', async ({ page }) => {
  await page.goto('/')
  const picker = page.getByRole('combobox').first()
  await picker.selectOption('en')
  await expect(page.getByRole('heading', { name: 'Welcome to PashuMitra' })).toBeVisible()
  await expect(page.locator('.brand-subtitle')).toHaveText('Livestock Health Assistant')
  await expect(page.locator('nav').last().getByText('My animals')).toBeVisible()

  await picker.selectOption('hi')
  await expect(page.getByRole('heading', { name: 'पशुमित्र में आपका स्वागत है' })).toBeVisible()
  await expect(page.locator('.brand-subtitle')).toHaveText('पशुधन स्वास्थ्य सहायक')
  await expect(page.locator('nav').last().getByText('मेरे पशु')).toBeVisible()
  await expect(page.getByText('Welcome to PashuMitra')).toHaveCount(0)

  await page.reload() // the choice is saved on the phone
  await expect(page.getByRole('heading', { name: 'पशुमित्र में आपका स्वागत है' })).toBeVisible()

  await page.getByRole('combobox').first().selectOption('kn')
  await expect(page.getByRole('heading', { name: 'ಪಶುಮಿತ್ರಕ್ಕೆ ಸ್ವಾಗತ' })).toBeVisible()
  await page.locator('nav').last().getByRole('button').nth(2).click() // WATCH
  await expect(page.getByRole('heading', { level: 1 })).toContainText('ಗಮನ')
})
