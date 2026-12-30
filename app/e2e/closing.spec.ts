import { type Page, expect, test } from '@playwright/test'
import { addClient, addPet, createShop, startBooking, weekdayNextWeek } from './helpers'

const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()
const dialog = (page: Page) => page.getByRole('dialog')
const question = (page: Page) => page.getByRole('alertdialog', { name: 'Throw away what you typed?' })

/** Taps beside the form, once it has been open long enough to count. */
async function tapBackground(page: Page) {
  await page.waitForTimeout(600)
  await page.getByTestId('modal-background').click({ position: { x: 8, y: 300 } })
}

test('no way out of a form loses typing without asking', async ({ page }) => {
  await createShop(page)
  await page.getByRole('link', { name: /clients/i }).first().click()

  // Nothing typed: a tap on the background just closes it, even with extra boxes open.
  await press(page, '+ New client')
  await press(page, '+ Email')
  await press(page, '+ Another pet')
  await tapBackground(page)
  await expect(dialog(page)).toBeHidden()

  // Something typed: every way out asks first, and keeping it loses nothing.
  await press(page, '+ New client')
  const name = dialog(page).getByLabel('Name', { exact: true })
  await name.fill('Priya Nair')
  const waysOut = [
    () => tapBackground(page),
    () => press(page, 'Close'),
    () => press(page, 'Cancel'),
    () => page.keyboard.press('Escape'),
  ]
  for (const leave of waysOut) {
    await leave()
    await expect(question(page)).toBeVisible()
    await press(page, 'Keep editing')
    await expect(question(page)).toBeHidden()
    await expect(name).toHaveValue('Priya Nair')
  }

  // Dragging from the form onto the background isn't a tap on it.
  const box = (await name.boundingBox())!
  await page.mouse.move(box.x + 20, box.y + 10)
  await page.mouse.down()
  await page.mouse.move(8, 300)
  await page.mouse.up()
  await expect(question(page)).toBeHidden()
  await expect(dialog(page)).toBeVisible()

  await press(page, 'Cancel')
  await press(page, 'Throw away')
  await expect(dialog(page)).toBeHidden()
  await press(page, '+ New client')
  await expect(name).toHaveValue('')
  await press(page, 'Cancel')
  await expect(dialog(page)).toBeHidden()

  // The other forms: opening one to look, then changing something.
  await addClient(page)
  await addPet(page)
  await press(page, 'Edit client')
  await tapBackground(page)
  await expect(dialog(page)).toBeHidden()
  await press(page, 'Edit client')
  await dialog(page).getByLabel('Client name').fill('Priya N')
  await tapBackground(page)
  await press(page, 'Throw away')
  await expect(dialog(page)).toBeHidden()
  await expect(page.getByRole('heading', { name: 'Priya Nair' })).toBeVisible()

  await press(page, '+ Add a pet')
  await dialog(page).getByRole('button', { name: 'Muzzle for nails' }).click()
  await tapBackground(page)
  await press(page, 'Throw away')
  await expect(dialog(page)).toBeHidden()

  const day = weekdayNextWeek()
  await startBooking(page, day)
  await tapBackground(page)
  await press(page, 'Keep editing')
  await press(page, '10:00 AM')
  await press(page, 'Book appointment')
  await expect(dialog(page)).toBeHidden()
  await expect(question(page)).toBeHidden()
})
