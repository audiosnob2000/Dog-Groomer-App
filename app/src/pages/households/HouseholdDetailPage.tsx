import { orderBy, query, where } from 'firebase/firestore'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import Button from '../../components/ui/Button'
import HelpHint from '../../components/ui/HelpHint'
import { useBusiness } from '../../contexts/BusinessContext'
import { appointmentsCol, householdDoc, petsCol } from '../../firebase/firestore'
import { useCollectionData } from '../../hooks/useCollectionData'
import { useDocumentData } from '../../hooks/useDocumentData'
import { avatarColorFor } from '../../lib/avatarColors'
import { statusLabel } from '../../lib/appointmentStatus'
import { formatDate, formatDateTime, vaccineStatus } from '../../lib/datetime'
import { formatCents } from '../../lib/money'
import { formatPhoneForDisplay } from '../../lib/phone'
import { isOff } from '../../lib/visits'
import HouseholdFormModal from './HouseholdFormModal'
import PetFormModal from './PetFormModal'
import type { PetSection } from './petDraft'
import PetPhotoHero from './PetPhotoHero'

export default function HouseholdDetailPage() {
  const { householdId } = useParams<{ householdId: string }>()
  const { business } = useBusiness()
  const navigate = useNavigate()
  const bizId = business!.id
  const timezone = business!.timezone

  const { data: household, loading: householdLoading } = useDocumentData(
    useMemo(() => (householdId ? householdDoc(bizId, householdId) : null), [bizId, householdId]),
  )

  const petsQuery = useMemo(
    () => (householdId ? query(petsCol(bizId), where('householdId', '==', householdId)) : null),
    [bizId, householdId],
  )
  const { data: pets } = useCollectionData(petsQuery)

  const appointmentsQuery = useMemo(
    () =>
      householdId
        ? query(appointmentsCol(bizId), where('householdId', '==', householdId), orderBy('startAt', 'desc'))
        : null,
    [bizId, householdId],
  )
  const { data: appointments } = useCollectionData(appointmentsQuery)

  const [activePetId, setActivePetId] = useState<string | null>(null)
  const [editHouseholdOpen, setEditHouseholdOpen] = useState(false)
  const [petModalOpen, setPetModalOpen] = useState(false)
  const [editingPet, setEditingPet] = useState<(typeof pets)[number] | null>(null)

  const [petSection, setPetSection] = useState<PetSection | null>(null)

  const activePet = pets.find((p) => p.id === activePetId) ?? pets[0] ?? null

  const nextVisit = useMemo(() => {
    const now = Date.now()
    return appointments
      .filter((a) => !isOff(a) && a.status !== 'completed' && a.startAt.toMillis() >= now)
      .sort((a, b) => a.startAt.toMillis() - b.startAt.toMillis())[0]
  }, [appointments])

  const visitCount = appointments.filter((a) => a.status === 'completed').length
  const lifetimeCents = appointments
    .filter((a) => a.status === 'completed')
    .reduce((sum, a) => sum + a.payment.subtotal + (a.payment.tip ?? 0), 0)

  if (householdLoading) return <p className="text-sm text-ink-muted">Loading…</p>
  if (!household) {
    return (
      <div className="text-sm text-ink-muted">
        Client not found.{' '}
        <Link to="/households" className="font-medium text-accent">
          Back to clients
        </Link>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-[22px] max-lg:gap-4">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[13px] text-ink-muted max-lg:hidden">
        <Link to="/households" className="text-ink-muted no-underline">
          Clients
        </Link>
        <span>›</span>
        <span className="text-ink">{household.displayName}</span>
      </nav>
      <Link to="/households" className="-my-2 inline-flex h-11 items-center self-start text-[15px] font-semibold text-accent no-underline lg:hidden">
        ← Clients
      </Link>

      <header className="flex flex-wrap items-end justify-between gap-6 max-lg:gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="font-serif text-[46px] font-normal leading-[1.02] tracking-tight max-lg:text-[38px]">
            {household.displayName}
          </h1>
          <div className="flex flex-wrap items-center gap-3.5 text-[13.5px] text-ink-dim max-lg:flex-col max-lg:items-start max-lg:gap-2.5">
            {household.contacts.map((c, i) => (
              <span key={i} className="flex items-center gap-3.5 max-lg:flex-wrap max-lg:gap-x-3 max-lg:gap-y-1">
                {i > 0 && <span className="text-border max-lg:hidden">|</span>}
                <span className="tabular-nums max-lg:hidden">{formatPhoneForDisplay(c.phoneE164)}</span>
                <a
                  href={`tel:${c.phoneE164}`}
                  className="inline-flex h-11 items-center rounded-xl border border-border bg-white px-4 text-[15px] font-semibold text-accent no-underline lg:hidden"
                >
                  Call {household.contacts.length > 1 ? `${c.name.split(' ')[0]} ` : ''}
                  {formatPhoneForDisplay(c.phoneE164)}
                </a>
                {c.email && (
                  <>
                    <span className="text-border max-lg:hidden">|</span>
                    <span>{c.email}</span>
                  </>
                )}
                <span className="text-border max-lg:hidden">|</span>
                {c.smsConsentAt ? (
                  <span className="inline-flex items-center gap-1.5 text-accent-soft-text">
                    ✓ Agreed to texts on {formatDate(c.smsConsentAt, timezone)}
                  </span>
                ) : (
                  <span className="text-warn-text">No text consent on file</span>
                )}
              </span>
            ))}
          </div>
          {household.balanceCents > 0 && (
            <p className="text-sm font-medium text-danger-text">
              Balance due: {formatCents(household.balanceCents)}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {activePet && (
            <Button
              className="lg:hidden"
              onClick={() =>
                navigate('/calendar', { state: { book: { householdId: household.id, petIds: [activePet.id] } } })
              }
            >
              Book {activePet.name}
            </Button>
          )}
          <Button variant="secondary" onClick={() => setEditHouseholdOpen(true)}>
            Edit client
          </Button>
          <HelpHint align="right" text="Change the client’s name, add or edit a contact, or update text-message consent." />
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2.5">
        {pets.map((pet) => {
          const isActive = activePet?.id === pet.id
          const avatar = avatarColorFor(pet.name)
          return (
            <button
              key={pet.id}
              type="button"
              aria-pressed={isActive}
              onClick={() => setActivePetId(pet.id)}
              className={`flex items-center gap-3 rounded-2xl py-2.5 pl-2.5 pr-4.5 text-left ${
                isActive ? 'border border-ink bg-white' : 'border border-border bg-transparent'
              }`}
            >
              <span
                aria-hidden="true"
                className="flex h-11 w-11 shrink-0 overflow-hidden rounded-full font-serif text-xl leading-none"
                style={pet.photoUrls[0] ? undefined : { background: avatar.bg, color: avatar.text }}
              >
                {pet.photoUrls[0] ? (
                  <img src={pet.photoUrls[0]} alt="" className="h-full w-full object-cover" />
                ) : (
                  <span className="flex h-full w-full items-center justify-center">{pet.name.charAt(0).toUpperCase()}</span>
                )}
              </span>
              <span className="flex flex-col gap-px">
                <span className="text-[15px] font-semibold">{pet.name}</span>
                <span className="text-[12.5px] text-ink-muted">
                  {[pet.breed, pet.weightLb ? `${pet.weightLb} lb` : null].filter(Boolean).join(' · ') || 'No details'}
                </span>
              </span>
            </button>
          )
        })}
        <div className="flex h-[66px] items-center gap-2 rounded-2xl border border-dashed border-border px-4.5">
          <button
            type="button"
            onClick={() => {
              setEditingPet(null)
              setPetSection(null)
              setPetModalOpen(true)
            }}
            className="text-[13.5px] font-medium text-ink-dim"
          >
            + Add a pet
          </button>
          <HelpHint text="Each pet gets its own groom notes, vaccines and visit history. Add all of this client’s pets here." />
        </div>
      </div>

      {!activePet && (
        <div className="rounded-[18px] border border-dashed border-border p-8 text-center text-sm text-ink-muted">
          No pets yet for this client.
        </div>
      )}

      {activePet && (
        <div className="flex gap-[22px] max-lg:flex-col max-lg:gap-3.5">
          <div className="flex min-w-0 flex-grow flex-col gap-4.5">
            <PetPhotoHero bizId={bizId} pet={activePet} />

            <section className="flex flex-col gap-3.5 rounded-[18px] border border-border bg-white px-5.5 py-5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <h2 className="m-0 text-[15.5px] font-semibold tracking-tight">Groom notes</h2>
                  <HelpHint text="What this pet's groomer should know every visit — blade length, face trim style, ear plucking, finishing touches." />
                </div>
                <button
                  type="button"
                  className="-my-2 text-[13px] font-medium text-accent max-lg:h-11 max-lg:px-3 max-lg:text-[15px]"
                  onClick={() => {
                    setEditingPet(activePet)
                    setPetSection('notes')
                    setPetModalOpen(true)
                  }}
                >
                  Edit
                </button>
              </div>
              {activePet.groomNotes && Object.values(activePet.groomNotes).some(Boolean) ? (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {(['body', 'face', 'ears', 'finish'] as const).map((key) =>
                    activePet.groomNotes?.[key] ? (
                      <div key={key} className="flex flex-col gap-1 rounded-xl bg-page px-3.5 py-3">
                        <span className="text-xs capitalize text-ink-muted">{key}</span>
                        <span className="text-sm font-medium">{activePet.groomNotes[key]}</span>
                      </div>
                    ) : null,
                  )}
                  {activePet.groomNotes.other && (
                    <div className="col-span-full flex flex-col gap-1 rounded-xl bg-page px-3.5 py-3">
                      <span className="text-xs text-ink-muted">Anything else</span>
                      <span className="whitespace-pre-line text-sm font-medium">{activePet.groomNotes.other}</span>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-sm text-ink-muted">
                  No groom notes yet —{' '}
                  <button
                    type="button"
                    className="font-medium text-accent"
                    onClick={() => {
                      setEditingPet(activePet)
                      setPetSection('notes')
                      setPetModalOpen(true)
                    }}
                  >
                    add some
                  </button>
                  .
                </p>
              )}
              {activePet.handlingFlags.length > 0 && (
                <div className="flex items-start gap-3 rounded-xl bg-warn-soft px-3.5 py-3 text-[13.5px] leading-relaxed text-warn-text">
                  <span aria-hidden="true">⚠</span>
                  <span>
                    <strong className="font-semibold">Handling:</strong>{' '}
                    {activePet.handlingFlags.join(' · ')}
                  </span>
                </div>
              )}
            </section>

            <section className="flex flex-col gap-3.5 rounded-[18px] border border-border bg-white px-5.5 pb-2.5 pt-4.5">
              <div className="flex items-center justify-between gap-3 max-sm:flex-col max-sm:items-start max-sm:gap-0.5">
                <h2 className="m-0 text-[15.5px] font-semibold tracking-tight">Visit history</h2>
                <span className="text-[12.5px] text-ink-muted">
                  {visitCount} {visitCount === 1 ? 'visit' : 'visits'}
                  {activePet.rebookEveryWeeks ? ` · usually every ${activePet.rebookEveryWeeks} weeks` : ''}
                  {lifetimeCents > 0 ? ` · ${formatCents(lifetimeCents)} lifetime` : ''}
                </span>
              </div>
              {appointments.length === 0 && <p className="pb-3 text-sm text-ink-muted">No visits yet.</p>}
              <div className="flex flex-col">
                {appointments.map((appt) => (
                  <Link
                    key={appt.id}
                    to="/calendar"
                    className="grid grid-cols-[76px_minmax(0,1fr)_70px_90px] items-center gap-3.5 max-sm:grid-cols-[52px_minmax(0,1fr)_auto_auto] max-sm:gap-2.5 border-t border-border-soft py-2.5 text-[13.5px] no-underline"
                  >
                    <span className="tabular-nums text-ink-dim">{formatDateTime(appt.startAt, timezone).split(' · ')[0]}</span>
                    <span className="truncate text-ink-dim">{appt.status === 'completed' ? 'Done' : statusLabel(appt)}</span>
                    <span className="text-right tabular-nums">{formatCents(appt.payment.subtotal)}</span>
                    <span className="text-right">
                      {!isOff(appt) && (
                        <span
                          className={`inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium ${
                            appt.payment.status === 'paid' ? 'bg-accent-soft text-accent-soft-text' : 'bg-danger-soft text-danger-text'
                          }`}
                        >
                          {appt.payment.status === 'paid' ? 'Paid' : 'Unpaid'}
                        </span>
                      )}
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          </div>

          <aside className="flex w-[352px] shrink-0 flex-col gap-3.5 max-lg:w-full">
            {nextVisit && (
              <section className="flex flex-col gap-2 rounded-[18px] bg-ink p-5 text-dark-text">
                <span className="text-[12.5px] text-dark-text/70">Next visit</span>
                <span className="font-serif text-[27px] leading-[1.1]">
                  {formatDateTime(nextVisit.startAt, timezone)}
                </span>
                <span className="text-[13px] text-dark-text/70">
                  {formatCents(nextVisit.payment.subtotal)} · {statusLabel(nextVisit)}
                </span>
              </section>
            )}

            <section className="flex flex-col gap-1.5 rounded-[18px] border border-border bg-white px-5 pb-2 pt-4.5">
              <div className="flex items-center justify-between gap-3 pb-2">
                <div className="flex items-center gap-2">
                  <h2 className="m-0 text-[15.5px] font-semibold tracking-tight">Vaccines</h2>
                  <HelpHint text="Track expiration dates so the Today dashboard can flag anyone due or overdue for a shot before their appointment." />
                </div>
                <button
                  type="button"
                  className="-my-2 text-[13px] font-medium text-accent max-lg:h-11 max-lg:px-3 max-lg:text-[15px]"
                  onClick={() => {
                    setEditingPet(activePet)
                    setPetSection('vaccines')
                    setPetModalOpen(true)
                  }}
                >
                  Edit
                </button>
              </div>
              {activePet.vaccines.length === 0 && <p className="pb-3 text-sm text-ink-muted">None on file.</p>}
              <div className="flex flex-col">
                {activePet.vaccines.map((v, i) => {
                  const status = vaccineStatus(v.expiresOn, timezone)
                  return (
                    <div key={i} className="flex items-center justify-between border-t border-border-soft py-2.5">
                      <div className="flex flex-col gap-px">
                        <span className="text-[13.5px] font-medium">{v.type}</span>
                        <span className="text-xs text-ink-muted">
                          {status === 'expired' ? 'Expired' : 'Valid to'} {formatDate(v.expiresOn, timezone)}
                        </span>
                      </div>
                      <span
                        className={`inline-flex h-6 items-center whitespace-nowrap rounded-full px-2.5 text-xs font-medium ${
                          status === 'ok'
                            ? 'bg-accent-soft text-accent-soft-text'
                            : status === 'expiring'
                              ? 'bg-warn-soft text-warn-text'
                              : 'bg-expired-soft text-expired-text'
                        }`}
                      >
                        {status === 'ok' ? 'Current' : status === 'expiring' ? 'Due soon' : 'Expired'}
                      </span>
                    </div>
                  )
                })}
              </div>
            </section>
          </aside>
        </div>
      )}

      <HouseholdFormModal
        bizId={bizId}
        open={editHouseholdOpen}
        onClose={() => setEditHouseholdOpen(false)}
        household={household}
      />
      {householdId && (
        <PetFormModal
          bizId={bizId}
          householdId={householdId}
          open={petModalOpen}
          onClose={() => setPetModalOpen(false)}
          pet={editingPet}
          ownerName={household.displayName}
          initialSection={petSection}
        />
      )}
    </div>
  )
}
