import { Timestamp, addDoc, deleteField, doc, serverTimestamp, updateDoc } from 'firebase/firestore'
import { DateTime } from 'luxon'
import { type FormEvent, type ReactNode, useState } from 'react'
import Button from '../../components/ui/Button'
import DemoSavedNotice from '../../components/ui/DemoSavedNotice'
import Modal from '../../components/ui/Modal'
import TextField from '../../components/ui/TextField'
import { useDemoMode } from '../../contexts/DemoModeContext'
import { petsCol } from '../../firebase/firestore'
import { simulateDemoSave } from '../../lib/demoSave'
import type { Pet, Vaccine } from '../../types/models'

const COMMON_FLAGS = ['Muzzle for nails', 'May bite', 'Nervous', 'Hates the dryer', 'Senior', 'Sore ears', 'Skin allergies']
const COMMON_VACCINES = ['Rabies', 'Bordetella', 'DHPP']
const REBOOK_WEEKS = [4, 6, 8, 12]
const SEX_LABELS: Record<NonNullable<Pet['sex']>, string> = { male: 'Male', female: 'Female', unknown: 'Unknown' }

export type PetSection = 'notes' | 'vaccines' | 'rebook' | 'sex'

interface DraftVaccine {
  type: string
  expiresOn: string // yyyy-mm-dd
  custom: boolean // the name is typed in, not picked from the buttons
}

function toDraftVaccines(pet?: Pet | null): DraftVaccine[] {
  if (!pet) return []
  return pet.vaccines.map((v) => ({
    type: v.type,
    expiresOn: DateTime.fromJSDate(v.expiresOn.toDate()).toFormat('yyyy-MM-dd'),
    custom: false,
  }))
}

interface PetFormModalProps {
  bizId: string
  householdId: string
  ownerName?: string
  open: boolean
  onClose: () => void
  pet?: Pet | null
  /** Which tucked-away section starts open. */
  initialSection?: PetSection | null
}

/** Mounts the form only while open, so it always starts from the pet being edited (or blank). */
export default function PetFormModal(props: PetFormModalProps) {
  const [round, setRound] = useState(0) // "Save and add another" starts a fresh form
  if (!props.open) return null
  return <PetForm key={`${props.pet?.id ?? 'new'}-${round}`} {...props} onAnother={() => setRound((n) => n + 1)} />
}

function chipClass(on: boolean, warn = false) {
  const selected = warn ? 'border-warn-text bg-warn-soft text-warn-text' : 'border-accent bg-accent text-white'
  return `min-h-11 rounded-full border px-4 text-sm font-medium ${on ? selected : 'border-border bg-white text-ink'}`
}

function Section(props: { title: string; summary: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <div className="border-t border-border-soft">
      <button type="button" aria-expanded={props.open} onClick={props.onToggle} className="flex min-h-14 w-full items-center gap-3 text-left">
        <span className="text-sm font-semibold text-ink">{props.title}</span>
        <span className="min-w-0 flex-grow truncate text-right text-sm text-ink-muted">{props.summary}</span>
        <span aria-hidden="true" className="text-ink-muted">
          {props.open ? '▴' : '▾'}
        </span>
      </button>
      {props.open && <div className="space-y-3 pb-4">{props.children}</div>}
    </div>
  )
}

