import { addDoc, deleteField, doc, serverTimestamp, updateDoc } from 'firebase/firestore'
import { type FormEvent, useState } from 'react'
import Button from '../../components/ui/Button'
import DemoSavedNotice from '../../components/ui/DemoSavedNotice'
import Modal, { CancelButton, ModalFooter } from '../../components/ui/Modal'
import { useBusiness } from '../../contexts/BusinessContext'
import { useDemoMode } from '../../contexts/DemoModeContext'
import { petsCol } from '../../firebase/firestore'
import { useChanged } from '../../hooks/useChanged'
import { simulateDemoSave } from '../../lib/demoSave'
import type { Pet } from '../../types/models'
import PetFields from './PetFields'
import { type PetSection, petDraftToFields, petProblem, toPetDraft } from './petDraft'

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
  const { business } = useBusiness()
  const timezone = business!.timezone
  const { isDemoReadOnly } = useDemoMode()
  const isEditing = Boolean(pet)
  const [draft, setDraft] = useState(() => toPetDraft(pet, initialSection))
  const [saving, setSaving] = useState(false)
  const [demoSaved, setDemoSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const changed = useChanged({ ...draft, section: null, ownFlag: draft.ownFlag ?? '' })

  async function save(another: boolean) {
    const problem = petProblem(draft)
    if (problem) {
      setDraft({ ...draft, section: problem.section })
      return setError(problem.message)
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
      const payload = petDraftToFields(draft)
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
    <Modal open={open} onClose={onClose} title={title} wide changed={changed} saving={saving}>
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          void save(false)
        }}
        className="space-y-4"
      >
        <p className="text-sm text-ink-muted">Only the name is required.</p>
        <PetFields value={draft} onChange={setDraft} timezone={timezone} label="Pet" />

        {demoSaved && <DemoSavedNotice />}
        {error && (
          <p role="alert" className="text-sm text-danger-text">
            {error}
          </p>
        )}

        <ModalFooter>
          <CancelButton />
          {!isEditing && (
            <Button type="button" variant="secondary" className="max-sm:flex-grow" disabled={saving} onClick={() => void save(true)}>
              Save and add another
            </Button>
          )}
          <Button type="submit" className="max-sm:flex-grow" loading={saving}>
            {isEditing ? 'Save changes' : 'Save pet'}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  )
}
