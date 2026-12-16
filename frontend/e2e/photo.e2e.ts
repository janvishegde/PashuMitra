import { existsSync } from 'node:fs'
import { expect, test } from '@playwright/test'

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)
const file = { name: 'a.png', mimeType: 'image/png', buffer: PNG }

// Runs the real in-browser model on SYNTHETIC images: checks the plumbing only, not accuracy.
test.skip(!existsSync('public/models/dinov2-small-int8.onnx'), 'run scripts/fetch_model.sh first')
test('saves a photo, embeds it in the browser and gets a decision', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/')
  await page.getByRole('combobox').first().selectOption('en')
  await page.getByRole('button', { name: /^animals/i }).last().click()
  await page.getByLabel(/^name/i).fill(`PH-${Date.now()}`)
  await page.getByRole('button', { name: 'Save animal' }).click()
  await page.getByLabel(/I agree to keep this photo/).check()
  const panel = page.locator('section[aria-labelledby="photo-heading"]')
  await panel.locator('input[type=file]').first().setInputFiles(file)
  await panel.getByRole('button', { name: 'Save photo' }).click()
  await expect(page.getByText('Photo saved on this phone.')).toBeVisible({ timeout: 90_000 })
  const emb = await page.evaluate(async () => {
    const req = indexedDB.open('pashumitra_local')
    return await new Promise<number | null>((res) => {
      req.onsuccess = () => {
        const all = req.result.transaction('photos').objectStore('photos').getAll()
        all.onsuccess = () => res(all.result[0]?.embedding?.length ?? null)
      }
    })
  })
  expect(emb).toBe(384)
  await panel.locator('input[type=file]').nth(1).setInputFiles(file)
  await expect(page.getByText(/Possible match|Maybe/)).toBeVisible({ timeout: 60_000 })
})

test('one press saves a new animal with its photo', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/')
  await page.getByRole('combobox').first().selectOption('en')
  await page.getByRole('button', { name: /^animals/i }).last().click()
  const form = page.locator('form#add')
  const name = `NEW-${Date.now()}`
  await form.getByLabel(/^name/i).fill(name)
  await form.locator('input[type=file]').setInputFiles(file)
  await form.getByRole('button', { name: 'Save animal' }).click()
  await expect(form.getByRole('alert')).toContainText(/./) // no agreement yet: nothing is saved
  await expect(page.getByRole('heading', { name, exact: true })).toHaveCount(0)
  await form.getByLabel(/I agree to keep this photo/).check()
  await form.getByRole('button', { name: 'Save animal' }).click()
  await expect(form.getByText('Saved on this phone.')).toBeVisible({ timeout: 90_000 })
  const card = page.locator('.animal-list li').filter({ hasText: name })
  await expect(card.locator('img')).toHaveAttribute('src', /^blob:/, { timeout: 90_000 })
})
