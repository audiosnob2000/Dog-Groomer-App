import { type Page, expect, test } from '@playwright/test'
import { DateTime } from 'luxon'
import { addClient, addPet, createShop, startBooking, TIMEZONE, weekdayNextWeek } from './helpers'

const ROOT = 'http://127.0.0.1:8080/v1/projects/demo-project/databases/(default)/documents'
const headers = { Authorization: 'Bearer owner' }

interface SavedDoc {
  name: string
  createTime: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  fields: Record<string, any>
}

async function list(page: Page, path: string): Promise<SavedDoc[]> {
  const body = await (await page.request.get(`${ROOT}/${path}?pageSize=1000`, { headers })).json()
  return body.documents ?? []
}

/** The shop this test just made: the newest one in the emulator. */
async function newestShop(page: Page): Promise<string> {
  const shops = await list(page, 'businesses')
  shops.sort((a, b) => b.createTime.localeCompare(a.createTime))
  return `businesses/${shops[0].name.split('/').pop()}`
}

/** Sets fields on a saved record; a field named here but not given a value is removed. */
async function patch(page: Page, path: string, names: string[], fields: object) {
  const mask = names.map((n) => `updateMask.fieldPaths=${n}`).join('&')
  const response = await page.request.patch(`${ROOT}/${path}?${mask}`, { headers, data: { fields } })
  expect(response.ok()).toBe(true)
}

const localDay = (stamp: string) => DateTime.fromISO(stamp, { zone: TIMEZONE })

async function dogsByDay(page: Page, shop: string) {
  const days = new Map<string, number>()
  for (const a of await list(page, `${shop}/appointments`)) {
    const day = localDay(a.fields.startAt.timestampValue).toISODate()!
    days.set(day, (days.get(day) ?? 0) + a.fields.petIds.arrayValue.values.length)
  }
  return days
}

test('the demo always has appointments today, and keeps its details and photos', async ({ page }) => {
  await createShop(page)
  const shop = await newestShop(page)
  await patch(page, shop, ['isDemo'], { isDemo: { booleanValue: true } })
  await page.getByRole('button', { name: 'Reset demo data' }).click()
  await page.getByRole('button', { name: 'Yes, reset' }).click()
  await expect(page.getByText('✓ Demo data reset')).toBeVisible()
  await expect(page.getByText(/appointments · 5 dogs/)).toBeVisible()

  // Make it look like the demo from before this existed: no extra visits, no
  // record of when dates last moved, and some details and photos added by hand.
  const seeded = await list(page, `${shop}/appointments`)
  seeded.sort((a, b) => a.createTime.localeCompare(b.createTime))
  for (const extra of seeded.slice(8)) await page.request.delete(`http://127.0.0.1:8080/v1/${extra.name}`, { headers })
  const juniper = (await list(page, `${shop}/pets`)).find((p) => p.fields.name.stringValue === 'Juniper')!
  const juniperPath = juniper.name.split('/documents/')[1]
  const added = { breed: { stringValue: 'My own breed' }, photoUrls: { arrayValue: { values: [{ stringValue: 'data:,photo' }] } } }
  await patch(page, juniperPath, ['breed', 'photoUrls'], added)
  await patch(page, shop, ['demoDatesOn', 'demoFilled'], {})

  // Open it weeks later: a Saturday, then the Wednesday after, then the next day.
  let day = DateTime.now().setZone(TIMEZONE).plus({ weeks: 3 }).set({ hour: 10, minute: 0 })
  while (day.weekday !== 6) day = day.plus({ days: 1 })
  let visits = 0
  for (const later of [0, 4, 5]) {
    const today = day.plus({ days: later })
    await page.clock.setFixedTime(today.toJSDate())
    await page.reload()
    await expect(page.getByText(/appointments · 5 dogs/)).toBeVisible()
    await expect(page.getByText(/vaccine expires soon/).first()).toBeVisible()
    await expect(page.getByText(/vaccine has expired/).first()).toBeVisible()

    const dogs = await dogsByDay(page, shop)
    for (const [date] of dogs) {
      // Never on a day the shop is closed, apart from today itself.
      if (date !== today.toISODate()) expect(DateTime.fromISO(date).weekday).toBeLessThanOrEqual(5)
    }
    for (let n = 1; n <= 7; n++) {
      const next = today.plus({ days: n })
      if (next.weekday <= 5) expect(dogs.get(next.toISODate()!) ?? 0).toBeGreaterThanOrEqual(2)
    }
    // The extra visits are added once, not every day.
    const count = (await list(page, `${shop}/appointments`)).length
    if (visits) expect(count).toBe(visits)
    visits = count

    // Whatever gets pressed while showing the demo is fresh again the next day.
    await page.getByRole('button', { name: /Bruno/ }).first().click()
    await page.getByRole('button', { name: 'Cancel visit' }).click()
    await page.getByRole('button', { name: 'They canceled' }).click()
    await expect(page.getByText(/appointments · 4 dogs/)).toBeVisible()
    await page.getByRole('button', { name: 'Back to today' }).click()
  }

  const after = (await list(page, `${shop}/pets`)).find((p) => p.name === juniper.name)!
  expect(after.fields.breed).toEqual(added.breed)
  expect(after.fields.photoUrls).toEqual(added.photoUrls)
  expect(after.fields.groomNotes).toEqual(juniper.fields.groomNotes)
})

test('a real shop’s appointments never move', async ({ page }) => {
  await createShop(page)
  await addClient(page)
  await addPet(page)
  const day = weekdayNextWeek()
  const dialog = await startBooking(page, day)
  await dialog.getByRole('button', { name: '2:00 PM', exact: true }).click()
  await dialog.getByRole('button', { name: 'Book appointment' }).click()
  await expect(dialog).toBeHidden()

  const shop = await newestShop(page)
  const before = await list(page, `${shop}/appointments`)
  expect(before).toHaveLength(1)
  await page.clock.setFixedTime(day.plus({ weeks: 2 }).set({ hour: 10 }).toJSDate())
  await page.goto('')
  await page.reload()
  await expect(page.getByText('Nothing booked for today.')).toBeVisible()
  await page.waitForTimeout(2000)
  expect(await list(page, `${shop}/appointments`)).toEqual(before)
})
