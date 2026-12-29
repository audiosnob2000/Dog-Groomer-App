import { expect, test } from '@playwright/test'
import { addClient, addPet, createShop, startBooking, weekdayNextWeek } from './helpers'

test.beforeEach(async ({ page }) => {
  await createShop(page)
  await addClient(page)
  await addPet(page)
})

test('a booked time is not offered again, even for a week that is not on screen', async ({ page }) => {
  const day = weekdayNextWeek()
  const dialog = await startBooking(page, day)
  await dialog.getByRole('button', { name: '8:00 AM', exact: true }).click()
  await dialog.getByRole('button', { name: 'Book appointment' }).click()
  await expect(dialog).toBeHidden()

  await startBooking(page, day)
  await expect(dialog.getByRole('button', { name: '2:00 PM', exact: true })).toBeVisible()
  await expect(dialog.getByRole('button', { name: '8:00 AM', exact: true })).toHaveCount(0)
})

test('a time taken while the form was open is refused', async ({ page, context }) => {
  const day = weekdayNextWeek()
  const dialog = await startBooking(page, day)
  await dialog.getByRole('button', { name: '2:00 PM', exact: true }).click()

  const otherPage = await context.newPage()
  await otherPage.goto('')
  const otherDialog = await startBooking(otherPage, day)
  await otherDialog.getByRole('button', { name: '2:00 PM', exact: true }).click()
  await otherDialog.getByRole('button', { name: 'Book appointment' }).click()
  await expect(otherDialog).toBeHidden()

  await dialog.getByRole('button', { name: 'Book appointment' }).click()
  await expect(dialog.getByText('That time is no longer open')).toBeVisible()
})

test('times that have already passed are not offered', async ({ page }) => {
  const day = weekdayNextWeek()
  await page.clock.setFixedTime(day.set({ hour: 11, minute: 7 }).toJSDate())
  const dialog = await startBooking(page, day)
  await expect(dialog.getByRole('button', { name: '11:15 AM', exact: true })).toBeVisible()
  await expect(dialog.getByRole('button', { name: '11:00 AM', exact: true })).toHaveCount(0)

  await dialog.getByLabel('Date').fill('2020-01-06')
  await expect(dialog.getByText('That day has passed.')).toBeVisible()
})

test('two pets in one visit each get their own services, time and price', async ({ page }) => {
  await page.getByRole('link', { name: /clients/i }).first().click()
  await page.getByRole('link', { name: /Priya Nair/ }).click()
  await page.getByRole('button', { name: '+ Add a pet' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Pet’s name').fill('Waffles')
  await dialog.getByRole('button', { name: 'Save pet' }).click()
  await expect(dialog).toBeHidden()

  const day = weekdayNextWeek()
  await startBooking(page, day) // Biscuit: Bath & Brush, 45 min, $35
  await dialog.getByRole('button', { name: '+ Waffles too' }).click()
  await expect(dialog.getByText('Available times')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Book appointment' }).click()
  await expect(dialog.getByText('Pick what Waffles is having done.')).toBeVisible()

  const waffles = dialog.getByRole('region', { name: 'Waffles' })
  await waffles.getByRole('checkbox', { name: /Full Groom/ }).check()
  await waffles.getByRole('checkbox', { name: /Nail Trim/ }).check()
  await expect(dialog.getByText('Total: 2 hr 30 min')).toBeVisible()
  await expect(dialog.getByText('$115.00')).toBeVisible()
  await dialog.getByRole('button', { name: '8:00 AM', exact: true }).click()
  await dialog.getByRole('button', { name: 'Book appointment' }).click()
  await expect(dialog).toBeHidden()

  // The visit says who gets what, and holds the whole 2 1/2 hours.
  await page.clock.setFixedTime(day.set({ hour: 7 }).toJSDate())
  await page.goto('')
  await page.reload()
  await page.getByRole('button', { name: /8:00 AM.*Biscuit, Waffles/ }).click()
  await expect(page.getByText('Biscuit: Bath & Brush')).toBeVisible()
  await expect(page.getByText('Waffles: Full Groom, Nail Trim')).toBeVisible()
  await expect(page.getByRole('button', { name: /8:00 AM.*\$115\.00/ })).toBeVisible()
  await startBooking(page, day)
  await expect(dialog.getByRole('button', { name: '10:30 AM', exact: true })).toBeVisible()
  await expect(dialog.getByRole('button', { name: '10:15 AM', exact: true })).toHaveCount(0)
})
