import { type Query, Timestamp, getDocs, query, where } from 'firebase/firestore'
import { DateTime } from 'luxon'
import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Button from '../../components/ui/Button'
import { Chip, Chips } from '../../components/ui/Chips'
import { useBusiness } from '../../contexts/BusinessContext'
import { useDemoMode } from '../../contexts/DemoModeContext'
import { appointmentDoc, householdDoc, petsCol, servicesCol } from '../../firebase/firestore'
import { useCollectionData } from '../../hooks/useCollectionData'
import { useDocumentData } from '../../hooks/useDocumentData'
import { type VisitChange, useSaveVisit } from '../../hooks/useSaveVisit'
import { statusColorClasses, statusLabel } from '../../lib/appointmentStatus'
import { formatRelativeDay, formatTime, toBusinessDateTime, vaccineStatus } from '../../lib/datetime'
import { formatCents } from '../../lib/money'
import { formatPhoneForDisplay } from '../../lib/phone'
import { remindedNote } from '../../lib/reminders'
import { availableSlotsForDay, holdsItsTime, nextOpenDays } from '../../lib/scheduling'
import { appointmentsOnDay, isOff, notHereYet, withDemoVisits } from '../../lib/visits'
import type { Appointment, Pet } from '../../types/models'
import DayChoice from './DayChoice'
import PayQuestion from './PayQuestion'
import RemindButton from './RemindButton'

type SaveChange = (appointment: Appointment, change: VisitChange, message: string) => Promise<void>

const UNDO_MS = 8000
/** Long enough that a double tap can't also press the next step's button. */
const DOUBLE_TAP_MS = 500

const PAID_BY = { cash: ' by cash', card: ' by card', text_to_pay: ' by text', other: '' }

interface VisitPanelProps {
  appointmentId: string | null
  /** Opens straight to how they paid, for a visit that's done but not paid. */
  startWithPayment?: boolean
  /** Puts the open visit in the page or in a pop-up. */
  frame: (visit: ReactNode) => ReactNode
}

/**
 * One appointment, with the buttons to run it: check in, done, paid, move and
 * cancel. Stays mounted with no visit open so Undo outlives closing one.
 */
export default function VisitPanel({ appointmentId, startWithPayment = false, frame }: VisitPanelProps) {
  const { business } = useBusiness()
  const bizId = business!.id
  const { demoVisits } = useDemoMode()
  const save = useSaveVisit()
  const [undo, setUndo] = useState<{ message: string; before: Appointment; after: Appointment } | null>(null)
  const [undoError, setUndoError] = useState<string | null>(null)

  useEffect(() => {
    if (!undo) return
    const timer = setTimeout(() => setUndo(null), UNDO_MS)
    return () => clearTimeout(timer)
  }, [undo])

  const saveChange: SaveChange = async (appointment, change, message) => {
    await save(appointment, change)
    setUndoError(null)
    setUndo({ message, before: appointment, after: { ...appointment, ...change } })
  }

  async function handleUndo() {
    if (!undo) return
    const { before, after } = undo
    setUndo(null)
    try {
      const wantsTimeBack = isOff(after) || !after.startAt.isEqual(before.startAt)
      if (wantsTimeBack && (await isTimeTaken(bizId, before, business!.timezone, demoVisits))) {
        throw new Error('That time was just taken, so it couldn’t be undone.')
      }
      const { status, startAt, endAt, payment, confirmedAt, remindedAt, remindedBy } = before
      await save(after, { status, startAt, endAt, payment, confirmedAt, remindedAt, remindedBy })
    } catch (err) {
      setUndoError(err instanceof Error ? err.message : 'Could not undo that.')
    }
  }

  return (
    <>
      {appointmentId && frame(
          <Visit
            key={appointmentId}
            appointmentId={appointmentId}
            startWithPayment={startWithPayment}
            saveChange={saveChange}
          />,
        )}
      {(undo || undoError) && (
        <div
          role="status"
          className="fixed inset-x-4 bottom-[calc(20px+env(safe-area-inset-bottom))] z-[60] mx-auto flex max-w-[460px] items-center gap-3 rounded-2xl bg-ink py-2 pl-5 pr-2 text-[15px] text-dark-text shadow-xl"
        >
          <span className="flex-grow">{undo ? undo.message : undoError}</span>
          <button
            type="button"
            onClick={() => (undo ? void handleUndo() : setUndoError(null))}
            className="h-11 rounded-xl bg-page px-4 font-semibold text-ink"
          >
            {undo ? 'Undo' : 'OK'}
          </button>
        </div>
      )}
    </>
  )
}

