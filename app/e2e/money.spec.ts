import { readFile } from 'node:fs/promises'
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

test('a tip is part of what came in, and goes away if the visit wasn’t paid', async ({ page }) => {
  await createShop(page)
  await addClient(page)
  await addPet(page)
  await page.clock.setFixedTime(day.set({ hour: 9 }).toJSDate())
  await page.reload()
  const dialog = await startBooking(page, day)
  await dialog.getByRole('button', { name: '10:00 AM', exact: true }).click()
  await press(page, 'Book appointment')
  await expect(dialog).toBeHidden()
  await page.getByRole('link', { name: 'Today' }).first().click()
  await page.getByRole('button', { name: /10:00 AM.*Biscuit/ }).click()
  await press(page, 'Check in')
  await press(page, 'Mark done')

  await expect(page.getByRole('button', { name: 'No tip' })).toHaveAttribute('aria-pressed', 'true')
  await press(page, '$10')
  await expect(page.getByTestId('pay-total')).toHaveText('$45.00')
  await press(page, 'Cash')
  await expect(page.getByText('All finished. Paid $45.00 by cash, including a $10.00 tip.')).toBeVisible()

  // Taking the payment back takes the tip back too.
  await press(page, 'Not paid? Go back')
  await page.getByRole('button', { name: 'Mark paid, $35.00' }).click()
  await expect(page.getByTestId('pay-total')).toHaveText('$35.00')
  await press(page, 'Other amount')
  await page.getByLabel('Tip amount').fill('7.50')
  await press(page, 'Card')
  await expect(page.getByText('All finished. Paid $42.50 by card, including a $7.50 tip.')).toBeVisible()

  await page.getByRole('link', { name: 'Money' }).click()
  await expect(page.getByTestId('money-Card')).toHaveText('$42.50')
  await expect(page.getByTestId('money-Cash')).toHaveText('$0.00')
  await expect(page.getByTestId('money-Tips')).toHaveText('$7.50')

  await page.getByRole('link', { name: 'Settings' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: /visits/i }).click()
  const csv = await readFile(await (await download).path(), 'utf8')
  expect(csv).toContain(',35.00,7.50,')
})