function PetForm({
  bizId,
  householdId,
  ownerName,
  open,
  onClose,
  pet,
  initialSection = null,
  onAnother,
}: PetFormModalProps & { onAnother: () => void }) {
  const { isDemoReadOnly } = useDemoMode()
  const isEditing = Boolean(pet)
  const [name, setName] = useState(pet?.name ?? '')
  const [breed, setBreed] = useState(pet?.breed ?? '')
  const [weightLb, setWeightLb] = useState(pet?.weightLb?.toString() ?? '')
  const [sex, setSex] = useState<NonNullable<Pet['sex']>>(pet?.sex ?? 'unknown')
  const [rebookWeeks, setRebookWeeks] = useState(pet ? (pet.rebookEveryWeeks ?? 0) : 6) // 0 = no schedule
  const [notes, setNotes] = useState({
    body: pet?.groomNotes?.body ?? '',
    face: pet?.groomNotes?.face ?? '',
    ears: pet?.groomNotes?.ears ?? '',
    finish: pet?.groomNotes?.finish ?? '',
  })
  const [flags, setFlags] = useState<string[]>(pet?.handlingFlags ?? [])
  const [ownFlag, setOwnFlag] = useState<string | null>(null) // null = box not shown
  const [vaccines, setVaccines] = useState<DraftVaccine[]>(toDraftVaccines(pet))
  const [section, setSection] = useState<PetSection | null>(initialSection)
  const [saving, setSaving] = useState(false)
  const [demoSaved, setDemoSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const toggle = (s: PetSection) => () => setSection((current) => (current === s ? null : s))
  const flagChoices = [...COMMON_FLAGS, ...flags.filter((f) => !COMMON_FLAGS.includes(f))]
  const rebookChoices = [...new Set([...REBOOK_WEEKS, ...(rebookWeeks ? [rebookWeeks] : [])])].sort((a, b) => a - b)
  const hasVaccine = (type: string) => vaccines.some((v) => v.type.toLowerCase() === type.toLowerCase())

  function toggleFlag(flag: string) {
    setFlags((prev) => (prev.includes(flag) ? prev.filter((f) => f !== flag) : [...prev, flag]))
  }

  function addOwnFlag() {
    const flag = ownFlag?.trim()
    if (flag && !flags.includes(flag)) setFlags([...flags, flag])
    setOwnFlag(null)
  }

  function toggleVaccine(type: string) {
    setVaccines((prev) =>
      hasVaccine(type)
        ? prev.filter((v) => v.type.toLowerCase() !== type.toLowerCase())
        : [...prev, { type, expiresOn: '', custom: false }],
    )
  }

  function updateVaccine(i: number, patch: Partial<DraftVaccine>) {
    setVaccines((prev) => prev.map((v, n) => (n === i ? { ...v, ...patch } : v)))
  }

  async function save(another: boolean) {
    if (!name.trim()) return setError('Give this pet a name.')
    // Never drop a vaccine quietly: ask for whatever is missing.
    const unfinished = vaccines.find((v) => Boolean(v.type.trim()) !== Boolean(v.expiresOn))
    if (unfinished) {
      setSection('vaccines')
      return setError(
        unfinished.type.trim()
          ? `Add the date ${unfinished.type.trim()} is good until, or remove it.`
          : 'Name the vaccine that goes with that date, or remove it.',
      )
    }
    setSaving(true)
    setError(null)
    const done = another ? onAnother : onClose

    if (isDemoReadOnly) {
      setDemoSaved(true)
      simulateDemoSave(done)
      return
    }

    try {
      const vaccineRecords: Vaccine[] = vaccines
        .filter((v) => v.type.trim() && v.expiresOn)
        .map((v) => ({
          type: v.type.trim(),
          expiresOn: Timestamp.fromDate(new Date(`${v.expiresOn}T00:00:00`)),
        }))
      const pendingFlag = ownFlag?.trim()

      const payload = {
        name: name.trim(),
        breed: breed.trim() || undefined,
        sex,
        weightLb: weightLb ? Number(weightLb) : undefined,
        rebookEveryWeeks: rebookWeeks || undefined,
        groomNotes: {
          body: notes.body.trim() || undefined,
          face: notes.face.trim() || undefined,
          ears: notes.ears.trim() || undefined,
          finish: notes.finish.trim() || undefined,
        },
        handlingFlags: pendingFlag && !flags.includes(pendingFlag) ? [...flags, pendingFlag] : flags,
        vaccines: vaccineRecords,
      }

      if (pet) {
        await updateDoc(doc(petsCol(bizId), pet.id), {
          ...payload,
          // A field left blank on an edit has to be removed, or the old value stays.
          breed: payload.breed ?? deleteField(),
          weightLb: payload.weightLb ?? deleteField(),
          rebookEveryWeeks: payload.rebookEveryWeeks ?? deleteField(),
          updatedAt: serverTimestamp(),
        })
      } else {
        await addDoc(petsCol(bizId), {
          id: '',
          householdId,
          photoUrls: [],
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      }
      done()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this pet.')
      setSaving(false)
    }
  }

  const title = isEditing ? `Edit ${pet?.name}` : ownerName ? `Add a pet for ${ownerName}` : 'Add a pet'

  return (
    <Modal open={open} onClose={onClose} title={title} wide>
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          void save(false)
        }}
        className="space-y-4"
      >
        <p className="text-sm text-ink-muted">Only the name is required.</p>
        <TextField label="Pet’s name" placeholder="e.g. Pepper" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="grid grid-cols-[minmax(0,1fr)_110px] gap-3">
          <TextField label="Breed" value={breed} onChange={(e) => setBreed(e.target.value)} />
          <TextField label="Weight (lb)" type="number" min={0} step="any" value={weightLb} onChange={(e) => setWeightLb(e.target.value)} />
        </div>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-ink">Handle with care</h3>
          <p className="text-sm text-ink-muted">Tap anything that applies.</p>
          <div className="flex flex-wrap gap-2">
            {flagChoices.map((flag) => (
              <button key={flag} type="button" aria-pressed={flags.includes(flag)} onClick={() => toggleFlag(flag)} className={chipClass(flags.includes(flag), true)}>
                {flag}
              </button>
            ))}
            {ownFlag === null && (
              <button type="button" onClick={() => setOwnFlag('')} className={chipClass(false)}>
                + Your own
              </button>
            )}
          </div>
          {ownFlag !== null && (
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <TextField
                  label="Your own warning"
                  autoFocus
                  value={ownFlag}
                  onChange={(e) => setOwnFlag(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return
                    e.preventDefault()
                    addOwnFlag()
                  }}
                />
              </div>
              <Button type="button" variant="secondary" onClick={addOwnFlag}>
                Add
              </Button>
            </div>
          )}
        </section>

        <div>
          <Section
            title="Groom notes"
            summary={Object.values(notes).filter((n) => n.trim()).join(', ') || 'Blade, face, ears, finish'}
            open={section === 'notes'}
            onToggle={toggle('notes')}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(['body', 'face', 'ears', 'finish'] as const).map((key) => (
                <TextField
                  key={key}
                  label={key[0].toUpperCase() + key.slice(1)}
                  value={notes[key]}
                  onChange={(e) => setNotes({ ...notes, [key]: e.target.value })}
                />
              ))}
            </div>
          </Section>

          <Section
            title="Vaccines"
            summary={vaccines.map((v) => v.type).filter(Boolean).join(', ') || 'None added yet'}
            open={section === 'vaccines'}
            onToggle={toggle('vaccines')}
          >
            <p className="text-sm text-ink-muted">Tap a vaccine, then put in the date it runs out.</p>
            <div className="flex flex-wrap gap-2">
              {COMMON_VACCINES.map((type) => (
                <button key={type} type="button" aria-pressed={hasVaccine(type)} onClick={() => toggleVaccine(type)} className={chipClass(hasVaccine(type))}>
                  {type}
                </button>
              ))}
              <button type="button" onClick={() => setVaccines((prev) => [...prev, { type: '', expiresOn: '', custom: true }])} className={chipClass(false)}>
                + Other vaccine
              </button>
            </div>
            {vaccines.map((v, i) => (
              <div key={i} className="flex items-end gap-2">
                {v.custom ? (
                  <div className="flex-1">
                    <TextField label="Vaccine name" value={v.type} onChange={(e) => updateVaccine(i, { type: e.target.value })} />
                  </div>
                ) : (
                  <span className="flex h-11 flex-1 items-center text-sm font-medium text-ink">{v.type}</span>
                )}
                <div className="flex-1">
                  <TextField
                    label={`${v.type.trim() || 'Vaccine'} good until`}
                    type="date"
                    value={v.expiresOn}
                    onChange={(e) => updateVaccine(i, { expiresOn: e.target.value })}
                  />
                </div>
                <button
                  type="button"
                  aria-label={`Remove ${v.type.trim() || 'vaccine'}`}
                  onClick={() => setVaccines((prev) => prev.filter((_, n) => n !== i))}
                  className="h-11 w-11 text-ink-muted hover:text-danger-text"
                >
                  ✕
                </button>
              </div>
            ))}
          </Section>

          <Section
            title="Comes back every"
            summary={rebookWeeks ? `${rebookWeeks} weeks` : 'No schedule'}
            open={section === 'rebook'}
            onToggle={toggle('rebook')}
          >
            <div className="flex flex-wrap gap-2">
              {[...rebookChoices, 0].map((weeks) => (
                <button key={weeks} type="button" aria-pressed={rebookWeeks === weeks} onClick={() => setRebookWeeks(weeks)} className={chipClass(rebookWeeks === weeks)}>
                  {weeks ? `${weeks} weeks` : 'No schedule'}
                </button>
              ))}
            </div>
          </Section>

          <Section title="Sex" summary={SEX_LABELS[sex]} open={section === 'sex'} onToggle={toggle('sex')}>
            <div className="flex flex-wrap gap-2">
              {(['female', 'male', 'unknown'] as const).map((value) => (
                <button key={value} type="button" aria-pressed={sex === value} onClick={() => setSex(value)} className={chipClass(sex === value)}>
                  {SEX_LABELS[value]}
                </button>
              ))}
            </div>
          </Section>
        </div>

        {demoSaved && <DemoSavedNotice />}
        {error && (
          <p role="alert" className="text-sm text-danger-text">
            {error}
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          {!isEditing && (
            <Button type="button" variant="secondary" disabled={saving} onClick={() => void save(true)}>
              Save and add another
            </Button>
          )}
          <Button type="submit" loading={saving}>
            {isEditing ? 'Save changes' : 'Save pet'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
