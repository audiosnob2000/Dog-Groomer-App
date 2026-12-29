import { Timestamp, limit, orderBy, query, where } from 'firebase/firestore'
import { DateTime } from 'luxon'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import HelpHint from '../../components/ui/HelpHint'
import { useBusiness } from '../../contexts/BusinessContext'
import { useDemoMode } from '../../contexts/DemoModeContext'
import { appointmentsCol, householdsCol, petsCol } from '../../firebase/firestore'
import { useCollectionData } from '../../hooks/useCollectionData'
import { avatarColorFor } from '../../lib/avatarColors'
import { formatTime, vaccineStatus } from '../../lib/datetime'
import { formatCents } from '../../lib/money'
import { isOff, withDemoVisits } from '../../lib/visits'
import type { Appointment, Pet } from '../../types/models'
import VisitPanel from '../calendar/VisitPanel'
import VisitRow from '../calendar/VisitRow'
import TomorrowBox from './TomorrowBox'

const REBOOK_LOOKBACK_LIMIT = 200

export default function TodayPage() {
  const { business } = useBusiness()
  const bizId = business!.id
  const timezone = business!.timezone

  const now = DateTime.now().setZone(timezone)
  const todayStart = now.startOf('day')
  const todayEnd = now.endOf('day')

  const todayAppointmentsQuery = useMemo(
    () =>
      query(
        appointmentsCol(bizId),
        where('startAt', '>=', Timestamp.fromDate(todayStart.toJSDate())),
        where('startAt', '<=', Timestamp.fromDate(todayEnd.toJSDate())),
        orderBy('startAt'),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bizId, todayStart.toISODate()],
  )
  const { data: savedToday, loading: apptsLoading } = useCollectionData(todayAppointmentsQuery)
  const { demoVisits } = useDemoMode()
  const todayAppointments = withDemoVisits(
    savedToday,
    demoVisits,
    (a) => a.startAt.toMillis() >= todayStart.toMillis() && a.startAt.toMillis() <= todayEnd.toMillis(),
  )
  const [openVisitId, setOpenVisitId] = useState<string | null>(null)
  const [remindersOpen, setRemindersOpen] = useState(false)

  // Recent completed appointments, used to work out who's due to rebook.
  const recentCompletedQuery = useMemo(
    () =>
      query(
        appointmentsCol(bizId),
        where('status', '==', 'completed'),
        orderBy('startAt', 'desc'),
        limit(REBOOK_LOOKBACK_LIMIT),
      ),
    [bizId],
  )
  const { data: savedCompleted } = useCollectionData(recentCompletedQuery)
  const recentCompleted = useMemo(
    () => withDemoVisits(savedCompleted, demoVisits, (a) => a.status === 'completed'),
    [savedCompleted, demoVisits],
  )

  const { data: households } = useCollectionData(useMemo(() => householdsCol(bizId), [bizId]))
  const { data: pets } = useCollectionData(useMemo(() => petsCol(bizId), [bizId]))

  const householdNameById = useMemo(() => {
    const map = new Map<string, string>()
    for (const h of households) map.set(h.id, h.displayName)
    return map
  }, [households])

  const petById = useMemo(() => {
    const map = new Map<string, Pet>()
    for (const p of pets) map.set(p.id, p)
    return map
  }, [pets])

  function householdName(householdId: string) {
    return householdNameById.get(householdId) ?? 'Unknown client'
  }

  function petNames(appointment: Appointment) {
    return appointment.petIds.map((id) => petById.get(id)?.name ?? '?').join(', ')
  }

  const activeToday = todayAppointments.filter((a) => !isOff(a))
  const dogsToday = new Set(activeToday.flatMap((a) => a.petIds)).size
  const bookedTotal = activeToday.reduce((sum, a) => sum + a.payment.subtotal, 0)
  const unpaidTotal = activeToday
    .filter((a) => a.payment.status !== 'paid')
    .reduce((sum, a) => sum + a.payment.subtotal, 0)
  const notPaidYet = activeToday
    .filter((a) => a.status === 'completed' && a.payment.status !== 'paid')
    .reduce((sum, a) => sum + a.payment.subtotal, 0)
  const unconfirmedToday = todayAppointments.filter(
    (a) => a.confirmRequested && a.status === 'booked',
  )

  const expiringVaccinePets = useMemo(() => {
    return pets
      .flatMap((pet) =>
        pet.vaccines
          .map((v) => ({ pet, vaccine: v, status: vaccineStatus(v.expiresOn, timezone) }))
          .filter((v) => v.status !== 'ok'),
      )
      .sort((a, b) => a.vaccine.expiresOn.toMillis() - b.vaccine.expiresOn.toMillis())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pets, timezone])

  const unpaidCompleted = useMemo(
    () => recentCompleted.filter((a) => a.payment.status !== 'paid'),
    [recentCompleted],
  )

  const dueToRebook = useMemo(() => {
    const lastCompletedByPet = new Map<string, Timestamp>()
    for (const appt of recentCompleted) {
      for (const petId of appt.petIds) {
        const existing = lastCompletedByPet.get(petId)
        if (!existing || appt.startAt.toMillis() > existing.toMillis()) {
          lastCompletedByPet.set(petId, appt.startAt)
        }
      }
    }

    const results: { pet: Pet; lastVisit: Timestamp; dueSince: DateTime }[] = []
    for (const pet of pets) {
      if (!pet.rebookEveryWeeks) continue
      const lastVisit = lastCompletedByPet.get(pet.id)
      if (!lastVisit) continue
      const dueDate = DateTime.fromJSDate(lastVisit.toDate(), { zone: timezone }).plus({
        weeks: pet.rebookEveryWeeks,
      })
      if (dueDate <= now) {
        results.push({ pet, lastVisit, dueSince: dueDate })
      }
    }
    return results.sort((a, b) => a.dueSince.toMillis() - b.dueSince.toMillis())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pets, recentCompleted, timezone])

  const greeting = now.hour < 12 ? 'Good morning' : now.hour < 17 ? 'Good afternoon' : 'Good evening'
  const ownerFirstName = business?.name?.split(' ')[0]

  return (
    <div className="flex flex-col gap-[26px] max-lg:gap-4">
      <header className="flex items-end justify-between gap-6">
        <div className="flex flex-col gap-1.5">
          <span className="text-[12.5px] font-medium uppercase tracking-[0.08em] text-ink-muted max-lg:text-[15px] max-lg:font-normal max-lg:normal-case max-lg:tracking-normal">
            {now.toFormat('cccc, LLLL d')}
          </span>
          <h1 className="font-serif text-5xl font-normal leading-[1.02] tracking-tight max-lg:text-[38px]">
            <span className="max-lg:hidden">
              {greeting}{ownerFirstName ? `, ${ownerFirstName}.` : '.'}
            </span>
            <span className="lg:hidden">Today</span>
          </h1>
          <p className="text-base text-ink-muted lg:hidden">
            {dogsToday} {dogsToday === 1 ? 'dog' : 'dogs'} ·{' '}
            <Link
              to="/money"
              className="inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-[3px]"
            >
              {formatCents(bookedTotal)} booked
            </Link>
            {notPaidYet > 0 && <span className="font-semibold text-danger-text"> · {formatCents(notPaidYet)} not paid</span>}
          </p>
        </div>
        <div className="flex items-center gap-2 max-lg:hidden">
          <Link
            to="/calendar"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-accent bg-accent px-4 text-sm font-medium text-white no-underline hover:bg-accent-dark"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            New booking
          </Link>
          <HelpHint align="right" text="This is the dashboard you'll land on every day — today's schedule at a glance, plus anything that needs attention." />
        </div>
      </header>

      <div className="grid grid-cols-4 gap-4 max-lg:hidden">
        <StatCard label="Dogs today" value={dogsToday} />
        <StatCard label="Booked today" value={formatCents(bookedTotal)} />
        <StatCard label="Awaiting payment" value={formatCents(unpaidTotal)} tone={unpaidTotal > 0 ? 'danger' : undefined} />
        <StatCard label="Unread messages" value="—" sub="Texting isn’t set up yet" />
      </div>

      <div className="flex min-h-0 flex-grow gap-[22px] max-lg:flex-col max-lg:gap-4">
        <section className="min-w-0 flex-grow rounded-[18px] border border-border bg-white p-4 pb-3 max-lg:overflow-hidden max-lg:p-0">
          <div className="mb-1.5 flex items-center justify-between px-2 pb-1.5 max-lg:hidden">
            <h2 className="m-0 text-[15.5px] font-semibold">Today's schedule</h2>
            <span className="text-[13px] text-ink-muted">
              {activeToday.length} {activeToday.length === 1 ? 'appointment' : 'appointments'} · {dogsToday} {dogsToday === 1 ? 'dog' : 'dogs'}
            </span>
          </div>

          {apptsLoading && <p className="px-2 py-4 text-sm text-ink-muted max-lg:px-4">Loading…</p>}
          {!apptsLoading && todayAppointments.length === 0 && (
            <div className="p-6 text-center text-sm text-ink-muted">
              Nothing booked for today.{' '}
              <Link to="/calendar" className="font-medium text-accent no-underline">
                Go to the calendar
              </Link>{' '}
              to add a booking.
            </div>
          )}

          {todayAppointments.map((appt) => (
            <VisitRow
              key={appt.id}
              appointment={appt}
              timezone={timezone}
              petNames={petNames(appt)}
              householdName={householdName(appt.householdId)}
              pressed={openVisitId === appt.id}
              onOpen={() => setOpenVisitId(appt.id)}
            />
          ))}
        </section>

        <aside className="flex w-[372px] shrink-0 flex-col gap-3.5 max-lg:w-full">
          <VisitPanel
            appointmentId={openVisitId}
            frame={(visit) => (
              <div className="fixed inset-0 z-40 overflow-y-auto bg-page p-4 pb-24 lg:static lg:z-auto lg:overflow-visible lg:bg-transparent lg:p-0">
                <section aria-label="Appointment" className="rounded-[18px] border border-border bg-white p-5">
                  <button
                    type="button"
                    onClick={() => setOpenVisitId(null)}
                    className="-mt-2 mb-1 h-11 text-[15px] font-semibold text-accent"
                  >
                    ← Back to today
                  </button>
                  {visit}
                </section>
              </div>
            )}
          />
          {!openVisitId && (
            <>
              <TomorrowBox
                households={households}
                petNames={petNames}
                open={remindersOpen}
                onToggle={() => setRemindersOpen(!remindersOpen)}
                onOpenVisit={setOpenVisitId}
              />
              <section className="flex flex-col gap-3.5 rounded-[18px] border border-border bg-white p-5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="m-0 text-[15.5px] font-semibold tracking-tight">Needs attention</h2>
                  <span className="text-[12.5px] text-ink-muted">
                    {unconfirmedToday.length + unpaidCompleted.length + expiringVaccinePets.length} items
                  </span>
                </div>
                <div className="flex flex-col gap-3">
                  {unconfirmedToday.map((appt) => (
                    <AttentionRow
                      key={`unconfirmed-${appt.id}`}
                      onOpen={() => setOpenVisitId(appt.id)}
                      tone="warn"
                      title={`${householdName(appt.householdId)} hasn't confirmed`}
                      detail={`Today at ${formatTime(appt.startAt, timezone)}.`}
                      action="Open visit"
                    />
                  ))}
                  {unpaidCompleted.slice(0, 5).map((appt) => (
                    <AttentionRow
                      key={`unpaid-${appt.id}`}
                      onOpen={() => setOpenVisitId(appt.id)}
                      tone="danger"
                      title={`${householdName(appt.householdId)} · ${formatCents(appt.payment.subtotal + (appt.payment.tip ?? 0))} unpaid`}
                      detail="Visit completed, payment still owed."
                      action="Mark paid"
                    />
                  ))}
                  {expiringVaccinePets.slice(0, 5).map(({ pet, vaccine, status }) => (
                    <AttentionRow
                      key={`vax-${pet.id}-${vaccine.type}`}
                      to={`/households/${pet.householdId}`}
                      tone="info"
                      title={`${pet.name}'s ${vaccine.type} vaccine ${status === 'expired' ? 'has expired' : 'expires soon'}`}
                      detail="Ask the owner for an updated record."
                    />
                  ))}
                  {unconfirmedToday.length === 0 &&
                    unpaidCompleted.length === 0 &&
                    expiringVaccinePets.length === 0 && (
                      <p className="text-sm text-ink-muted">Nothing needs attention. 🎉</p>
                    )}
                </div>
              </section>

              <section className="flex flex-col gap-3.5 rounded-[18px] border border-border bg-white p-5">
                <h2 className="m-0 text-[15.5px] font-semibold tracking-tight">Due to rebook</h2>
                {dueToRebook.length === 0 && (
                  <p className="text-sm text-ink-muted">No one's overdue for a rebook.</p>
                )}
                <div className="flex flex-col gap-3">
                  {dueToRebook.slice(0, 6).map(({ pet, dueSince }) => {
                    const avatar = avatarColorFor(pet.name)
                    return (
                      <Link
                        key={pet.id}
                        to={`/households/${pet.householdId}`}
                        className="flex items-center gap-3 no-underline"
                      >
                        <span
                          aria-hidden="true"
                          className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full font-serif text-[19px] leading-none"
                          style={{ background: avatar.bg, color: avatar.text }}
                        >
                          {pet.name.charAt(0).toUpperCase()}
                        </span>
                        <div className="flex flex-grow flex-col gap-0.5">
                          <span className="text-sm font-semibold text-ink">
                            {pet.name} · {householdName(pet.householdId)}
                          </span>
                          <span className="text-[12.5px] text-ink-muted">
                            Due {dueSince.toFormat('MMM d')} · usually every {pet.rebookEveryWeeks} weeks
                          </span>
                        </div>
                      </Link>
                    )
                  })}
                </div>
              </section>

              <section className="flex flex-col gap-2.5 rounded-[18px] bg-ink p-5 text-dark-text max-lg:hidden">
                <div className="flex items-center gap-2 text-[12.5px] font-medium text-dark-accent-text">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M13 2 4 14h7l-1 8 9-12h-7z" />
                  </svg>
                  Automatic reminders
                </div>
                <div className="font-serif text-2xl leading-[1.15]">
                  Coming later: text reminders that send themselves.
                </div>
                <div className="text-[12.5px] leading-relaxed text-dark-text/80">
                  For now, you can text a reminder yourself from any upcoming visit.
                </div>
              </section>
            </>
          )}
        </aside>
      </div>
    </div>
  )
}

