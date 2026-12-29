import { Timestamp, doc, query, serverTimestamp, where, writeBatch } from 'firebase/firestore'
import { DateTime } from 'luxon'
import { type InputHTMLAttributes, type ReactNode, useEffect, useMemo, useState } from 'react'
import { useBusiness } from '../../contexts/BusinessContext'
import { useDemoMode } from '../../contexts/DemoModeContext'
import { db } from '../../firebase/config'
import { appointmentsCol, businessDoc, servicesCol } from '../../firebase/firestore'
import { useCollectionData } from '../../hooks/useCollectionData'
import { toBusinessDateTime } from '../../lib/datetime'
import { isDemoBusiness } from '../../lib/demoDates'
import { type ExportKind, exportData } from '../../lib/exportData'
import { centsToDollarsInput, dollarsToCents, formatCents } from '../../lib/money'
import { holdsItsTime } from '../../lib/scheduling'
import {
  type Business,
  type BusinessHoursDay,
  type Service,
  type WeekdayKey,
  WEEKDAY_LABELS,
  WEEKDAY_ORDER,
} from '../../types/models'

interface ServiceDraft {
  /** Missing until a new service is saved. */
  id?: string
  name: string
  durationMin: number
  price: number // cents
}

interface Draft {
  name: string
  email: string
  hours: Business['hours']
  services: ServiceDraft[]
}

const CARD = 'rounded-[18px] border border-border bg-white p-[18px]'
const INPUT = 'h-[46px] w-full rounded-xl border border-border bg-white px-3 text-base text-ink disabled:bg-page disabled:text-ink-muted'
const PRIMARY =
  'min-h-12 rounded-xl bg-accent px-[18px] text-base font-semibold text-white hover:bg-accent-dark disabled:bg-border disabled:text-ink-dim'
const SECONDARY = 'min-h-12 rounded-xl border border-border bg-white px-[18px] text-base font-semibold hover:bg-page disabled:opacity-50'

/** Changes not saved yet, kept while looking at another screen and coming back. */
let unsaved: { bizId: string; draft: Draft } | null = null

function keepUnsaved(next: typeof unsaved) {
  unsaved = next
  document.documentElement.toggleAttribute('data-unsaved', next !== null)
}

const closesTooEarly = (h: BusinessHoursDay) => h.isOpen && h.closesAt <= h.opensAt
const showPrice = (cents: number) => formatCents(cents).replace(/\.00$/, '')