/** Whether another dog now has this visit's time. */
async function isTimeTaken(
  bizId: string,
  visit: Appointment,
  timezone: string,
  demoVisits: Record<string, Appointment>,
): Promise<boolean> {
  const day = toBusinessDateTime(visit.startAt, timezone)
  const others = await loadDay(appointmentsOnDay(bizId, day), day, demoVisits)
  return others.some(
    (a) =>
      a.id !== visit.id &&
      holdsItsTime(a) &&
      a.startAt.toMillis() < visit.endAt.toMillis() &&
      a.endAt.toMillis() > visit.startAt.toMillis(),
  )
}

async function loadDay(dayQuery: Query<Appointment>, day: DateTime, demoVisits: Record<string, Appointment>) {
  const snap = await getDocs(dayQuery)
  return withDemoVisits(snap.docs.map((d) => d.data()), demoVisits, onDay(day))
}

const onDay = (day: DateTime) => (a: Appointment) => toBusinessDateTime(a.startAt, day.zoneName!).hasSame(day, 'day')

function Visit({
  appointmentId,
  startWithPayment,
  saveChange,
}: {
  appointmentId: string
  startWithPayment: boolean
  saveChange: SaveChange
}) {
  const { business } = useBusiness()
  const bizId = business!.id
  const timezone = business!.timezone
  const { isDemoReadOnly, demoVisits } = useDemoMode()

  const { data: saved, loading } = useDocumentData(
    useMemo(() => appointmentDoc(bizId, appointmentId), [bizId, appointmentId]),
  )
  const visit = demoVisits[appointmentId] ?? saved
  const householdId = visit?.householdId
  const { data: household } = useDocumentData(
    useMemo(() => (householdId ? householdDoc(bizId, householdId) : null), [bizId, householdId]),
  )
  const { data: householdPets } = useCollectionData(
    useMemo(
      () => (householdId ? query(petsCol(bizId), where('householdId', '==', householdId)) : null),
      [bizId, householdId],
    ),
  )
  const { data: services } = useCollectionData(useMemo(() => servicesCol(bizId), [bizId]))

  const saveVisit = useSaveVisit()
  const [asking, setAsking] = useState<'pay' | 'cancel' | 'move' | null>(startWithPayment ? 'pay' : null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!visit) {
    return <p className="text-sm text-ink-muted">{loading ? 'Loading…' : 'This appointment is no longer here.'}</p>
  }

  const pets = visit.petIds.flatMap((id) => householdPets.find((p) => p.id === id) ?? [])
  const names = pets.map((p) => p.name).join(' and ') || 'This visit'
  const price = formatCents(visit.payment.subtotal)
  const tip = visit.payment.tip ?? 0
  const namesOf = (lines: Appointment['services']) =>
    lines.flatMap((s) => services.find((x) => x.id === s.id)?.name ?? []).join(', ')
  const eachPetsServices = pets.length > 1 && visit.services.some((s) => s.petId)
  const serviceNames = eachPetsServices ? '' : namesOf(visit.services)
  const owner = household?.contacts[0]
  const isPaid = visit.payment.status === 'paid'
  const time = formatTime(visit.startAt, timezone)
  const day = formatRelativeDay(visit.startAt, timezone)
  const dayIsOver = toBusinessDateTime(visit.startAt, timezone).endOf('day') < DateTime.now()
  const reminded = remindedNote(visit, timezone)

  async function run(action: () => Promise<void>) {
    setSaving(true)
    setError(null)
    try {
      await Promise.all([action(), new Promise((done) => setTimeout(done, DOUBLE_TAP_MS))])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save that. Try again.')
    } finally {
      setSaving(false)
    }
  }

  function change(patch: VisitChange, message: string) {
    setAsking(null)
    void run(() => saveChange(visit!, patch, message))
  }

  function bringBack() {
    void run(async () => {
      if (await isTimeTaken(bizId, visit!, timezone, demoVisits)) {
        setAsking('move')
        throw new Error('Another dog has that time now. Pick a new one.')
      }
      await saveChange(visit!, { status: notHereYet(visit!) }, `${names}: visit is back on`)
    })
  }

  // Undoing "done" also takes back the question about paying.
  const question = asking === 'pay' && (visit.status !== 'completed' || isPaid) ? null : asking

  let step: ReactNode = null
  let goBack: { label: string; run: () => void } | null = null

  if (isOff(visit)) {
    step = (
      <p className="rounded-2xl bg-expired-soft p-3.5 text-center font-semibold text-expired-text">
        {statusLabel(visit)}. This time is open again.
      </p>
    )
    goBack = { label: 'Bring this visit back', run: bringBack }
  } else if (visit.status === 'checked_in' || visit.status === 'in_progress') {
    // Done is saved right away, so it counts even if no one answers how they paid.
    step = (
      <BigButton
        disabled={saving}
        onClick={() => {
          change({ status: 'completed' }, `${names}: done`)
          setAsking('pay')
        }}
      >
        Mark done
      </BigButton>
    )
    goBack = {
      label: 'Not here yet? Undo check in',
      run: () => change({ status: notHereYet(visit) }, `${names}: not here yet`),
    }
  } else if (visit.status === 'completed' && isPaid) {
    step = (
      <p className="rounded-2xl bg-accent-soft p-3.5 text-center font-semibold text-accent-soft-text">
        All finished. Paid {formatCents(visit.payment.subtotal + tip)}
        {visit.payment.method ? PAID_BY[visit.payment.method] : ''}
        {tip > 0 && `, including a ${formatCents(tip)} tip`}.
      </p>
    )
    goBack = {
      label: 'Not paid? Go back',
      run: () => {
        const { method: _method, paidAt: _paidAt, tip: _tip, ...payment } = visit.payment
        change({ payment: { ...payment, status: 'unpaid' } }, `${names}: not paid yet`)
      },
    }
  } else if (visit.status === 'completed') {
    step = <BigButton disabled={saving} onClick={() => setAsking('pay')}>Mark paid, {price}</BigButton>
    goBack = { label: 'Not done yet? Go back', run: () => change({ status: 'checked_in' }, `${names}: here now`) }
  } else {
    step = (
      <>
        <BigButton disabled={saving} onClick={() => change({ status: 'checked_in' }, `${names}: checked in`)}>
          Check in
        </BigButton>
        <div className="mt-2.5 grid grid-cols-2 gap-2.5">
          <Button variant="secondary" disabled={saving} onClick={() => setAsking('move')}>
            Move
          </Button>
          <Button variant="secondary" disabled={saving} onClick={() => setAsking('cancel')}>
            Cancel visit
          </Button>
        </div>
        {visit.status === 'booked' && !dayIsOver && household && (
          <div className="mt-2.5">
            <div className="grid grid-cols-2 items-center gap-2.5">
              <RemindButton
                long
                visit={visit}
                contacts={household.contacts}
                petNames={names}
                className="min-h-11 rounded-xl border border-border px-3 text-sm hover:bg-page"
                onReminded={(remindedBy) => void run(() => saveVisit(visit, { remindedAt: Timestamp.now(), remindedBy }))}
              />
              <Button
                variant="secondary"
                disabled={saving}
                onClick={() => change({ status: 'confirmed', confirmedAt: Timestamp.now() }, `${names}: confirmed`)}
              >
                They said yes
              </Button>
            </div>
            {reminded && <p className="mt-1.5 text-center text-sm text-ink-muted">{reminded}</p>}
          </div>
        )}
      </>
    )
    if (visit.status === 'confirmed') {
      goBack = {
        label: 'Not confirmed? Go back',
        run: () => change({ status: 'booked', confirmedAt: undefined }, `${names}: not confirmed yet`),
      }
    }
  }

  const pay = (method: 'cash' | 'card' | 'other', tip: number) =>
    change(
      { payment: { ...visit.payment, status: 'paid', method, paidAt: Timestamp.now(), ...(tip > 0 ? { tip } : {}) } },
      `${names}: paid`,
    )

  return (
    <div className="flex flex-col gap-4 text-[15px]">
      <div>
        <div className="flex items-start justify-between gap-3">
          <h2 className="m-0 font-serif text-[34px] font-normal leading-[1.05]">{names}</h2>
          <span
            data-testid="visit-status"
            className={`mt-1 inline-flex h-7 shrink-0 items-center whitespace-nowrap rounded-full px-3 text-[13px] font-semibold ${statusColorClasses(visit)}`}
          >
            {statusLabel(visit)}
          </span>
        </div>
        {pets.length === 1 && <p className="mt-1 text-ink-dim">{petLine(pets[0])}</p>}
        <p className="mt-2.5">
          <span className="font-semibold">
            {day === 'Today' ? '' : `${day}, `}
            {time}
          </span>
          {[...(serviceNames ? [serviceNames] : []), price].map((part) => ` · ${part}`)}
        </p>
        {eachPetsServices &&
          pets.map((pet) => (
            <p key={pet.id} className="mt-1">
              <span className="font-semibold">{pet.name}:</span> {namesOf(visit.services.filter((s) => s.petId === pet.id))}
            </p>
          ))}
      </div>

      {error && <p className="text-sm font-medium text-danger-text">{error}</p>}

      <div>
        {question === 'pay' && (
          <Question backLabel="Not paid yet" onBack={() => setAsking(null)}>
            <PayQuestion price={visit.payment.subtotal} disabled={saving} onPay={pay} />
          </Question>
        )}
        {question === 'cancel' && (
          <Question title="What happened?" onBack={() => setAsking(null)}>
            <Chips>
              <Chip onClick={() => change({ status: 'cancelled' }, `${names}: canceled`)}>They canceled</Chip>
              <Chip onClick={() => change({ status: 'no_show' }, `${names}: didn’t show`)}>They didn’t show up</Chip>
            </Chips>
          </Question>
        )}
        {question === 'move' && (
          <Question
            title={`Move ${names} to which day?`}
            onBack={() => {
              setAsking(null)
              setError(null)
            }}
          >
            <MoveTo
              visit={visit}
              disabled={saving}
              onPick={(start) => {
                void run(async () => {
                  const minutes = lengthOf(visit)
                  const latest = await loadDay(appointmentsOnDay(bizId, start), start, demoVisits)
                  const stillOpen = availableSlotsForDay(business!, latest, start, minutes, 15, visit.id)
                  if (!stillOpen.some((slot) => slot.toMillis() === start.toMillis())) {
                    throw new Error('That time is no longer open. Pick another.')
                  }
                  const startAt = Timestamp.fromDate(start.toJSDate())
                  await saveChange(
                    visit,
                    {
                      startAt,
                      endAt: Timestamp.fromDate(start.plus({ minutes }).toJSDate()),
                      // Any reminder was about the old time.
                      remindedAt: undefined,
                      remindedBy: undefined,
                      ...(isOff(visit) ? { status: notHereYet(visit) } : {}),
                    },
                    `${names}: moved to ${formatRelativeDay(startAt, timezone)}, ${formatTime(startAt, timezone)}`,
                  )
                  setAsking(null)
                })
              }}
            />
          </Question>
        )}
        {!question && step}
        {(!question || question === 'pay') && goBack && (
          <button
            type="button"
            disabled={saving}
            onClick={goBack.run}
            className="mx-auto mt-1.5 block h-11 px-3.5 font-medium text-accent underline underline-offset-[3px] disabled:opacity-50"
          >
            {goBack.label}
          </button>
        )}
        {isDemoReadOnly && (
          <p className="mt-2 text-center text-[13px] text-ink-muted">
            This is a shared demo, so only you see these changes and they aren’t saved.
          </p>
        )}
      </div>

      {pets.map((pet) => (
        <PetCare key={pet.id} pet={pet} timezone={timezone} showName={pets.length > 1} />
      ))}

      {household && (
        <Section title="Owner">
          <p>
            {owner?.name || household.displayName}
            {owner?.phoneE164 && (
              <>
                {' · '}
                <a href={`tel:${owner.phoneE164}`} className="inline-flex min-h-11 items-center whitespace-nowrap font-medium text-accent">
                  {formatPhoneForDisplay(owner.phoneE164)}
                </a>
              </>
            )}
          </p>
          <Link to={`/households/${household.id}`} className="mt-1 inline-flex h-11 items-center font-medium text-accent">
            Open client page
          </Link>
        </Section>
      )}
    </div>
  )
}