function StatCard({
  label,
  value,
  sub,
  tone,
}: {
  label: string
  value: number | string
  sub?: string
  tone?: 'danger'
}) {
  return (
    <div className="flex flex-col gap-1.5 rounded-[18px] border border-border bg-white px-5 py-4.5">
      <span className="text-[13px] font-medium text-ink-muted">{label}</span>
      <span className="font-serif text-4xl leading-none tracking-tight tabular-nums">{value}</span>
      {sub && (
        <span className={`text-[12.5px] ${tone === 'danger' ? 'text-danger-text' : 'text-ink-muted'}`}>
          {sub}
        </span>
      )}
    </div>
  )
}

const TONE_ICON_CLASSES: Record<string, string> = {
  danger: 'bg-danger-soft text-danger-text',
  warn: 'bg-warn-soft text-warn-text',
  info: 'bg-accent-pale text-accent',
}

function AttentionRow({
  to,
  onOpen,
  tone,
  title,
  detail,
  action,
}: {
  /** Where a tap goes: a page, or a visit opened right here. */
  to?: string
  onOpen?: () => void
  tone: keyof typeof TONE_ICON_CLASSES
  title: string
  detail: string
  action?: string
}) {
  const row = (
    <>
      <span
        aria-hidden="true"
        className={`mt-0.5 flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] ${TONE_ICON_CLASSES[tone]}`}
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      </span>
      <span className="flex min-w-0 flex-grow flex-col gap-0.5">
        <span className="text-sm font-semibold text-ink">{title}</span>
        <span className="text-[12.5px] leading-relaxed text-ink-muted">{detail}</span>
        {action && <span className="mt-0.5 text-[13px] font-medium text-accent">{action}</span>}
      </span>
    </>
  )
  if (to) {
    return (
      <Link to={to} className="flex items-start gap-3 no-underline">
        {row}
      </Link>
    )
  }
  return (
    <button type="button" onClick={onOpen} className="flex w-full items-start gap-3 text-left">
      {row}
    </button>
  )
}
