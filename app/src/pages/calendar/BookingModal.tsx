import { Timestamp, addDoc, getDocs, orderBy, query } from 'firebase/firestore'
import { DateTime } from 'luxon'
import { type FormEvent, useMemo, useState } from 'react'
import Button from '../../components/ui/Button'
import DemoSavedNotice from '../../components/ui/DemoSavedNotice'
import Modal, { CancelButton, ModalFooter } from '../../components/ui/Modal'
import { useBusiness } from '../../contexts/BusinessContext'
import { useDemoMode } from '../../contexts/DemoModeContext'
import { appointmentsCol, householdsCol, petsCol, servicesCol } from '../../firebase/firestore'
import { useChanged } from '../../hooks/useChanged'
import { useCollectionData } from '../../hooks/useCollectionData'
import { useNarrowScreen } from '../../hooks/useNarrowScreen'
import { simulateDemoSave } from '../../lib/demoSave'
import { formatMinutes } from '../../lib/datetime'
import { formatCents } from '../../lib/money'
import { availableSlotsForDay } from '../../lib/scheduling'
import { appointmentsOnDay } from '../../lib/visits'
import ClientPicker from './ClientPicker'
import DayChoice from './DayChoice'

interface BookingModalProps {
  bizId: string
  open: boolean
  onClose: () => void
  /** For someone who isn't in the list yet. */
  onNewClient: () => void
  /** Prefills the date step, e.g. from a clicked calendar day. */
  initialDate?: Date
  /** Prefills who is coming in, e.g. straight after adding a client. */
  initialHouseholdId?: string
  initialPetIds?: string[]
  onBooked?: (day: DateTime) => void
}

/** Mounts the form only while open, so the date follows the day the calendar is showing. */
export default function BookingModal(props: BookingModalProps) {
  if (!props.open) return null
  return <BookingForm {...props} />
}

