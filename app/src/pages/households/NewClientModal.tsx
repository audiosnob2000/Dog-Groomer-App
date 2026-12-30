import { doc, serverTimestamp, Timestamp, writeBatch } from 'firebase/firestore'
import { type FormEvent, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Button from '../../components/ui/Button'
import DemoSavedNotice from '../../components/ui/DemoSavedNotice'
import Modal, { CancelButton, ModalFooter } from '../../components/ui/Modal'
import TextField from '../../components/ui/TextField'
import { useBusiness } from '../../contexts/BusinessContext'
import { useDemoMode } from '../../contexts/DemoModeContext'
import { db } from '../../firebase/config'
import { householdsCol, petsCol } from '../../firebase/firestore'
import { useChanged } from '../../hooks/useChanged'
import { simulateDemoSave } from '../../lib/demoSave'
import { normalizeUsPhoneE164 } from '../../lib/phone'
import type { Contact } from '../../types/models'
import PetFields from './PetFields'
import { isBlankPet, petDraftToFields, petProblem, toPetDraft } from './petDraft'

interface NewClientModalProps {
  bizId: string
  open: boolean
  onClose: () => void
}

/** Owner and pets on one short form. Mounts only while open, so it always starts blank. */
export default function NewClientModal(props: NewClientModalProps) {
  if (!props.open) return null
  return <NewClientForm {...props} />
}

function NewClientForm({ bizId, open, onClose }: NewClientModalProps) {
  const { business } = useBusiness()
  const timezone = business!.timezone
  const { isDemoReadOnly } = useDemoMode()
  const navigate = useNavigate()
  const [owner, setOwner] = useState('')
  const [phone, setPhone] = useState('')
  const [textsOk, setTextsOk] = useState(false)
  const [email, setEmail] = useState<string | null>(null) // null = field not shown
  const [second, setSecond] = useState<{ name: string; phone: string } | null>(null)
  const [pets, setPets] = useState(() => [toPetDraft()])
  const [saving, setSaving] = useState(false)
  const [demoSaved, setDemoSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const changed = useChanged([
    owner,
    phone,
    textsOk,
    email ?? '',
    second?.name ?? '',
    second?.phone ?? '',
    pets.filter((p) => !isBlankPet(p)).map((p) => ({ ...p, section: null })),
  ])

  async function save(thenBook: boolean) {
    setError(null)
    if (!owner.trim() || !phone.trim()) return setError('Add the owner’s name and phone number to save.')
    if (second && Boolean(second.name.trim()) !== Boolean(second.phone.trim())) {
      return setError('Add both a name and a phone number for the second person, or leave both blank.')
    }
    // A pet box nobody touched is skipped; one with anything in it has to be complete.
    const namedPets = pets.filter((p) => !isBlankPet(p))
    for (const pet of namedPets) {
      const problem = petProblem(pet)
      if (!problem) continue
      setPets(pets.map((p) => (p === pet ? { ...p, section: problem.section } : p)))
      const which = pets.length > 1 ? `Pet ${pets.indexOf(pet) + 1}: ` : ''
      return setError(which + problem.message)
    }
    if (thenBook && namedPets.length === 0) return setError('Add a pet’s name to book a visit.')

    setSaving(true)
    if (isDemoReadOnly) {
      setDemoSaved(true)
      simulateDemoSave(onClose)
      return
    }

    try {
      const owners: Contact[] = [{ name: owner.trim(), phoneE164: normalizeUsPhoneE164(phone), smsOptOut: false }]
      if (email?.trim()) owners[0].email = email.trim()
      if (textsOk) {
        owners[0].smsConsentAt = Timestamp.now()
        owners[0].smsConsentSource = 'form'
      }
      // The checkbox is about the owner, so a second person gets no consent recorded.
      if (second?.name.trim()) {
        owners.push({ name: second.name.trim(), phoneE164: normalizeUsPhoneE164(second.phone), smsOptOut: false })
      }

      // One batch: the client and their pets are saved together or not at all.
      const batch = writeBatch(db)
      const clientRef = doc(householdsCol(bizId))
      batch.set(clientRef, {
        id: clientRef.id,
        displayName: owner.trim(),
        balanceCents: 0,
        contacts: owners,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
      const petIds = namedPets.map((pet) => {
        const petRef = doc(petsCol(bizId))
        batch.set(petRef, {
          id: petRef.id,
          householdId: clientRef.id,
          ...petDraftToFields(pet),
          photoUrls: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
        return petRef.id
      })
      await batch.commit()
      onClose()
      if (thenBook) navigate('/calendar', { state: { book: { householdId: clientRef.id, petIds } } })
      else navigate(`/households/${clientRef.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this client.')
      setSaving(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="New client" wide changed={changed} saving={saving}>
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          void save(false)
        }}
        className="space-y-5"
      >
        <p className="text-sm text-ink-muted">A name and phone number are enough. The rest can wait.</p>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-ink">Owner</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextField label="Name" placeholder="First and last name" value={owner} onChange={(e) => setOwner(e.target.value)} />
            <TextField label="Mobile phone" type="tel" placeholder="(555) 555-5555" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <label className="flex min-h-11 items-center gap-2.5 text-sm text-ink">
            <input type="checkbox" checked={textsOk} onChange={(e) => setTextsOk(e.target.checked)} className="h-5 w-5" />
            They said it’s OK to text them
          </label>
          {email !== null && (
            <TextField label="Email" type="email" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          )}
          {second && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TextField label="Second person’s name" value={second.name} onChange={(e) => setSecond({ ...second, name: e.target.value })} />
              <TextField label="Their phone" type="tel" value={second.phone} onChange={(e) => setSecond({ ...second, phone: e.target.value })} />
            </div>
          )}
          <div className="flex gap-2">
            {email === null && (
              <Button type="button" variant="secondary" onClick={() => setEmail('')}>
                + Email
              </Button>
            )}
            {!second && (
              <Button type="button" variant="secondary" onClick={() => setSecond({ name: '', phone: '' })}>
                + Second person
              </Button>
            )}
          </div>
        </section>

        <section className="space-y-3 border-t border-border-soft pt-4">
          <h3 className="text-sm font-semibold text-ink">Pets</h3>
          {pets.map((pet, i) => (
            <PetFields
              key={i}
              value={pet}
              onChange={(next) => setPets((prev) => prev.map((p, at) => (at === i ? next : p)))}
              timezone={timezone}
              label={`Pet ${i + 1}`}
            />
          ))}
          <Button type="button" variant="secondary" onClick={() => setPets((prev) => [...prev, toPetDraft()])}>
            + Another pet
          </Button>
        </section>

        {demoSaved && <DemoSavedNotice />}
        {error && (
          <p role="alert" className="text-sm text-danger-text">
            {error}
          </p>
        )}

        <ModalFooter>
          <CancelButton />
          <Button type="button" variant="secondary" className="max-sm:flex-grow" disabled={saving} onClick={() => void save(true)}>
            Save and book a visit
          </Button>
          <Button type="submit" className="max-sm:flex-grow" loading={saving}>
            Save client
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  )
}
