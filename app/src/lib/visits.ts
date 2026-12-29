import { type Query, Timestamp, query, where } from 'firebase/firestore'
import type { DateTime } from 'luxon'
import { appointmentsCol } from '../firebase/firestore'
import type { Appointment } from '../types/models'

export function appointmentsOnDay(bizId: string, day: DateTime): Query<Appointment> {
  return query(
    appointmentsCol(bizId),
    where('startAt', '>=', Timestamp.fromDate(day.startOf('day').toJSDate())),
    where('startAt', '<=', Timestamp.fromDate(day.endOf('day').toJSDate())),
  )
}

/** Canceled and missed visits: off the books, so they don't hold a time or count as money. */
export function isOff(appointment: Appointment): boolean {
  return appointment.status === 'cancelled' || appointment.status === 'no_show'
}

/** Before the dog arrives. A client who confirmed once is still confirmed after going back a step. */
export function notHereYet(appointment: Appointment): Appointment['status'] {
  return appointment.confirmedAt ? 'confirmed' : 'booked'
}

/**
 * Lays a demo visitor's own unsaved changes (see DemoModeContext) over the
 * saved appointments, keeping only the ones `belongs` accepts.
 */
export function withDemoVisits(
  saved: Appointment[],
  changed: Record<string, Appointment>,
  belongs: (appointment: Appointment) => boolean,
): Appointment[] {
  const mine = Object.values(changed)
  if (mine.length === 0) return saved
  return [...saved.filter((a) => !changed[a.id]), ...mine.filter(belongs)].sort(
    (a, b) => a.startAt.toMillis() - b.startAt.toMillis(),
  )
}
