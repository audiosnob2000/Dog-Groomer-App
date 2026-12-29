import { type Page, expect } from '@playwright/test'
import { DateTime } from 'luxon'

export const TIMEZONE = 'America/New_York'

/** Creates a brand-new shop with the default hours and services, so tests don't share data. */
export async function createShop(page: Page) {
  await page.goto('login')
  await page.getByText('Create an account').click()
  await expect(page.getByLabel('Confirm password')).toBeVisible()
  const email = `test-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill('test-password-1')
  await page.getByLabel('Confirm password').fill('test-password-1')
  await page.getByRole('button', { name: 'Create account' }).click()

  await page.getByLabel('Shop name').fill('Test Shop')
  const clients = page.getByRole('link', { name: /clients/i }).first()
  const next = page.getByRole('button', { name: /continue|next|create my shop/i }).last()
  await expect(async () => {
    if (!(await clients.isVisible())) await next.click({ timeout: 2000 })
    await expect(clients).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 45_000 })

  // Right after a shop is created, the local emulator sometimes reports the new
  // account as having no shop, which sends the app back to setup. Loading the
  // page fresh avoids that, but only once the setup has finished saving.
  await waitForSavedServices(page, email)
  await page.reload()
  await expect(clients).toBeVisible()
}

/** Asks the emulator itself (which accepts "owner" as an admin token) what has been saved. */
async function waitForSavedServices(page: Page, email: string) {
  const root = 'http://127.0.0.1:8080/v1/projects/demo-project/databases/(default)/documents'
  const list = async (path: string) => {
    const response = await page.request.get(`${root}/${path}?pageSize=1000`, {
      headers: { Authorization: 'Bearer owner' },
    })
    const body: { documents?: { name: string; fields: { email?: { stringValue: string } } }[] } = await response.json()
    return body.documents ?? []
  }
  await expect
    .poll(async () => {
      const shop = (await list('businesses')).find((d) => d.fields.email?.stringValue === email)
      return shop ? (await list(`businesses/${shop.name.split('/').pop()}/services`)).length : 0
    })
    .toBe(3)
}

/** Adds a client with no pets yet and leaves the browser on their page. */
export async function addClient(page: Page) {
  await page.getByRole('link', { name: /clients/i }).first().click()
  await page.getByRole('button', { name: '+ New client' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Name', { exact: true }).fill('Priya Nair')
  await dialog.getByLabel('Mobile phone').fill('5550142231')
  await dialog.getByRole('button', { name: 'Save client' }).click()
  await expect(page.getByRole('button', { name: 'Edit client' })).toBeVisible()
}

/** Adds a pet with a handling warning and a vaccine on the client's page. */
export async function addPet(page: Page) {
  await page.getByRole('button', { name: '+ Add a pet' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Pet’s name').fill('Biscuit')
  await dialog.getByLabel('Breed').fill('Poodle')
  await dialog.getByLabel('Weight (lb)').fill('40')
  await dialog.getByRole('button', { name: 'Muzzle for nails' }).click()
  await dialog.getByRole('button', { name: /^Vaccines/ }).click()
  await dialog.getByRole('button', { name: 'Rabies', exact: true }).click()
  await dialog.getByLabel('Rabies good until').fill('2030-05-04')
  await dialog.getByRole('button', { name: 'Save pet' }).click()
  await expect(dialog).toBeHidden()
}

/** A weekday at least a week away, so it's never in the week the calendar opens on. */
export function weekdayNextWeek(): DateTime {
  let day = DateTime.now().setZone(TIMEZONE).plus({ weeks: 1 }).startOf('day')
  while (day.weekday > 5) day = day.plus({ days: 1 })
  return day
}

/** Opens New booking and fills it in up to the list of times (first service, 45 minutes). */
export async function startBooking(page: Page, day: DateTime) {
  await page.getByRole('link', { name: /calendar/i }).first().click()
  await page.getByRole('button', { name: '+ New booking' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Search by pet, owner or phone').fill('bis')
  await dialog.getByRole('button', { name: 'Biscuit Priya Nair' }).click()
  await dialog.getByRole('checkbox', { name: /Bath & Brush/ }).check()
  await dialog.getByLabel('Date').fill(day.toISODate()!)
  return dialog
}
