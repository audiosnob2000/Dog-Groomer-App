import { type Page, expect, test } from '@playwright/test'
import { addClient, addPet, createShop, startBooking, weekdayNextWeek } from './helpers'

const day = weekdayNextWeek()

async function book(page: Page, time: string) {
  const dialog = await startBooking(page, day)
  await dialog.getByRole('button', { name: time, exact: true }).click()
  await dialog.getByRole('button', { name: 'Book appointment' }).click()
  await expect(dialog).toBeHidden()
}

const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
const status = (page: Page) => page.getByTestId('visit-status')

/** A shop with Biscuit booked at 10:00, seen at 9:00 that morning. */
test.beforeEach(async ({ page }) => {
  await createShop(page)
  await addClient(page)
  await addPet(page)
  await page.clock.setFixedTime(day.set({ hour: 9 }).toJSDate())
  await page.reload()
  await book(page, '10:00 AM')
  await page.getByRole('link', { name: 'Today' }).first().click()
  await page.getByRole('button', { name: /10:00 AM.*Biscuit/ }).click()
})

test('a dog goes from checked in to paid, and every step can be taken back later', async ({ page }) => {
  await expect(page.getByText('Muzzle for nails')).toBeVisible()
  await expect(status(page)).toHaveText('Booked')
  await press(page, 'Check in')
  await expect(status(page)).toHaveText('Here now')
  await press(page, 'Mark done')
  await expect(page.getByText('How did they pay?')).toBeVisible()
  await expect(page.getByTestId('pay-total')).toHaveText('$35.00')
  await expect(status(page)).toHaveText('Done, not paid')

  // Undoing "done" takes the question away too.
  await press(page, 'Undo')
  await expect(status(page)).toHaveText('Here now')
  await expect(page.getByText(/How did they pay/)).toHaveCount(0)

  // The owner isn't here yet...
  await press(page, 'Mark done')
  await press(page, 'Not paid yet')
  await expect(status(page)).toHaveText('Done, not paid')
  await expect(page.getByRole('button', { name: /^Mark paid, \$/ })).toBeVisible()
  await press(page, 'Not done yet? Go back')

  // ...or pays on the spot.
  await press(page, 'Mark done')
  await press(page, 'Card')
  await expect(page.getByText(/All finished\. Paid \$.* by card\./)).toBeVisible()

  // Undo right away...
  await press(page, 'Undo')
  await expect(status(page)).toHaveText('Done, not paid')
  await page.getByRole('button', { name: /^Mark paid, \$/ }).click()
  await press(page, 'Cash')
  await expect(page.getByText(/by cash\./)).toBeVisible()

  // ...or much later, once Undo is gone.
  await page.reload()
  await page.getByRole('button', { name: /10:00 AM.*Biscuit/ }).click()
  await expect(page.getByText(/by cash\./)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toHaveCount(0)
  await press(page, 'Not paid? Go back')
  await expect(status(page)).toHaveText('Done, not paid')
  await press(page, 'Not done yet? Go back')
  await expect(status(page)).toHaveText('Here now')
  await press(page, 'Not here yet? Undo check in')
  await expect(status(page)).toHaveText('Booked')
})

test('a canceled visit comes back, but never on top of another dog', async ({ page }) => {
  await press(page, 'Cancel visit')
  await press(page, 'They canceled')
  await expect(status(page)).toHaveText('Canceled')
  await expect(page.getByText('0 appointments · 0 dogs')).toBeVisible()
  await press(page, 'Bring this visit back')
  await expect(status(page)).toHaveText('Booked')

  await press(page, 'Cancel visit')
  await press(page, 'They didn’t show up')
  await expect(status(page)).toHaveText('Didn’t show')
  await book(page, '10:00 AM')

  await page.getByRole('link', { name: 'Today' }).first().click()
  await page.getByRole('button', { name: /Didn’t show/ }).click()
  await press(page, 'Bring this visit back')
  await expect(page.getByText('Another dog has that time now. Pick a new one.')).toBeVisible()
  await expect(page.getByRole('button', { name: '10:00 AM', exact: true })).toHaveCount(0)
  await press(page, '1:00 PM')
  await expect(status(page)).toHaveText('Booked')
  await expect(page.getByText('2 appointments · 1 dog')).toBeVisible()
})

test('a visit can be moved from the calendar to another day and back', async ({ page }) => {
  const friday = day.plus({ weeks: 1 }).set({ weekday: 5 })
  await page.getByRole('link', { name: /calendar/i }).first().click()
  await page.getByRole('button', { name: /10:00 AM/ }).click()
  await press(page, 'Move')
  await page.getByLabel('Or pick a date').fill(friday.toISODate()!)
  await press(page, '2:00 PM')
  await expect(page.getByRole('dialog').getByText(`${friday.toFormat('EEE, MMM d')}, 2:00 PM`)).toBeVisible()
  await press(page, 'Close')
  await expect(page.getByRole('button', { name: /10:00 AM/ })).toHaveCount(0)
  await press(page, 'Undo')
  await expect(page.getByRole('button', { name: /10:00 AM/ })).toBeVisible()
})

test('a demo visitor can try it without changing anything for others', async ({ page }) => {
  await page.evaluate(() => sessionStorage.setItem('slotted:demoReadOnly', 'true'))
  await page.reload()
  await page.getByRole('button', { name: /10:00 AM.*Biscuit/ }).click()
  await press(page, 'Check in')
  await expect(status(page)).toHaveText('Here now')
  await expect(page.getByRole('button', { name: /10:00 AM.*Biscuit.*Here now/ })).toBeVisible()
  await page.waitForTimeout(1000)
  await page.reload()
  await expect(page.getByRole('button', { name: /10:00 AM.*Biscuit.*Booked/ })).toBeVisible()
})
