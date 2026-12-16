import { expect, test } from '@playwright/test'

const SIZES = [
  { name: 'phone', width: 375, height: 812 },
  { name: 'tablet', width: 820, height: 1180 },
  { name: 'laptop', width: 1280, height: 800 },
  { name: 'wide desktop', width: 1920, height: 1080 },
]

for (const size of SIZES) {
  test(`${size.name}: no sideways scrolling on any tab, nav usable`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height })
    await page.goto('/')
    for (let i = 0; i < 6; i++) {
      const nav = page.locator('nav').last()
      await nav.getByRole('button').nth(i).click()
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(overflow, `tab ${i} overflows sideways`).toBeLessThanOrEqual(0)
      await expect(nav.getByRole('button').nth(i)).toBeInViewport()
    }
  })
}

test('desktop uses a side navigation and fills the page; phone uses a bottom bar', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  const navBox = (await page.locator('nav').last().boundingBox())!
  const main = (await page.locator('main').boundingBox())!
  expect(navBox.x).toBeLessThan(main.x) // nav sits left of the content
  expect(navBox.width).toBeLessThan(320)
  expect(main.width).toBeGreaterThan(900)

  await page.setViewportSize({ width: 375, height: 812 })
  const phoneNav = (await page.locator('nav').last().boundingBox())!
  expect(phoneNav.y).toBeGreaterThan(700) // pinned to the bottom
  expect(phoneNav.width).toBeGreaterThan(360)
})
