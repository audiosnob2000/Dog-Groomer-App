import { Timestamp, orderBy, query, where } from 'firebase/firestore'
import { DateTime } from 'luxon'
import { useMemo, useState } from 'react'
import { useBusiness } from '../../contexts/BusinessContext'
import { useDemoMode } from '../../contexts/DemoModeContext'
import { appointmentsCol } from '../../firebase/firestore'
import { useCollectionData } from '../../hooks/useCollectionData'
import { type VisitChange, useSaveVisit } from '../../hooks/useSaveVisit'
import { formatTime, toBusinessDateTime } from '../../lib/datetime'
import { formatPhoneForDisplay } from '../../lib/phone'
import { canOpenTexts, remindedNote, whoToRemind } from '../../lib/reminders'
import { openIntervalForDay } from '../../lib/scheduling'
import { withDemoVisits } from '../../lib/visits'
import type { Appointment, Household } from '../../types/models'
import RemindButton from '../calendar/RemindButton'

const LOOK_AHEAD_DAYS = 7
const SMALL_BUTTON = 'h-11 rounded-xl px-3.5 text-[15px]'

interface TomorrowBoxProps {
  households: Household[]
  petNames: (visit: Appointment) => string
  open: boolean
  onToggle: () => void
  onOpenVisit: (id: string) => void
}

/** The next working day's visits, to remind each client and mark who's coming. */
export default function TomorrowBox({ households, petNames, open, onToggle, onOpenVisit }: TomorrowBoxProps) {
  const { business } = useBusiness()
  const { demoVisits } = useDemoMode()
  const saveVisit = useSaveVisit()
  const [error, setError] = useState(false)
  const bizId = business!.id
  const timezone = business!.timezone

  const today = DateTime.now().setZone(timezone).startOf('day')
  const fromMs = today.plus({ days: 1 }).toMillis()
  const toMs = today.plus({ days: LOOK_AHEAD_DAYS }).endOf('day').toMillis()
  const { data: saved } = useCollectionData(
    useMemo(
      () =>
        query(
          appointmentsCol(bizId),
          where('startAt', '>=', Timestamp.fromMillis(fromMs)),
          where('startAt', '<=', Timestamp.fromMillis(toMs)),
          orderBy('startAt'),
        ),
      [bizId, fromMs, toMs],
    ),
  )
  const upcoming = withDemoVisits(saved, demoVisits, (a) => a.startAt.toMillis() >= fromMs && a.startAt.toMillis() <= toMs).filter(
    (a) => a.confirmRequested && (a.status === 'booked' || a.status === 'confirmed'),
  )
  const visitsOn = (day: DateTime) => upcoming.filter((a) => toBusinessDateTime(a.startAt, timezone).hasSame(day, 'day'))

  // Before a day off, that's the next day the shop is open, so there's still time to reach people.
  const day = Array.from({ length: LOOK_AHEAD_DAYS }, (_, i) => today.plus({ days: i + 1 })).find(
    (d) => openIntervalForDay(business!, d) || visitsOn(d).length > 0,
  )
  const visits = day ? visitsOn(day) : []
  if (!day || visits.length === 0) return null

  const confirmed = visits.filter((a) => a.status === 'confirmed').length

  function save(visit: Appointment, change: VisitChange) {
    setError(false)
    saveVisit(visit, change).catch(() => setError(true))
  }

  return (
    <section aria-label="Remind clients" className="rounded-[18px] border border-border bg-white px-5">
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex min-h-[62px] w-full items-center gap-3 py-2 text-left">
        <span className="flex-grow">
          <span className="block text-[15.5px] font-semibold">
            {day.hasSame(today.plus({ days: 1 }), 'day') ? 'Tomorrow' : day.toFormat('cccc')}
          </span>
          <span className="text-sm text-ink-muted">
            {confirmed} of {visits.length} confirmed
          </span>
        </span>
        <span className="text-[15px] font-semibold text-accent">
          {open ? 'Close' : confirmed === visits.length ? 'See list' : 'Remind them'}
        </span>
      </button>

      {error && <p className="pb-2 text-sm text-danger-text">That didn’t save. Check your internet and try again.</p>}
      {open &&
        visits.map((visit) => {
          const names = petNames(visit).replace(/, ([^,]*)$/, ' and $1')
          const household = households.find((h) => h.id === visit.householdId)
          const contacts = household?.contacts ?? []
          const who = whoToRemind(contacts)
          const isConfirmed = visit.status === 'confirmed'
          const remind = (primary: boolean) => (
            <RemindButton
              visit={visit}
              contacts={contacts}
              petNames={names}
              className={`${SMALL_BUTTON} ${primary && who?.canText ? 'bg-accent text-white hover:bg-accent-dark' : 'border border-border bg-white text-ink hover:bg-page'}`}
              onReminded={(remindedBy) => save(visit, { remindedAt: Timestamp.now(), remindedBy })}
            />
          )
          const notes = [
            isConfirmed ? null : remindedNote(visit, timezone),
            who && !who.canText && !isConfirmed ? 'Hasn’t agreed to texts' : null,
            who && !canOpenTexts() && !isConfirmed ? formatPhoneForDisplay(who.contact.phoneE164) : null,
          ].filter(Boolean)
          return (
            <div key={visit.id} className="border-t border-border-soft py-2.5">
              <div className="flex items-center gap-3">
                <button type="button" onClick={() => onOpenVisit(visit.id)} className="min-h-11 min-w-0 flex-grow text-left">
                  <span className="block text-[15px] font-semibold">{names}</span>
                  <span className="block text-sm text-ink-muted">
                    {formatTime(visit.startAt, timezone)} · {who?.contact.name || household?.displayName}
                  </span>
                  {notes.length > 0 && <span className="block text-sm text-ink-muted">{notes.join(' · ')}</span>}
                </button>
                {isConfirmed ? (
                  <span className="rounded-full bg-accent-soft px-3 py-1 text-[13px] font-semibold text-accent-soft-text">Confirmed</span>
                ) : (
                  !visit.remindedAt && remind(true)
                )}
              </div>
              {isConfirmed && (
                <button
                  type="button"
                  onClick={() => save(visit, { status: 'booked', confirmedAt: undefined })}
                  className="h-11 text-sm font-medium text-accent underline underline-offset-[3px]"
                >
                  Not confirmed? Go back
                </button>
              )}
              {!isConfirmed && visit.remindedAt && (
                <div className="mt-2 flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => save(visit, { status: 'confirmed', confirmedAt: Timestamp.now() })}
                    className={`flex-grow bg-accent font-semibold text-white hover:bg-accent-dark ${SMALL_BUTTON}`}
                  >
                    They said yes
                  </button>
                  {remind(false)}
                </div>
              )}
            </div>
          )
        })}
    </section>
  )
}
