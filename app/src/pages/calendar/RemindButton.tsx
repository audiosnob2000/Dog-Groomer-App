import { useState } from 'react'
import { useBusiness } from '../../contexts/BusinessContext'
import { formatPhoneForDisplay } from '../../lib/phone'
import { callLink, canOpenTexts, reminderText, textLink, whoToRemind } from '../../lib/reminders'
import type { Appointment, Contact } from '../../types/models'

interface RemindButtonProps {
  visit: Appointment
  contacts: Contact[]
  petNames: string
  className: string
  /** Adds "reminder" to the button, where there's room. */
  long?: boolean
  onReminded: (by: 'text' | 'call') => void
}

/** Opens the shop's own messages app with the reminder written, or calls someone who hasn't agreed to texts. */
export default function RemindButton({ visit, contacts, petNames, className, long = false, onReminded }: RemindButtonProps) {
  const { business } = useBusiness()
  const [copied, setCopied] = useState<boolean | null>(null)
  const who = whoToRemind(contacts)
  if (!who) return <span className="text-sm text-ink-muted">No phone number</span>

  const { contact, canText } = who
  const again = visit.remindedAt ? ' again' : ''
  const name = `${contact.name || petNames}`
  const style = `inline-flex items-center justify-center whitespace-nowrap font-semibold no-underline ${className}`

  if (!canText) {
    return (
      <a
        href={callLink(contact.phoneE164)}
        aria-label={`Call ${name}${again}`}
        title={formatPhoneForDisplay(contact.phoneE164)}
        onClick={() => onReminded('call')}
        className={style}
      >
        Call{again}
      </a>
    )
  }

  const message = reminderText(visit, contact, petNames, business!.name, business!.timezone)
  if (canOpenTexts()) {
    return (
      <a href={textLink(contact.phoneE164, message)} aria-label={`Text ${name}${again}`} onClick={() => onReminded('text')} className={style}>
        Text{long ? ' reminder' : ''}{again}
      </a>
    )
  }
  return (
    <button
      type="button"
      aria-label={`Copy reminder for ${name}`}
      onClick={() => {
        navigator.clipboard.writeText(message).then(
          () => {
            setCopied(true)
            onReminded('text')
          },
          () => setCopied(false),
        )
      }}
      className={style}
    >
      {copied === null ? `Copy ${long ? 'reminder' : 'text'}` : copied ? 'Copied' : 'Couldn’t copy'}
    </button>
  )
}
