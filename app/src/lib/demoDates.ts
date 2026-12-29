import { type DocumentReference, Timestamp, deleteField, doc, getDocs, runTransaction, serverTimestamp } from 'firebase/firestore'
import { DateTime } from 'luxon'
import { db } from '../firebase/config'
import { appointmentsCol, businessDoc, petsCol, servicesCol } from '../firebase/firestore'
import { WEEKDAY_ORDER, type Appointment, type Business, type Pet, type Service, type Vaccine } from '../types/models'
import { toBusinessDateTime, vaccineStatus } from './datetime'
import { notHereYet } from './visits'

/**
 * Keeps the demo account looking current: the first time it's opened each
 * day, everything on its calendar moves forward together, so what was on
 * "today" is on today again, ready to check in. Only visits and vaccine
 * dates change. Clients, pets, notes and
 * photos are left alone, and nothing is ever deleted.
 *
 * DEMO ACCOUNT ONLY. Real shops' appointments must never move: callers check
 * isDemoBusiness, and refreshDemoDates checks the saved copy again.
 */
export function isDemoBusiness(business: Business): boolean {
  // The account behind the public "Try the demo" button is the demo even if it was never marked.
  const demoEmail = import.meta.env.VITE_DEMO_EMAIL
  return Boolean(business.isDemo) || Boolean(demoEmail && business.email?.toLowerCase() === demoEmail.toLowerCase())
}

type Hours = Business['hours']

function isOpenDay(day: DateTime, hours: Hours): boolean {
  const anyOpen = WEEKDAY_ORDER.some((key) => hours[key].isOpen)
  return !anyOpen || hours[WEEKDAY_ORDER[day.weekday - 1]].isOpen
}

/** The nth open day after (or before) `start`; 0 is `start` itself, open or not. */
export function addOpenDays(start: DateTime, offset: number, hours: Hours): DateTime {
  const step = Math.sign(offset)
  let day = start
  for (let left = Math.abs(offset); left > 0; ) {
    day = day.plus({ days: step })
    if (isOpenDay(day, hours)) left -= 1
  }
  return day
}

/** How many open days `day` is from `anchor`: the reverse of addOpenDays. */
function openDaysBetween(anchor: DateTime, day: DateTime, hours: Hours): number {
  const step = Math.sign(day.toMillis() - anchor.toMillis())
  if (step === 0) return 0
  let count = 0
  for (let d = anchor; !d.hasSame(day, 'day'); ) {
    d = d.plus({ days: step })
    if (isOpenDay(d, hours)) count += 1
  }
  return step * Math.max(count, 1) // a closed day next to the anchor still isn't "today"
}

/** The day the saved dates were last arranged around. */
function savedToday(business: Business, appointments: Appointment[], today: DateTime): DateTime {
  if (business.demoDatesOn) return DateTime.fromISO(business.demoDatesOn, { zone: business.timezone })
  // Demo data from before dates moved: only its "today" has a checked-in dog.
  const checkedIn = appointments.find((a) => a.status === 'checked_in')
  if (checkedIn) return toBusinessDateTime(checkedIn.startAt, business.timezone).startOf('day')
  const created = appointments.filter((a) => a.createdAt).map((a) => a.createdAt.toMillis())
  return created.length ? DateTime.fromMillis(Math.min(...created), { zone: business.timezone }).startOf('day') : today
}

const FILL_DAYS = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, 6, 7, 8, 9]
const START_TIMES = ['09:00', '11:00', '13:00', '15:00', '14:30', '10:00', '12:00', '08:00', '16:00']
const dogsWanted = (offset: number) => (offset === 0 ? 5 : offset % 2 === 0 ? 2 : 3)

/** Mostly cards, some cash, so the Money screen has something to show. */
export const demoMethod = (n: number) => (['card', 'cash', 'card', 'card', 'other', 'cash'] as const)[n % 6]

type NewAppointment = Omit<Appointment, 'id' | 'createdAt' | 'updatedAt'>

