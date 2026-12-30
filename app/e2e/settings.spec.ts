import { readFile } from 'node:fs/promises'
import { type Page, expect, test } from '@playwright/test'
import { addClient, addPet, createShop, startBooking, weekdayNextWeek } from './helpers'

const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()

async function book(page: Page, day: ReturnType<typeof weekdayNextWeek>) {
  const dialog = await startBooking(page, day)
  await dialog.getByRole('button', { name: '10:00 AM', exact: true }).click()
  await press(page, 'Book appointment')
  await expect(dialog).toBeHidden()
}

/** Presses a download button and gives back the spreadsheet's text. */
async function download(page: Page, name: string) {
  const [file] = await Promise.all([page.waitForEvent('download'), press(page, name)])
  expect(file.suggestedFilename()).toMatch(/^slotted-(clients|visits)-\d{4}-\d\d-\d\d\.csv$/)
  return { path: await file.path(), text: await readFile(await file.path(), 'utf8') }
}

test('changing hours and services changes what can be booked, and leaves past visits alone', async ({ page }) => {
  const day = weekdayNextWeek()
  const weekday = day.toFormat('cccc')
  await createShop(page)
  await addClient(page)
  await addPet(page)
  await book(page, day)

  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByLabel('Shop name').fill('Waggy Tails')
  await page.getByRole('button', { name: /Full Groom/ }).click()
  await page.getByLabel('Price ($)').fill('75.50')
  await press(page, 'Done')
  await page.getByRole('button', { name: /Bath & Brush/ }).click()
  await press(page, 'Remove')
  await press(page, '+ Add a service')
  await page.getByLabel('Service', { exact: true }).fill('De-shed')
  await page.getByLabel('Price ($)').fill('25')
  await press(page, 'Add service')

  // Closing time before opening time can't be saved.
  await page.getByLabel(`${weekday} closes`).selectOption('06:00')
  await expect(page.getByText('Closing time has to be after opening time.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save changes' })).toBeDisabled()
  await page.getByLabel(`${weekday} closes`).selectOption('12:00')

  // Turning off a day with a visit on it says so.
  await page.getByRole('switch', { name: `${weekday} open` }).click()
  await expect(page.getByText(`You have 1 visit booked on ${weekday}s.`)).toBeVisible()
  await page.getByRole('switch', { name: `${weekday} open` }).click()

  // Changes wait while looking at another screen.
  await page.getByRole('link', { name: 'Money' }).click()
  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByText('You have changes')).toBeVisible()
  await press(page, 'Save changes')
  await expect(page.getByText('✓ Saved')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('navigation').getByText('Waggy Tails')).toBeVisible()
  await expect(page.getByRole('button', { name: /Full Groom.*\$75\.50/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /Bath & Brush/ })).toBeHidden()

  // Undo puts everything back.
  await page.getByLabel('Shop name').fill('Oops')
  await press(page, 'Undo')
  await expect(page.getByLabel('Shop name')).toHaveValue('Waggy Tails')

  // Booking uses the new menu and hours.
  await page.getByRole('link', { name: 'Calendar' }).click()
  await page.getByRole('button', { name: '+ New booking' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Search by pet, owner or phone').fill('bis')
  await dialog.getByRole('button', { name: 'Biscuit Priya Nair' }).click()
  await expect(dialog.getByRole('checkbox', { name: /Bath & Brush/ })).toBeHidden()
  await dialog.getByRole('checkbox', { name: /De-shed/ }).check()
  await dialog.getByLabel('Date').fill(day.toISODate()!)
  await expect(dialog.getByRole('button', { name: '11:30 AM', exact: true })).toBeVisible()
  await expect(dialog.getByRole('button', { name: '11:45 AM', exact: true })).toBeHidden()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Throw away' }).click()

  // The old visit still says what it was for, at the old price.
  await page.getByRole('link', { name: 'Settings' }).click()
  const visits = await download(page, 'Visits and payments')
  expect(visits.text).toContain(`${day.toISODate()},10:00 AM,10:45 AM,Priya Nair,Biscuit,Bath & Brush,35.00,,Booked,No`)
})

test('the client spreadsheet has everything, and another shop can import it', async ({ page }) => {
  await createShop(page)
  await page.getByRole('link', { name: 'Settings' }).click()
  await press(page, 'Clients and pets')
  await expect(page.getByText('You have no clients yet.')).toBeVisible()
  await addClient(page)
  await addPet(page)
  await page.getByRole('link', { name: 'Settings' }).click()
  const clients = await download(page, 'Clients and pets')
  expect(clients.text).toContain('Priya Nair,Priya Nair,(555) 014-2231,')
  expect(clients.text).toContain('Biscuit,Poodle')
  expect(clients.text).toContain('Muzzle for nails')
  expect(clients.text).toContain('Rabies good until 2030-05-04')

  await press(page, 'Sign out')
  await expect(page.getByText('Create an account')).toBeVisible()
  await createShop(page)
  await page.getByRole('link', { name: 'Clients' }).click()
  await page.getByRole('button', { name: /import/i }).first().click()
  await page.getByRole('dialog').locator('input[type=file]').setInputFiles(clients.path)
  await page.getByRole('dialog').getByRole('button', { name: /^import/i }).click()
  await expect(page.getByText('Biscuit').first()).toBeVisible()
})

test('a new version loads by itself, but never over unsaved work', async ({ page }) => {
  await createShop(page)
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByLabel('Shop name').fill('Half typed')

  // Pretend a new version was published.
  const html = await (await page.request.get('')).text()
  let checks = 0
  await page.route(
    (url) => url.pathname === '/Dog-Groomer-App/',
    async (route) => {
      if (route.request().resourceType() === 'document') return route.continue()
      await route.fulfill({ contentType: 'text/html', body: html.replace(/index-[^"]+\.js/, 'index-new.js') })
      checks += 1
    },
  )
  let loads = 0
  page.on('load', () => (loads += 1))
  const comeBack = async () => {
    const before = checks
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await expect.poll(() => checks).toBeGreaterThan(before)
    await page.waitForTimeout(1000)
  }
  await comeBack()
  expect(loads).toBe(0)
  await expect(page.getByLabel('Shop name')).toHaveValue('Half typed')

  await press(page, 'Undo')
  await comeBack()
  await expect.poll(() => loads).toBe(1)
  await expect(page.getByLabel('Shop name')).toHaveValue('Test Shop')
  // It doesn't keep reloading if the old version is still what comes back.
  await comeBack()
  expect(loads).toBe(1)
})

test('a demo visitor can try Settings without changing anything', async ({ page }) => {
  await createShop(page)
  await page.evaluate(() => sessionStorage.setItem('slotted:demoReadOnly', 'true'))
  await page.reload()
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('button', { name: /Full Groom/ }).click()
  await page.getByLabel('Price ($)').fill('1')
  await press(page, 'Done')
  await press(page, 'Save changes')
  await expect(page.getByText('This is the demo, so nothing was changed.')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: /Full Groom.*\$65/ })).toBeVisible()
})