function BookingForm({ bizId, open, onClose, onNewClient, initialDate, initialHouseholdId, initialPetIds, onBooked }: BookingModalProps) {
  const { business } = useBusiness()
  const { isDemoReadOnly } = useDemoMode()
  const timezone = business!.timezone
  const isPhone = useNarrowScreen('phone')

  const { data: households, loading: householdsLoading } = useCollectionData(
    useMemo(() => query(householdsCol(bizId), orderBy('displayName')), [bizId]),
  )
  const { data: allPets, loading: petsLoading } = useCollectionData(useMemo(() => petsCol(bizId), [bizId]))
  const { data: allServices } = useCollectionData(
    useMemo(() => query(servicesCol(bizId), orderBy('name')), [bizId]),
  )
  const services = allServices.filter((s) => !s.removed)

  const [householdId, setHouseholdId] = useState(initialHouseholdId ?? '')
  const [petIds, setPetIds] = useState<string[]>(initialPetIds ?? [])
  const [serviceIdsByPet, setServiceIdsByPet] = useState<Record<string, string[]>>({})
  const [date, setDate] = useState(
    (initialDate ? DateTime.fromJSDate(initialDate) : DateTime.now()).toFormat('yyyy-MM-dd'),
  )
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null)
  const [confirmRequested, setConfirmRequested] = useState(true)
  const [saving, setSaving] = useState(false)
  const [demoSaved, setDemoSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const changed = useChanged([petIds, serviceIdsByPet, date, selectedSlot, confirmRequested])

  // Each pet has its own services, done one pet after another.
  const visitPets = petIds.flatMap((id) => {
    const pet = allPets.find((p) => p.id === id)
    return pet ? [{ pet, services: services.filter((s) => serviceIdsByPet[id]?.includes(s.id)) }] : []
  })
  const needsServices = visitPets.find((p) => p.services.length === 0)
  const selectedServices = visitPets.flatMap(({ pet, services: chosen }) => chosen.map((s) => ({ ...s, petId: pet.id })))
  const totalDurationMin = selectedServices.reduce((sum, s) => sum + s.durationMin, 0)
  const totalPrice = selectedServices.reduce((sum, s) => sum + s.price, 0)

  // Ask for the chosen day's appointments directly: the calendar behind this
  // form may be showing a different week.
  const day = useMemo(() => DateTime.fromFormat(date, 'yyyy-MM-dd', { zone: timezone }), [date, timezone])
  const {
    data: dayAppointments,
    loading: dayLoading,
    error: dayError,
  } = useCollectionData(useMemo(() => (day.isValid ? appointmentsOnDay(bizId, day) : null), [bizId, day]))
  const dayHasPassed = day.isValid && day.endOf('day') < DateTime.now()

  const slots = useMemo(() => {
    if (!business || !day.isValid || totalDurationMin === 0) return []
    return availableSlotsForDay(business, dayAppointments, day, totalDurationMin)
  }, [business, dayAppointments, day, totalDurationMin])

  function toggleService(petId: string, serviceId: string) {
    setServiceIdsByPet((prev) => {
      const ids = prev[petId] ?? []
      return { ...prev, [petId]: ids.includes(serviceId) ? ids.filter((s) => s !== serviceId) : [...ids, serviceId] }
    })
    setSelectedSlot(null)
  }

  function pickDate(next: string) {
    setDate(next)
    setSelectedSlot(null)
  }

  function resetAndClose() {
    setHouseholdId('')
    setPetIds([])
    setServiceIdsByPet({})
    setSelectedSlot(null)
    setSaving(false)
    setDemoSaved(false)
    setError(null)
    onClose()
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)

    if (petIds.length === 0) return setError('Pick who’s coming in.')
    if (needsServices) return setError(`Pick what ${needsServices.pet.name} is having done.`)
    if (!selectedSlot) return setError('Pick a time slot.')

    setSaving(true)

    if (isDemoReadOnly) {
      setDemoSaved(true)
      simulateDemoSave(resetAndClose)
      return
    }

    try {
      const start = DateTime.fromISO(selectedSlot, { zone: timezone })
      const end = start.plus({ minutes: totalDurationMin })

      // Check again at the moment of saving: the time may have been booked or passed.
      const latest = await getDocs(appointmentsOnDay(bizId, start))
      const stillOpen = availableSlotsForDay(
        business!,
        latest.docs.map((d) => d.data()),
        start,
        totalDurationMin,
      ).some((slot) => slot.toMillis() === start.toMillis())
      if (!stillOpen) {
        setSelectedSlot(null)
        setError('That time is no longer open. Pick another.')
        return
      }

      await addDoc(appointmentsCol(bizId), {
        id: '',
        householdId,
        petIds,
        startAt: Timestamp.fromDate(start.toJSDate()),
        endAt: Timestamp.fromDate(end.toJSDate()),
        services: selectedServices.map((s) => ({ id: s.id, price: s.price, petId: s.petId })),
        status: 'booked',
        confirmRequested,
        payment: { status: 'unpaid', subtotal: totalPrice },
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
      })
      onBooked?.(start)
      resetAndClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create this booking.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal open={open} onClose={resetAndClose} title="New booking" wide changed={changed} saving={saving}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <span className="mb-1 block text-xs text-ink-muted">Who’s coming in?</span>
          <ClientPicker
            households={households}
            pets={allPets}
            loading={householdsLoading || petsLoading}
            petIds={petIds}
            onChange={(nextHouseholdId, nextPetIds) => {
              setHouseholdId(nextHouseholdId)
              setPetIds(nextPetIds)
              setServiceIdsByPet((prev) => Object.fromEntries(nextPetIds.map((id) => [id, prev[id] ?? []])))
              setSelectedSlot(null)
            }}
            onNewClient={onNewClient}
            petDetails={(pet) => (
              <fieldset className="m-0 mt-2 border-0 p-0 pb-1">
                <legend className="mb-1.5 p-0 text-sm font-semibold text-ink">What is {pet.name} having done?</legend>
                <div className="space-y-1.5">
                  {services.map((service) => {
                    const checked = serviceIdsByPet[pet.id]?.includes(service.id) ?? false
                    return (
                      <label
                        key={service.id}
                        className={`flex min-h-11 cursor-pointer items-center justify-between rounded-xl border px-3 text-sm ${
                          checked ? 'border-accent bg-accent-soft' : 'border-border'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleService(pet.id, service.id)}
                            className="h-5 w-5 accent-accent"
                          />
                          {service.name}{' '}
                          <span className="text-xs text-ink-muted">({service.durationMin} min)</span>
                        </span>
                        <span className="text-ink-dim">{formatCents(service.price)}</span>
                      </label>
                    )
                  })}
                </div>
              </fieldset>
            )}
          />
        </div>

        {!isPhone && totalDurationMin > 0 && (
          <div className="rounded-2xl bg-page px-4 py-3 text-sm">
            {visitPets.length > 1 &&
              visitPets.map(({ pet, services: chosen }) => (
                <p key={pet.id} className="flex justify-between gap-3 py-0.5">
                  <span>
                    {pet.name}: {chosen.map((s) => s.name).join(', ') || 'nothing picked yet'}
                  </span>
                  {chosen.length > 0 && <span>{formatCents(chosen.reduce((sum, s) => sum + s.price, 0))}</span>}
                </p>
              ))}
            <p className={`flex justify-between gap-3 text-base font-semibold ${visitPets.length > 1 ? 'mt-2 border-t border-border pt-2' : ''}`}>
              <span>Total: {formatMinutes(totalDurationMin)}</span>
              <span>{formatCents(totalPrice)}</span>
            </p>
          </div>
        )}

        {isPhone ? (
          petIds.length > 0 && (
            <div>
              <h3 className="mb-2 text-sm font-semibold text-ink">When?</h3>
              <DayChoice date={date} onChange={pickDate} />
            </div>
          )
        ) : (
          <div className="flex flex-col gap-1">
            <label htmlFor="booking-date" className="text-xs text-ink-muted">
              Date
            </label>
            <input
              id="booking-date"
              type="date"
              value={date}
              onChange={(e) => pickDate(e.target.value)}
              className="w-48 rounded-xl border border-border px-3 py-2 text-sm focus:border-accent"
            />
          </div>
        )}

        {totalDurationMin > 0 && !needsServices && (
          <div>
            <span className="mb-1 block text-xs text-ink-muted">Available times</span>
            {dayError ? (
              <p className="text-sm text-danger-text">{dayError}</p>
            ) : dayLoading ? (
              <p className="text-sm text-ink-muted">Checking the calendar…</p>
            ) : slots.length === 0 ? (
              <p className="text-sm text-ink-muted">
                {dayHasPassed
                  ? 'That day has passed.'
                  : `No open times long enough for ${formatMinutes(totalDurationMin)} on this day.`}
              </p>
            ) : (
              <div className="flex flex-wrap gap-2 sm:max-h-40 sm:overflow-y-auto">
                {slots.map((slot) => {
                  const iso = slot.toISO()!
                  return (
                    <button
                      key={iso}
                      type="button"
                      onClick={() => setSelectedSlot(iso)}
                      className={`rounded-xl px-3 py-1.5 text-sm max-sm:h-11 ${
                        selectedSlot === iso
                          ? 'bg-accent text-white'
                          : 'border border-border text-ink-dim hover:bg-page'
                      }`}
                    >
                      {slot.toFormat('h:mm a')}
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        )}

        <label className="flex items-center gap-2 text-sm text-ink">
          <input
            type="checkbox"
            checked={confirmRequested}
            onChange={(e) => setConfirmRequested(e.target.checked)}
            className="h-4 w-4 rounded border-border text-accent"
          />
          Put them on the list to remind the day before
        </label>

        {demoSaved && <DemoSavedNotice />}
        {error && <p className="text-sm text-danger-text">{error}</p>}

        <ModalFooter>
          {isPhone && totalDurationMin > 0 && (
            <p className="flex w-full justify-between gap-3 text-base font-semibold">
              <span>Total: {formatMinutes(totalDurationMin)}</span>
              <span>{formatCents(totalPrice)}</span>
            </p>
          )}
          <CancelButton />
          <Button type="submit" loading={saving} className="max-sm:h-14 max-sm:w-full max-sm:text-lg">
            {isPhone && selectedSlot
              ? `Book ${DateTime.fromISO(selectedSlot, { zone: timezone }).toFormat('ccc d, h:mm a')}`
              : 'Book appointment'}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  )
}
