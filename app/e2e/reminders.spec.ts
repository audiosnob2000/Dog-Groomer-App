import { type Page, expect, test } from '@playwright/test'
import { DateTime } from 'luxon'
import { TIMEZONE, addClient, addPet, createShop, startBooking } from './helpers'

const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()

/** Biscuit is booked on a Monday at 10:00, and it's the Friday before. */
async function fridayBefore(page: Page) {
  let monday = DateTime.now().setZone(TIMEZONE).plus({ weeks: 1 }).startOf('day')
  while (monday.weekday !== 1) monday = monday.plus({ days: 1 })
  await createShop(page)
  await addClient(page)
  await addPet(page)
  await page.clock.setFixedTime(monday.minus({ days: 3 }).set({ hour: 15 }).toJSDate())
  await page.reload()
  const dialog = await startBooking(page, monday)
  await dialog.getByRole('button', { name: '10:00 AM', exact: true }).click()
  await dialog.getByRole('button', { name: /^Book / }).click()
  await expect(dialog).toBeHidden()
  await page.getByRole('link', { name: 'Today' }).first().click()
  return monday
}

/** Gives the only client permission to be texted. */
async function agreeToTexts(page: Page) {
  await page.getByRole('link', { name: /clients/i }).first().click()
  await page.getByRole('link', { name: /Priya Nair/ }).or(page.getByRole('button', { name: /Priya Nair/ })).first().click()
  await press(page, 'Edit client')
  const dialog = page.getByRole('dialog')
  const box = dialog.getByRole('checkbox').first()
  await box.setChecked(true)
  await dialog.getByRole('button', { name: /^Save/ }).click()
  await expect(dialog).toBeHidden()
  await page.getByRole('link', { name: 'Today' }).first().click()
}

test.describe('on a phone', () => {
  test.use({ hasTouch: true, isMobile: true })

  test('the next open day’s clients can be texted and marked as coming', async ({ page }) => {
    const monday = await fridayBefore(page)
    await page.setViewportSize({ width: 375, height: 667 })
    await agreeToTexts(page)
    const box = page.getByRole('region', { name: 'Remind clients' })
    await expect(box.getByRole('button', { name: /^Monday 0 of 1 confirmed/ })).toBeVisible()
    await expect(box.getByText('Biscuit')).toHaveCount(0)
    await box.getByRole('button', { name: /Remind them/ }).click()

    const text = box.getByRole('link', { name: 'Text Priya Nair' })
    const link = (await text.getAttribute('href'))!
    expect(link).toMatch(/^sms:\+15550142231\?&body=/)
    expect(decodeURIComponent(link)).toContain(
      `Hi Priya, it's Test Shop. Biscuit is booked on ${monday.toFormat('cccc, LLLL d')} at 10:00 AM. Reply C to confirm`,
    )
    await text.click()
    await expect(box.getByText('Texted at 3:00 PM')).toBeVisible()
    await press(page, 'They said yes')
    await expect(box.getByRole('button', { name: /1 of 1 confirmed/ })).toBeVisible()
    await page.reload()
    await box.getByRole('button', { name: /1 of 1 confirmed/ }).click()
    await press(page, 'Not confirmed? Go back')
    await expect(box.getByRole('button', { name: /0 of 1 confirmed/ })).toBeVisible()

    // The same buttons are in the visit, and Undo works there.
    await box.getByRole('button', { name: /^Biscuit/ }).click()
    await expect(page.getByRole('link', { name: 'Text Priya Nair again' })).toBeVisible()
    await press(page, 'They said yes')
    await expect(page.getByTestId('visit-status')).toHaveText('Confirmed')
    await press(page, 'Undo')
    await expect(page.getByTestId('visit-status')).toHaveText('Booked')
    expect(await page.locator('main').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
  })
})

test('on a computer the reminder is copied, and moving a visit clears it', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const monday = await fridayBefore(page)
  const box = page.getByRole('region', { name: 'Remind clients' })
  await box.getByRole('button', { name: /Remind them/ }).click()
  // Nobody asked this client about texts, so it offers a call.
  await expect(box.getByRole('link', { name: 'Call Priya Nair' })).toHaveAttribute('href', 'tel:+15550142231')
  await expect(box.getByText(/Hasn’t agreed to texts/)).toBeVisible()

  await agreeToTexts(page)
  await box.getByRole('button', { name: /Remind them/ }).click()
  await box.getByRole('button', { name: 'Copy reminder for Priya Nair' }).click()
  await expect(box.getByText(/Texted at 3:00 PM · \(555\) 014-2231/)).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('Biscuit is booked on Monday')

  await box.getByRole('button', { name: /^Biscuit/ }).click()
  await press(page, 'Move')
  await page.getByLabel('Or pick a date').fill(monday.toISODate()!)
  await page.getByRole('button', { name: '11:00 AM', exact: true }).click()
  await expect(page.getByText(/moved to/)).toBeVisible()
  await expect(page.getByText('Texted at 3:00 PM')).toHaveCount(0)
})
