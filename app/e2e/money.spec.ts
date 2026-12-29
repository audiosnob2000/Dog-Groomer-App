import { type Page, expect, test } from '@playwright/test'
import { addClient, addPet, createShop, startBooking, weekdayNextWeek } from './helpers'

const day = weekdayNextWeek()
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()

test('money counts on the day it was paid, by cash, card and other', async ({ page }) => {
  await createShop(page)
  await addClient(page)
  await addPet(page)
  await page.clock.setFixedTime(day.set({ hour: 9 }).toJSDate())
  await page.reload()
  const dialog = await startBooking(page, day)
  await dialog.getByRole('button', { name: '10:00 AM', exact: true }).click()
  await press(page, 'Book appointment')
  await expect(dialog).toBeHidden()

  // Done today, but the owner pays tomorrow.
  await page.getByRole('link', { name: 'Today' }).first().click()
  await page.getByRole('button', { name: /10:00 AM.*Biscuit/ }).click()
  await press(page, 'Check in')
  await press(page, 'Mark done')
  await press(page, 'Not paid yet')
  await page.clock.setFixedTime(day.plus({ days: 1 }).set({ hour: 9 }).toJSDate())
  await page.reload()

  await page.getByRole('link', { name: 'Money' }).click()
  const cameIn = page.getByRole('region', { name: 'Came in' })
  await expect(page.getByText('Nobody owes for this day.')).toBeVisible()
  await press(page, 'Day before')
  await expect(page.getByText('Still not paid: $35.00')).toBeVisible()
  await press(page, 'Mark paid')
  await press(page, 'Cash')
  await expect(page.getByText(/All finished\. Paid \$35\.00 by cash/)).toBeVisible()
  await press(page, 'Close')
  await expect(page.getByText('Nobody owes for this day.')).toBeVisible()
  await expect(cameIn.getByTestId('money-Cash')).toHaveText('$0.00')

  await press(page, 'Day after')
  await expect(cameIn.getByTestId('money-Cash')).toHaveText('$35.00')
  await expect(cameIn.getByTestId('money-Card')).toHaveText('$0.00')
  await press(page, 'month')
  await expect(cameIn.getByTestId('money-Cash')).toHaveText('$35.00')
  await page.getByRole('button', { name: new RegExp(day.plus({ days: 1 }).toFormat('ccc, LLL d')) }).click()
  await expect(page.getByText(/^Today, /)).toBeVisible()
})
