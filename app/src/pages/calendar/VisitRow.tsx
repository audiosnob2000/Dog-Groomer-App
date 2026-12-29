import { statusColorClasses, statusLabel } from '../../lib/appointmentStatus'
import { avatarColorFor } from '../../lib/avatarColors'
import { formatTime } from '../../lib/datetime'
import { formatCents } from '../../lib/money'
import type { Appointment } from '../../types/models'

interface VisitRowProps {
  appointment: Appointment
  timezone: string
  petNames: string
  householdName: string
  pressed: boolean
  onOpen: () => void
}

/** One appointment in a day's list: a single line on a computer, two on a phone. */
export default function VisitRow({ appointment, timezone, petNames, householdName, pressed, onOpen }: VisitRowProps) {
  const avatar = avatarColorFor(petNames || appointment.id)
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onOpen}
      className={`grid w-full grid-cols-[76px_40px_minmax(110px,1fr)_auto_64px] items-center gap-x-3 border-b border-border-soft px-3.5 py-2.5 text-left last:border-b-0 hover:bg-page max-sm:min-h-[70px] max-sm:grid-cols-[70px_minmax(0,1fr)_auto] ${pressed ? 'bg-page' : ''}`}
    >
      <span className="whitespace-nowrap text-[15px] font-semibold tabular-nums text-ink-dim">
        {formatTime(appointment.startAt, timezone)}
      </span>
      <span
        aria-hidden="true"
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-serif text-xl leading-none max-sm:hidden"
        style={{ background: avatar.bg, color: avatar.text }}
      >
        {(petNames || '?').charAt(0).toUpperCase()}
      </span>
      <span className="min-w-0 sm:truncate">
        <span className="text-[14.5px] font-semibold text-ink max-sm:block max-sm:text-base">{petNames}</span>
        <span className="text-[12.5px] text-ink-muted max-sm:block max-sm:text-sm">
          <span className="max-sm:hidden"> · </span>
          {householdName}
        </span>
      </span>
      <span
        className={`inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 text-xs font-medium ${statusColorClasses(appointment)}`}
      >
        {statusLabel(appointment)}
      </span>
      <span className="text-right text-sm font-medium tabular-nums text-ink-dim max-sm:hidden">
        {formatCents(appointment.payment.subtotal)}
      </span>
    </button>
  )
}
