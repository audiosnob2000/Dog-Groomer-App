import { expect, test } from '@playwright/test'
import { addHousehold, addPet, createShop } from './helpers'

test.beforeEach(async ({ page }) => {
  await createShop(page)
})

test('editing a household shows its saved details every time', async ({ page }) => {
  await addHousehold(page, 'Gate code 12')
  const dialog = page.getByRole('dialog')

  for (let time = 1; time <= 2; time++) {
    await page.getByRole('button', { name: 'Edit household' }).click()
    await expect(dialog.getByLabel('Household name')).toHaveValue('Nair household')
    await expect(dialog.getByLabel('Name', { exact: true })).toHaveValue('Priya')
    await expect(dialog.getByLabel('Notes (optional)')).toHaveValue('Gate code 12')
    await dialog.getByRole('button', { name: 'Save changes' }).click()
    await expect(dialog).toBeHidden()
  }

  await page.getByRole('button', { name: 'Edit household' }).click()
  await dialog.getByLabel('Notes (optional)').fill('')
  await dialog.getByRole('button', { name: 'Save changes' }).click()
  await expect(dialog).toBeHidden()
  await page.getByRole('button', { name: 'Edit household' }).click()
  await expect(dialog.getByLabel('Notes (optional)')).toHaveValue('')
})

test('editing a pet keeps its warning and vaccine record', async ({ page }) => {
  await addHousehold(page)
  await addPet(page)
  const dialog = page.getByRole('dialog')
  const edit = page.getByRole('button', { name: 'Edit', exact: true }).first()

  // Come back to the page fresh, as on another day, so the form can't be
  // showing what was just typed into it.
  await page.reload()

  await edit.click()
  await dialog.getByLabel('Name', { exact: true }).fill('Biscuit B')
  await dialog.getByRole('button', { name: 'Save changes' }).click()
  await expect(dialog).toBeHidden()

  await edit.click()
  await expect(dialog.getByLabel('Name', { exact: true })).toHaveValue('Biscuit B')
  await expect(dialog.getByLabel('Breed')).toHaveValue('Poodle')
  await expect(dialog.getByLabel('Handling flags (comma-separated)')).toHaveValue('muzzle for nails')
  await expect(dialog.getByLabel('Type')).toHaveValue('Rabies')
  await expect(dialog.getByLabel('Expires')).toHaveValue('2030-05-04')

  await dialog.getByLabel('Breed').fill('')
  await dialog.getByRole('button', { name: 'Save changes' }).click()
  await expect(dialog).toBeHidden()
  await edit.click()
  await expect(dialog.getByLabel('Breed')).toHaveValue('')
})

test('Add a pet starts blank after adding one', async ({ page }) => {
  await addHousehold(page)
  await addPet(page)

  await page.getByRole('button', { name: '+ Add a pet' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Name', { exact: true })).toHaveValue('')
  await expect(dialog.getByLabel('Breed')).toHaveValue('')
  await expect(dialog.getByLabel('Handling flags (comma-separated)')).toHaveValue('')
  await expect(dialog.getByLabel('Type')).toHaveCount(0)
})
