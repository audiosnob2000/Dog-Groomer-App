import { expect, test } from '@playwright/test'
import { addClient, addPet, createShop } from './helpers'

test.beforeEach(async ({ page }) => {
  await createShop(page)
})

test('editing a client shows their saved details every time', async ({ page }) => {
  await addClient(page)
  const dialog = page.getByRole('dialog')
  const edit = page.getByRole('button', { name: 'Edit client' })
  await edit.click()
  await dialog.getByLabel('Notes (optional)').fill('Gate code 12')
  await dialog.getByRole('button', { name: 'Save changes' }).click()
  await expect(dialog).toBeHidden()

  for (let time = 1; time <= 2; time++) {
    await edit.click()
    await expect(dialog.getByLabel('Client name')).toHaveValue('Priya Nair')
    await expect(dialog.getByLabel('Name', { exact: true })).toHaveValue('Priya Nair')
    await expect(dialog.getByLabel('Notes (optional)')).toHaveValue('Gate code 12')
    await dialog.getByRole('button', { name: 'Save changes' }).click()
    await expect(dialog).toBeHidden()
  }

  await edit.click()
  await dialog.getByLabel('Notes (optional)').fill('')
  await dialog.getByRole('button', { name: 'Save changes' }).click()
  await expect(dialog).toBeHidden()
  await edit.click()
  await expect(dialog.getByLabel('Notes (optional)')).toHaveValue('')
})

test('a new client and pet go on one form, then straight to booking', async ({ page }) => {
  await page.getByRole('link', { name: /clients/i }).first().click()
  await page.getByRole('button', { name: '+ New client' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Save client' }).click()
  await expect(dialog.getByRole('alert')).toContainText('name and phone')

  await dialog.getByLabel('Name', { exact: true }).fill('Jamie Fox')
  await dialog.getByLabel('Mobile phone').fill('5550107788')
  await dialog.getByLabel('Pet’s name').fill('Pepper')
  await dialog.getByRole('button', { name: 'Save and book a visit' }).click()

  await expect(dialog.getByText('New booking')).toBeVisible()
  await expect(dialog.getByLabel('Client').locator('option:checked')).toHaveText('Jamie Fox')
  await expect(dialog.getByRole('button', { name: 'Pepper' })).toBeVisible()
})

test('editing a pet keeps its warning and vaccine record', async ({ page }) => {
  await addClient(page)
  await addPet(page)
  const dialog = page.getByRole('dialog')
  const edit = page.getByRole('button', { name: 'Edit', exact: true }).first()

  // Come back to the page fresh, as on another day, so the form can't be
  // showing what was just typed into it.
  await page.reload()

  await edit.click()
  await dialog.getByLabel('Pet’s name').fill('Biscuit B')
  await dialog.getByRole('button', { name: 'Save changes' }).click()
  await expect(dialog).toBeHidden()

  await edit.click()
  await expect(dialog.getByLabel('Pet’s name')).toHaveValue('Biscuit B')
  await expect(dialog.getByLabel('Breed')).toHaveValue('Poodle')
  await expect(dialog.getByRole('button', { name: 'Muzzle for nails' })).toHaveAttribute('aria-pressed', 'true')
  await dialog.getByRole('button', { name: /^Vaccines/ }).click()
  await expect(dialog.getByLabel('Rabies good until')).toHaveValue('2030-05-04')

  await dialog.getByLabel('Breed').fill('')
  await dialog.getByRole('button', { name: 'Save changes' }).click()
  await expect(dialog).toBeHidden()
  await edit.click()
  await expect(dialog.getByLabel('Breed')).toHaveValue('')
})

test('a vaccine without a date is not quietly dropped, and Add a pet starts blank', async ({ page }) => {
  await addClient(page)
  await page.getByRole('button', { name: '+ Add a pet' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Pet’s name').fill('Mochi')
  await dialog.getByRole('button', { name: /^Vaccines/ }).click()
  await dialog.getByRole('button', { name: 'DHPP', exact: true }).click()
  await dialog.getByRole('button', { name: 'Save and add another' }).click()
  await expect(dialog.getByRole('alert')).toContainText('DHPP')

  await dialog.getByLabel('DHPP good until').fill('2030-01-02')
  await dialog.getByRole('button', { name: 'Save and add another' }).click()
  await expect(dialog.getByLabel('Pet’s name')).toHaveValue('')
  await dialog.getByRole('button', { name: /^Vaccines/ }).click()
  await expect(dialog.getByLabel('DHPP good until')).toHaveCount(0)
})