/** Extra visits for the demo's own pets, so today, this week and next week all look busy. */
function extraAppointments(
  business: Business,
  today: DateTime,
  existing: Appointment[],
  pets: Pet[],
  services: Service[],
): NewAppointment[] {
  const mainServices = services.filter((s) => !s.isAddOn)
  const added: NewAppointment[] = []
  const dayOf = (a: NewAppointment) => toBusinessDateTime(a.startAt, business.timezone).startOf('day')

  for (const offset of FILL_DAYS) {
    const day = addOpenDays(today, offset, business.hours)
    const hours = business.hours[WEEKDAY_ORDER[day.weekday - 1]]
    const [opens, closes] = hours.isOpen ? [hours.opensAt, hours.closesAt] : ['08:00', '17:00']
    const at = (time: string) => DateTime.fromISO(`${day.toISODate()}T${time}`, { zone: business.timezone })
    const all = () => [...existing, ...added].filter((a) => a.status !== 'cancelled')

    for (;;) {
      const thatDay = all().filter((a) => dayOf(a).hasSame(day, 'day'))
      if (new Set(thatDay.flatMap((a) => a.petIds)).size >= dogsWanted(offset)) break

      // Whoever has the most time between visits goes next, never twice in a day.
      const gap = (pet: Pet) =>
        Math.min(999, ...all().filter((a) => a.petIds.includes(pet.id)).map((a) => Math.abs(dayOf(a).diff(day, 'days').days)))
      const pet = pets.filter((p) => gap(p) >= 1).sort((a, b) => gap(b) - gap(a))[0]
      if (!pet) break

      const n = added.length
      const choices = mainServices.map((_, i) => mainServices[(n + i) % mainServices.length])
      const fit = choices
        .flatMap((service) => START_TIMES.map((time) => ({ service, start: at(time), end: at(time).plus({ minutes: service.durationMin }) })))
        .find(
          ({ start, end }) =>
            start >= at(opens) &&
            end <= at(closes) &&
            !thatDay.some((a) => a.startAt.toMillis() < end.toMillis() && a.endAt.toMillis() > start.toMillis()),
        )
      if (!fit) break

      const past = offset < 0
      const confirmed = past || offset === 0 || n % 3 !== 0
      added.push({
        householdId: pet.householdId,
        petIds: [pet.id],
        startAt: Timestamp.fromDate(fit.start.toJSDate()),
        endAt: Timestamp.fromDate(fit.end.toJSDate()),
        services: [{ id: fit.service.id, price: fit.service.price }],
        status: past ? 'completed' : confirmed ? 'confirmed' : 'booked',
        confirmRequested: true,
        ...(confirmed ? { confirmedAt: Timestamp.fromDate(fit.start.minus({ days: 1 }).toJSDate()) } : {}),
        payment: {
          status: past ? 'paid' : 'unpaid',
          subtotal: fit.service.price,
          ...(past ? { method: demoMethod(n) } : {}),
        },
      })
    }
  }
  return added
}