const lengthOf = (visit: Appointment) => Math.round((visit.endAt.toMillis() - visit.startAt.toMillis()) / 60_000)

const petLine = (pet: Pet) => [pet.breed, pet.weightLb ? `${pet.weightLb} lb` : null].filter(Boolean).join(', ')

function MoveTo({
  visit,
  disabled,
  onPick,
}: {
  visit: Appointment
  disabled: boolean
  onPick: (start: DateTime) => void
}) {
  const { business } = useBusiness()
  const { demoVisits } = useDemoMode()
  const bizId = business!.id
  const timezone = business!.timezone

  const [date, setDate] = useState(
    () => (nextOpenDays(business!, 1)[0] ?? DateTime.now().setZone(timezone)).toISODate()!,
  )
  const day = useMemo(() => DateTime.fromISO(date, { zone: timezone }), [date, timezone])
  const { data, loading, error } = useCollectionData(
    useMemo(() => (day.isValid ? appointmentsOnDay(bizId, day) : null), [bizId, day]),
  )
  const slots = day.isValid
    ? availableSlotsForDay(
        business!,
        withDemoVisits(data, demoVisits, onDay(day)),
        day,
        lengthOf(visit),
        15,
        visit.id,
      ).filter((slot) => isOff(visit) || slot.toMillis() !== visit.startAt.toMillis())
    : []

  return (
    <>
      <DayChoice date={date} onChange={setDate} />
      <h3 className="mb-2 mt-4 text-[15px] font-semibold">Open times</h3>
      {error ? (
        <p className="text-sm text-danger-text">{error}</p>
      ) : loading ? (
        <p className="text-sm text-ink-muted">Checking the calendar…</p>
      ) : slots.length === 0 ? (
        <p className="text-sm text-ink-muted">No open times that day. Try another.</p>
      ) : (
        <div className="sm:max-h-56 sm:overflow-y-auto">
          <Chips>
            {slots.map((slot) => (
              <Chip key={slot.toMillis()} disabled={disabled} onClick={() => onPick(slot)}>
                {slot.toFormat('h:mm a')}
              </Chip>
            ))}
          </Chips>
        </div>
      )}
    </>
  )
}

