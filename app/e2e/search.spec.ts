import { expect, test } from '@playwright/test'
import { addClient, addPet, createShop } from './helpers'

test.beforeEach(async ({ page }) => {
  await createShop(page)
  await addClient(page)
  await addPet(page)
})

test('clients are found by pet, owner or phone, however the number is typed', async ({ page }) => {
  await page.getByRole('link', { name: /clients/i }).first().click()
  const search = page.getByLabel('Search clients')
  const client = page.getByRole('link', { name: /Priya Nair/ })
  await expect(client).toContainText('Biscuit')
  for (const words of ['biscuit', 'nair', 'Biscuit Priya', '(555) 014-2231', '555-014-2231', '5550142231', '+1 555 014 2231', '2231']) {
    await search.fill(words)
    await expect(client, words).toBeVisible()
  }
  for (const words of ['waffles', '(555) 999']) {
    await search.fill(words)
    await expect(page.getByText('No clients match your search.'), words).toBeVisible()
  }
})

test('a booking starts by searching, and can add a second pet or a new client', async ({ page }) => {
  await page.getByRole('button', { name: '+ Add a pet' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Pet’s name').fill('Waffles')
  await dialog.getByRole('button', { name: 'Save pet' }).click()
  await expect(dialog).toBeHidden()

  await page.getByRole('link', { name: /calendar/i }).first().click()
  await page.getByRole('button', { name: '+ New booking' }).click()
  const search = dialog.getByLabel('Search by pet, owner or phone')
  const chosen = dialog.getByTestId('chosen-pet')
  await search.fill('(555) 014')
  await expect(dialog.getByRole('button', { name: /Priya Nair/ })).toHaveCount(2)
  await search.fill('waf')
  await search.press('Enter')
  await expect(chosen).toContainText('Waffles · Priya Nair')
  await dialog.getByRole('button', { name: '+ Biscuit too' }).click()
  await expect(chosen).toHaveCount(2)
  await expect(chosen.nth(1)).toContainText('Muzzle for nails')
  await dialog.getByRole('button', { name: 'Remove Waffles' }).click()
  await expect(chosen).toHaveCount(1)
  await dialog.getByRole('button', { name: 'Change' }).click()

  await search.fill('Jamie')
  await expect(dialog.getByText('No one matches that.')).toBeVisible()
  await dialog.getByRole('button', { name: '+ New client' }).click()
  await dialog.getByLabel('Name', { exact: true }).fill('Jamie Fox')
  await dialog.getByLabel('Mobile phone').fill('5550107788')
  await dialog.getByLabel('Pet’s name').fill('Pepper')
  await dialog.getByRole('button', { name: 'Save and book a visit' }).click()
  await expect(dialog.getByText('New booking')).toBeVisible()
  await expect(chosen).toContainText('Pepper · Jamie Fox')
})