/** Moves the demo's dates up to today. Safe to call any time; it does nothing if already done today. */
export async function refreshDemoDates(bizId: string): Promise<void> {
  const [appointmentsSnap, petsSnap, servicesSnap] = await Promise.all([
    getDocs(appointmentsCol(bizId)),
    getDocs(petsCol(bizId)),
    getDocs(servicesCol(bizId)),
  ])
  const services = servicesSnap.docs.map((d) => d.data()).filter((s) => !s.removed)

  // One transaction, so two people opening the demo at once can't move it twice
  // and a dropped connection can't leave it half moved.
  await runTransaction(db, async (tx) => {
    const business = (await tx.get(businessDoc(bizId))).data()
    if (!business || !isDemoBusiness(business)) return
    const { timezone, hours } = business
    const today = DateTime.now().setZone(timezone).startOf('day')
    if (business.demoDatesOn === today.toISODate() && business.demoFilled) return

    const readAll = async <T>(refs: DocumentReference<T>[]) =>
      (await Promise.all(refs.map((ref) => tx.get(ref)))).flatMap((snap) => {
        const data = snap.data()
        return data ? [data] : []
      })
    const saved = await readAll(appointmentsSnap.docs.map((d) => d.ref))
    const savedPets = await readAll(petsSnap.docs.map((d) => d.ref))
    const anchor = savedToday(business, saved, today)

    let someoneIsHere = false
    const appointments = saved.map((original, i) => {
      const start = toBusinessDateTime(original.startAt, timezone)
      const day = addOpenDays(today, openDaysBetween(anchor, start.startOf('day'), hours), hours)
      // Someone reminded while showing the demo needs reminding again.
      const a =
        original.remindedAt && day >= today
          ? { ...original, status: original.status === 'confirmed' ? ('booked' as const) : original.status, confirmedAt: undefined }
          : original
      const days = Math.round(day.diff(start.startOf('day'), 'days').days)
      // Whatever was done while showing the demo, today and later start over.
      // One dog stays checked in, so there's one to show.
      const staysHere = a.status === 'checked_in' && day.hasSame(today, 'day') && !someoneIsHere
      if (staysHere) someoneIsHere = true
      const used = day >= today && !staysHere && a.status !== 'booked' && a.status !== 'confirmed'
      const move = (t: Timestamp) => Timestamp.fromDate(toBusinessDateTime(t, timezone).plus({ days }).toJSDate())
      return {
        ...a,
        startAt: move(a.startAt),
        endAt: move(a.endAt),
        ...(a.confirmedAt ? { confirmedAt: move(a.confirmedAt) } : {}),
        payment: used
          ? { status: 'unpaid' as const, subtotal: a.payment.subtotal }
          : a.payment.status === 'paid'
            ? {
                ...a.payment,
                method: a.payment.method ?? demoMethod(i),
                ...(a.payment.paidAt ? { paidAt: move(a.payment.paidAt) } : {}),
              }
            : a.payment,
        ...(used ? { status: notHereYet(a) } : {}),
      }
    })
    const days = Math.round(today.diff(anchor, 'days').days)
    const pets = savedPets.map((p) => ({
      ...p,
      vaccines: p.vaccines.map((v) => ({
        ...v,
        expiresOn: Timestamp.fromDate(toBusinessDateTime(v.expiresOn, timezone).plus({ days }).toJSDate()),
      })),
    }))

    if (!business.demoFilled) {
      // Make sure there's one vaccine to show in each color, using pets with none on file.
      const statuses = new Set(pets.flatMap((p) => p.vaccines.map((v) => vaccineStatus(v.expiresOn, timezone))))
      const give = (type: string, inDays: number) => {
        const vaccine: Vaccine = { type, expiresOn: Timestamp.fromDate(today.plus({ days: inDays }).toJSDate()) }
        pets.find((p) => p.vaccines.length === 0)?.vaccines.push(vaccine)
      }
      if (!statuses.has('expiring')) give('Rabies', 10)
      if (!statuses.has('expired')) give('Bordetella', -5)
    }
    // Adds nothing on a full calendar; tops up days that dogs were moved off of.
    for (const extra of extraAppointments(business, today, appointments, pets, services)) {
      const ref = doc(appointmentsCol(bizId))
      tx.set(ref, { id: ref.id, ...extra, createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
    }
    for (const a of appointments) {
      tx.update(doc(appointmentsCol(bizId), a.id), {
        startAt: a.startAt,
        endAt: a.endAt,
        status: a.status,
        payment: a.payment,
        confirmRequested: true,
        confirmedAt: a.confirmedAt ?? deleteField(),
        remindedAt: deleteField(),
        remindedBy: deleteField(),
      })
    }
    for (const p of pets) {
      if (p.vaccines.length) tx.update(doc(petsCol(bizId), p.id), { vaccines: p.vaccines })
    }
    tx.update(businessDoc(bizId), { demoDatesOn: today.toISODate()!, demoFilled: true })
  })
}