function PetCare({ pet, timezone, showName }: { pet: Pet; timezone: string; showName: boolean }) {
  const notes = (
    [
      ['Body', pet.groomNotes?.body],
      ['Face', pet.groomNotes?.face],
      ['Ears', pet.groomNotes?.ears],
      ['Finish', pet.groomNotes?.finish],
      ['Other', pet.groomNotes?.other],
    ] as const
  ).filter(([, note]) => note)
  const vaccines = pet.vaccines
    .map((v) => ({ type: v.type, status: vaccineStatus(v.expiresOn, timezone) }))
    .filter((v) => v.status !== 'ok')

  return (
    <>
      {pet.handlingFlags.length > 0 && (
        <p className="rounded-xl bg-warn-soft px-3.5 py-3 font-semibold text-warn-text">
          ⚠ {showName && `${pet.name}: `}
          {pet.handlingFlags.join(' · ')}
        </p>
      )}
      <Section title={showName ? `${pet.name}’s groom notes` : 'Groom notes'}>
        {notes.length === 0 ? (
          <p className="text-ink-muted">None yet</p>
        ) : (
          <dl className="m-0 flex flex-col gap-1.5">
            {notes.map(([label, note]) => (
              <div key={label} className="flex gap-3">
                <dt className="w-16 shrink-0 text-ink-muted">{label}</dt>
                <dd className="m-0 min-w-0 whitespace-pre-line font-medium">{note}</dd>
              </div>
            ))}
          </dl>
        )}
      </Section>
      {vaccines.length > 0 && (
        <Section title={showName ? `${pet.name}’s vaccines` : 'Vaccines'}>
          <div className="flex flex-wrap gap-2">
            {vaccines.map((v) => (
              <span
                key={v.type}
                className={`rounded-full px-3 py-1 text-[13px] font-semibold ${
                  v.status === 'expired' ? 'bg-expired-soft text-expired-text' : 'bg-warn-soft text-warn-text'
                }`}
              >
                {v.type} {v.status === 'expired' ? 'expired' : 'due soon'}
              </span>
            ))}
          </div>
        </Section>
      )}
    </>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-border-soft pt-4">
      <h3 className="mb-2 mt-0 text-[15px] font-semibold">{title}</h3>
      {children}
    </section>
  )
}

function Question({
  title,
  backLabel = 'Go back',
  onBack,
  children,
}: {
  title?: string
  backLabel?: string
  onBack: () => void
  children: ReactNode
}) {
  return (
    <div className="rounded-2xl bg-page p-4">
      {title && <h3 className="mb-2 mt-0 text-[15px] font-semibold">{title}</h3>}
      {children}
      <Button variant="secondary" className="mt-3 w-full" onClick={onBack}>
        {backLabel}
      </Button>
    </div>
  )
}

function BigButton({ children, ...rest }: { children: ReactNode; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      {...rest}
      className="h-14 w-full rounded-2xl bg-accent text-lg font-semibold text-white hover:bg-accent-dark disabled:opacity-60"
    >
      {children}
    </button>
  )
}
