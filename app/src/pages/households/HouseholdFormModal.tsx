import { Timestamp, deleteField, doc, serverTimestamp, updateDoc } from 'firebase/firestore'
import { type FormEvent, useState } from 'react'
import Button from '../../components/ui/Button'
import DemoSavedNotice from '../../components/ui/DemoSavedNotice'
import Modal, { CancelButton, ModalFooter } from '../../components/ui/Modal'
import TextField from '../../components/ui/TextField'
import { useDemoMode } from '../../contexts/DemoModeContext'
import { householdsCol } from '../../firebase/firestore'
import { useChanged } from '../../hooks/useChanged'
import { simulateDemoSave } from '../../lib/demoSave'
import { normalizeUsPhoneE164 } from '../../lib/phone'
import type { Contact, Household } from '../../types/models'

interface DraftContact {
  name: string
  phone: string
  email: string
  smsConsent: boolean
  /** The saved contact this row came from, so its consent history stays with it. */
  existing?: Contact
}

function emptyContact(): DraftContact {
  return { name: '', phone: '', email: '', smsConsent: false }
}

function toDraftContacts(household?: Household | null): DraftContact[] {
  if (!household || household.contacts.length === 0) return [emptyContact()]
  return household.contacts.map((c) => ({
    name: c.name,
    phone: c.phoneE164,
    email: c.email ?? '',
    smsConsent: Boolean(c.smsConsentAt) && !c.smsOptOut,
    existing: c,
  }))
}

interface HouseholdFormModalProps {
  bizId: string
  open: boolean
  onClose: () => void
  /** The client being edited. New clients use NewClientModal. */
  household: Household
}

/** Edits a client. Mounts only while open, so it always starts from what's saved. */
export default function HouseholdFormModal(props: HouseholdFormModalProps) {
  if (!props.open) return null
  return <HouseholdForm key={props.household.id} {...props} />
}

function HouseholdForm({
  bizId,
  open,
  onClose,
  household,
}: HouseholdFormModalProps) {
  const { isDemoReadOnly } = useDemoMode()
  const [displayName, setDisplayName] = useState(household.displayName)
  const [notes, setNotes] = useState(household.notes ?? '')
  const [contacts, setContacts] = useState<DraftContact[]>(toDraftContacts(household))
  const [saving, setSaving] = useState(false)
  const [demoSaved, setDemoSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const changed = useChanged([displayName, notes, contacts])

  function resetAndClose() {
    setDisplayName('')
    setNotes('')
    setContacts([emptyContact()])
    setSaving(false)
    setDemoSaved(false)
    setError(null)
    onClose()
  }

  function updateContact(i: number, patch: Partial<DraftContact>) {
    setContacts((prev) => prev.map((c, idx) => (idx === i ? { ...c, ...patch } : c)))
  }

  function removeContact(i: number) {
    setContacts((prev) => prev.filter((_, idx) => idx !== i))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)

    const validContacts = contacts.filter((c) => c.name.trim() && c.phone.trim())
    if (validContacts.length === 0) {
      setError('Add at least one contact with a name and phone number.')
      return
    }

    setSaving(true)

    if (isDemoReadOnly) {
      setDemoSaved(true)
      simulateDemoSave(resetAndClose)
      return
    }

    try {
      const contactRecords: Contact[] = validContacts.map((c) => {
        const existing = c.existing
        const record: Contact = {
          name: c.name.trim(),
          phoneE164: normalizeUsPhoneE164(c.phone),
          email: c.email.trim() || undefined,
          smsOptOut: existing?.smsOptOut ?? false,
        }
        if (c.smsConsent) {
          record.smsConsentAt = existing?.smsConsentAt ?? Timestamp.now()
          record.smsConsentSource = existing?.smsConsentSource ?? 'form'
        }
        return record
      })

      await updateDoc(doc(householdsCol(bizId), household.id), {
        displayName: displayName.trim(),
        notes: notes.trim() || deleteField(),
        contacts: contactRecords,
        updatedAt: serverTimestamp(),
      })
      resetAndClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this client.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal open={open} onClose={resetAndClose} title="Edit client" wide changed={changed} saving={saving}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <TextField
          label="Client name"
          placeholder="e.g. Jamie Fox"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          required
        />

        <div className="space-y-2">
          <span className="text-sm font-medium text-ink">Contacts</span>
          {contacts.map((contact, i) => (
            <div key={i} className="rounded-xl border border-border p-3">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <TextField
                  label="Name"
                  value={contact.name}
                  onChange={(e) => updateContact(i, { name: e.target.value })}
                />
                <TextField
                  label="Phone"
                  type="tel"
                  placeholder="(555) 014-2231"
                  value={contact.phone}
                  onChange={(e) => updateContact(i, { phone: e.target.value })}
                />
                <TextField
                  label="Email (optional)"
                  type="email"
                  value={contact.email}
                  onChange={(e) => updateContact(i, { email: e.target.value })}
                />
              </div>
              <div className="mt-2 flex items-center justify-between">
                <label className="flex items-center gap-1.5 text-xs text-ink-dim">
                  <input
                    type="checkbox"
                    checked={contact.smsConsent}
                    onChange={(e) => updateContact(i, { smsConsent: e.target.checked })}
                    className="h-3.5 w-3.5 rounded border-border text-accent"
                  />
                  Agreed to receive text messages
                </label>
                {contacts.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeContact(i)}
                    className="text-xs text-danger-text hover:opacity-70"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          ))}
          <Button
            type="button"
            variant="secondary"
            onClick={() => setContacts((prev) => [...prev, emptyContact()])}
          >
            + Add another contact
          </Button>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="household-notes" className="text-sm font-medium text-ink">
            Notes (optional)
          </label>
          <textarea
            id="household-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            className="rounded-xl border border-border px-3 py-2 text-sm text-ink focus:border-accent"
          />
        </div>

        {demoSaved && <DemoSavedNotice />}
        {error && <p className="text-sm text-danger-text">{error}</p>}

        <ModalFooter>
          <CancelButton />
          <Button type="submit" className="max-sm:flex-grow" loading={saving}>
            Save changes
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  )
}
