import { expect, test } from '@playwright/test'
import { addHousehold, addPet, createShop, startBooking, weekdayNextWeek } from './helpers'

test.beforeEach(async ({ page }) => {
  await createShop(page)
  await addHousehold(page)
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
