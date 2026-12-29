import { type Page, expect, test } from '@playwright/test'
import { addClient, addPet, createShop, weekdayNextWeek } from './helpers'

test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true })

const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()

async function expectToFit(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  const main = page.locator('main')
  expect(await main.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
}

test('a whole visit can be booked, found and paid on a phone', async ({ page }) => {
  const day = weekdayNextWeek()
  await createShop(page)
  await expectToFit(page)
  await addClient(page)
  await addPet(page)
  await expect(page.getByRole('link', { name: 'Call (555) 014-2231' })).toHaveAttribute('href', 'tel:+15550142231')
  await expectToFit(page)
  await page.clock.setFixedTime(day.set({ hour: 7 }).toJSDate())
  await page.reload()

  // Book from the bottom menu, for the day after next.
  const dialog = page.getByRole('dialog')
  await press(page, 'Book')
  await dialog.getByLabel('Search by pet, owner or phone').fill('555 014')
  await dialog.getByRole('button', { name: 'Biscuit Priya Nair' }).click()
  await dialog.getByRole('checkbox', { name: /Full Groom/ }).check()
  const later = day.plus({ days: day.weekday >= 4 ? 4 : 1 })
  await dialog.getByRole('button', { name: later.toFormat('ccc d'), exact: true }).click()
  await dialog.getByRole('button', { name: '8:00 AM', exact: true }).click()
  await expect(dialog.getByText('Total: 1 hr 30 min')).toBeInViewport()
  await press(page, `Book ${later.toFormat('ccc d')}, 8:00 AM`)
  await expect(dialog).toBeHidden()

  // The calendar goes to that day and lists it.
  await expect(page.getByText(`${later.toFormat('cccc, LLLL d')} · 1 booked`)).toBeVisible()
  await expectToFit(page)
  await press(page, 'Back to today')
  await expect(page.getByText('Nothing booked yet.')).toBeVisible()
  await press(page, later.toFormat('cccc, LLLL d'))
  await expect(page.getByRole('button', { name: /8:00 AM.*Biscuit.*Booked/ })).toBeVisible()

  // On the day, run it from Today.
  await page.clock.setFixedTime(later.set({ hour: 7 }).toJSDate())
  await page.getByRole('link', { name: 'Today' }).click()
  await page.reload()
  await expect(page.getByText('1 dog · $65.00 booked')).toBeVisible()
  await page.getByRole('button', { name: /8:00 AM.*Biscuit/ }).click()
  await press(page, 'Check in')
  await press(page, 'Mark done')
  await press(page, '← Back to today')
  await expect(page.getByText('$65.00 not paid')).toBeVisible()
  await expectToFit(page)
})

test('a tapped box never makes an iPhone zoom in', async ({ page }) => {
  await createShop(page)
  await page.getByRole('link', { name: 'Clients' }).click()
  await press(page, '+ New client')
  for (const box of await page.locator('input:not([type=checkbox]):visible').all()) {
    await expect(box).toHaveCSS('font-size', '16px')
  }
})