export default function SettingsPage() {
  const { business } = useBusiness()
  const { isDemoReadOnly } = useDemoMode()
  const shop = business!
  const bizId = shop.id

  const { data: allServices, loading, error: loadError } = useCollectionData(useMemo(() => servicesCol(bizId), [bizId]))
  const { data: upcoming } = useCollectionData(
    useMemo(() => query(appointmentsCol(bizId), where('startAt', '>=', Timestamp.now())), [bizId]),
  )

  const saved: Draft = {
    name: shop.name,
    email: shop.email,
    hours: shop.hours,
    services: allServices
      .filter((s) => !s.removed)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(({ id, name, durationMin, price }) => ({ id, name, durationMin, price })),
  }
  const [draft, setDraft] = useState<Draft | null>(unsaved?.bizId === bizId ? unsaved.draft : null)
  const [editing, setEditing] = useState<number | 'new' | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const now = draft ?? saved
  const problem = !now.name.trim()
    ? 'Your shop needs a name'
    : !now.email.trim()
      ? 'Your shop needs an email'
      : WEEKDAY_ORDER.some((d) => closesTooEarly(now.hours[d]))
        ? 'Fix the red note first'
        : null

  function change(patch: Partial<Draft>) {
    const next = { ...now, ...patch }
    const changed =
      next.name !== saved.name ||
      next.email !== saved.email ||
      WEEKDAY_ORDER.some((d) => (['isOpen', 'opensAt', 'closesAt'] as const).some((k) => next.hours[d][k] !== saved.hours[d][k])) ||
      JSON.stringify(next.services) !== JSON.stringify(saved.services)
    setDraft(changed ? next : null)
    keepUnsaved(changed ? { bizId, draft: next } : null)
    setMessage(null)
    setError(null)
  }

  const changeDay = (day: WeekdayKey, patch: Partial<BusinessHoursDay>) =>
    change({ hours: { ...now.hours, [day]: { ...now.hours[day], ...patch } } })

  function startOver(done: string | null) {
    setDraft(null)
    keepUnsaved(null)
    setEditing(null)
    setMessage(done)
    setError(null)
  }

  // Leaving the app altogether would lose changes, so the browser asks first.
  useEffect(() => {
    if (!draft) return
    const ask = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [draft])

  async function save() {
    if (!draft) return
    if (isDemoReadOnly) return startOver('This is the demo, so nothing was changed.')
    setSaving(true)
    setError(null)
    try {
      const batch = writeBatch(db)
      batch.update(businessDoc(bizId), {
        name: draft.name.trim(),
        email: draft.email.trim(),
        hours: draft.hours,
        updatedAt: serverTimestamp(),
      })
      for (const { id, name, durationMin, price } of draft.services) {
        if (id) {
          batch.update(doc(servicesCol(bizId), id), { name, durationMin, price })
        } else {
          const ref = doc(servicesCol(bizId))
          batch.set(ref, { id: ref.id, name, durationMin, price, isAddOn: false, createdAt: serverTimestamp() })
        }
      }
      for (const { id } of saved.services) {
        // Kept, only hidden, so past visits still say what was done.
        if (!draft.services.some((s) => s.id === id)) batch.update(doc(servicesCol(bizId), id!), { removed: true })
      }
      await batch.commit()
      startOver('✓ Saved')
    } catch {
      setError('That didn’t save. Check your internet and try again.')
    } finally {
      setSaving(false)
    }
  }

  function finishService(service: ServiceDraft | null) {
    if (typeof editing === 'number') {
      change({ services: now.services.flatMap((s, i) => (i !== editing ? [s] : service ? [{ ...service, id: s.id }] : [])) })
    } else if (service) {
      change({ services: [...now.services, service] })
    }
    setEditing(null)
  }

  const bookedOn = (day: WeekdayKey) =>
    upcoming.filter(
      (a) => holdsItsTime(a) && WEEKDAY_ORDER[toBusinessDateTime(a.startAt, shop.timezone).weekday - 1] === day,
    ).length

  return (
    <div className="max-w-4xl">
      <h1 className="mb-5 font-serif text-[46px] font-normal leading-none tracking-tight max-lg:text-[38px]">Settings</h1>

      <div className="grid items-start gap-[18px] lg:grid-cols-2">
        <div className="grid min-w-0 gap-[18px]">
          <Card title="Your shop">
            <Field label="Shop name" value={now.name} onChange={(e) => change({ name: e.target.value })} />
            <Field
              label="Email"
              type="email"
              value={now.email}
              // The demo is recognized by this email, so it has to stay.
              disabled={isDemoBusiness(shop)}
              onChange={(e) => change({ email: e.target.value })}
            />
            <p className="mt-1.5 text-sm text-ink-muted">You’ll still sign in the same way.</p>
          </Card>

          <Card title="Services and prices" hint="Visits already booked keep their old price.">
            {loadError && <p className="text-sm text-danger-text">{loadError}</p>}
            {loading && <p className="text-ink-muted">Loading…</p>}
            {now.services.map((service, i) =>
              editing === i ? (
                <ServiceForm
                  key={i}
                  service={service}
                  onDone={finishService}
                  onCancel={() => setEditing(null)}
                  onRemove={now.services.length > 1 ? () => finishService(null) : undefined}
                />
              ) : (
                <button
                  key={i}
                  type="button"
                  onClick={() => setEditing(i)}
                  className="flex min-h-[62px] w-full items-center gap-3 border-b border-border-soft py-2 text-left hover:bg-page"
                >
                  <span className="min-w-0 flex-grow break-words">
                    <span className="block text-base font-semibold">{service.name}</span>
                    <span className="text-sm text-ink-muted">{service.durationMin} min</span>
                  </span>
                  <span className="text-lg font-semibold tabular-nums">{showPrice(service.price)}</span>
                  <span className="font-semibold text-accent">Edit</span>
                </button>
              ),
            )}
            {editing === 'new' ? (
              <ServiceForm onDone={finishService} onCancel={() => setEditing(null)} />
            ) : (
              !loading && (
                <button
                  type="button"
                  onClick={() => setEditing('new')}
                  className="mt-3 min-h-[50px] w-full rounded-xl border border-dashed border-ink-muted text-base font-semibold text-accent"
                >
                  + Add a service
                </button>
              )
            )}
          </Card>
        </div>

        <div className="grid min-w-0 gap-[18px]">
          <Card title="Opening hours" hint="New bookings only offer times when you’re open.">
            {WEEKDAY_ORDER.map((day) => {
              const hours = now.hours[day]
              const label = WEEKDAY_LABELS[day]
              const booked = !hours.isOpen && saved.hours[day].isOpen ? bookedOn(day) : 0
              return (
                <div key={day} className="border-b border-border-soft py-2.5 last:border-b-0">
                  <div className="flex min-h-11 items-center gap-3">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={hours.isOpen}
                      aria-label={`${label} open`}
                      onClick={() => changeDay(day, { isOpen: !hours.isOpen })}
                      className="flex h-11 w-12 shrink-0 items-center"
                    >
                      <span className={`flex h-7 w-12 items-center rounded-full p-[3px] ${hours.isOpen ? 'bg-accent' : 'bg-[#8C8475]'}`}>
                        <span className={`h-[22px] w-[22px] rounded-full bg-white transition-transform ${hours.isOpen ? 'translate-x-5' : ''}`} />
                      </span>
                    </button>
                    <span className="flex-grow text-base font-medium">{label}</span>
                    {!hours.isOpen && <span className="text-ink-muted">Closed</span>}
                  </div>
                  {hours.isOpen && (
                    <div className="mt-1 flex items-center gap-2">
                      <TimeSelect label={`${label} opens`} value={hours.opensAt} onChange={(opensAt) => changeDay(day, { opensAt })} />
                      to
                      <TimeSelect label={`${label} closes`} value={hours.closesAt} onChange={(closesAt) => changeDay(day, { closesAt })} />
                    </div>
                  )}
                  {closesTooEarly(hours) && (
                    <p className="mt-2 rounded-xl bg-expired-soft px-3 py-2.5 text-[15px] text-expired-text">
                      Closing time has to be after opening time.
                    </p>
                  )}
                  {booked > 0 && (
                    <p className="mt-2 rounded-xl bg-warn-soft px-3 py-2.5 text-[15px] text-warn-text">
                      You have {booked} {booked === 1 ? 'visit' : 'visits'} booked on {label}s. {booked === 1 ? 'It' : 'They'}’ll stay on
                      the calendar until you move or cancel {booked === 1 ? 'it' : 'them'}.
                    </p>
                  )}
                </div>
              )
            })}
          </Card>
          <DownloadCard business={shop} />
        </div>
      </div>

      {(draft || message || error) && (
        <div className="sticky -bottom-8 z-10 -mx-10 -mb-8 mt-6 flex flex-wrap items-center gap-2.5 border-t border-border bg-white px-10 py-3 max-lg:-bottom-7 max-lg:-mb-7 max-lg:-mx-4 max-lg:px-4">
          <span role="status" className={`min-w-0 flex-grow basis-24 text-base font-medium ${error ? 'text-danger-text' : ''}`}>
            {error ?? message ?? problem ?? 'You have changes'}
          </span>
          {draft && (
            <>
              <button type="button" disabled={saving} onClick={() => startOver(null)} className={SECONDARY}>
                Undo
              </button>
              <button type="button" disabled={saving || Boolean(problem) || editing !== null} onClick={() => void save()} className={PRIMARY}>
                {saving ? 'Saving…' : 'Save changes'}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}

function Card({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className={CARD}>
      <h2 className="m-0 text-lg font-semibold">{title}</h2>
      {hint && <p className="mb-2 mt-0.5 text-[15px] text-ink-muted">{hint}</p>}
      {children}
    </section>
  )
}

function Field({ label, ...input }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="mt-2.5 block min-w-0 text-[14.5px] text-ink-dim">
      {label}
      <input autoComplete="off" className={`mt-1 ${INPUT}`} {...input} />
    </label>
  )
}

const HALF_HOURS = Array.from({ length: 35 }, (_, i) => {
  const minutes = 300 + i * 30 // 5:00 AM to 10:00 PM
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
})

function TimeSelect({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  // A shop may have set an in-between time when it signed up.
  const times = HALF_HOURS.includes(value) ? HALF_HOURS : [...HALF_HOURS, value].sort()
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={`min-w-0 flex-1 ${INPUT}`}>
      {times.map((t) => (
        <option key={t} value={t}>
          {DateTime.fromFormat(t, 'HH:mm').toFormat('h:mm a')}
        </option>
      ))}
    </select>
  )
}

interface ServiceFormProps {
  service?: Pick<Service, 'name' | 'durationMin' | 'price'>
  onDone: (service: ServiceDraft) => void
  onCancel: () => void
  onRemove?: () => void
}

function ServiceForm({ service, onDone, onCancel, onRemove }: ServiceFormProps) {
  const [name, setName] = useState(service?.name ?? '')
  const [minutes, setMinutes] = useState(String(service?.durationMin ?? 30))
  const [price, setPrice] = useState(service ? centsToDollarsInput(service.price).replace(/\.00$/, '') : '')
  const ready = Boolean(name.trim()) && Number.isInteger(Number(minutes)) && Number(minutes) > 0 && price !== '' && Number(price) >= 0

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (ready) onDone({ name: name.trim(), durationMin: Number(minutes), price: dollarsToCents(price) })
      }}
      className="my-2 rounded-[14px] bg-page px-3.5 pb-3.5 pt-1"
    >
      <Field label="Service" value={name} autoFocus onChange={(e) => setName(e.target.value)} />
      <div className="grid grid-cols-2 gap-2.5">
        <Field label="Minutes" type="number" inputMode="numeric" min={1} step="any" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
        <Field label="Price ($)" type="number" inputMode="decimal" min={0} step="any" value={price} onChange={(e) => setPrice(e.target.value)} />
      </div>
      <div className="mt-3.5 flex flex-wrap gap-2.5">
        <button type="submit" disabled={!ready} className={PRIMARY}>
          {service ? 'Done' : 'Add service'}
        </button>
        <button type="button" onClick={onCancel} className={SECONDARY}>
          Cancel
        </button>
        {onRemove && (
          <button type="button" onClick={onRemove} className="ml-auto min-h-12 px-1.5 text-base font-semibold text-expired-text">
            Remove
          </button>
        )}
      </div>
    </form>
  )
}

function DownloadCard({ business }: { business: Business }) {
  const [busy, setBusy] = useState<ExportKind | null>(null)
  const [note, setNote] = useState<string | null>(null)

  async function download(kind: ExportKind) {
    setBusy(kind)
    setNote(null)
    try {
      if (!(await exportData(business, kind))) setNote(kind === 'clients' ? 'You have no clients yet.' : 'You have no visits yet.')
    } catch {
      setNote('That didn’t work. Check your internet and try again.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <Card title="Download your data" hint="Spreadsheets you can open in Excel or Google Sheets. They’re yours to keep.">
      <div className="mt-3 grid gap-2.5">
        <button type="button" disabled={busy !== null} onClick={() => void download('clients')} className={SECONDARY}>
          {busy === 'clients' ? 'Getting it ready…' : 'Clients and pets'}
        </button>
        <button type="button" disabled={busy !== null} onClick={() => void download('visits')} className={SECONDARY}>
          {busy === 'visits' ? 'Getting it ready…' : 'Visits and payments'}
        </button>
      </div>
      {note && (
        <p role="status" className="mt-2.5 text-[15px] text-ink-dim">
          {note}
        </p>
      )}
    </Card>
  )
}
