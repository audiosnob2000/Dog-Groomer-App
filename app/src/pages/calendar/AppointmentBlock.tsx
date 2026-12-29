import { statusColorClasses, statusLabel } from '../../lib/appointmentStatus'
import { formatTime } from '../../lib/datetime'
import type { Appointment } from '../../types/models'

interface AppointmentBlockProps {
  appointment: Appointment
  timezone: string
  householdName: string
  petNames: string
  compact?: boolean
  onOpen: (appointmentId: string) => void
}

export default function AppointmentBlock({
  appointment,
  timezone,
  householdName,
  petNames,
  compact = false,
  onOpen,
}: AppointmentBlockProps) {
  return (
    <button
      type="button"
      onClick={() => onOpen(appointment.id)}
      className={`block w-full rounded-[10px] px-2.5 py-1.5 text-left text-xs leading-tight hover:opacity-90 ${statusColorClasses(appointment)}`}
    >
      <div className="font-semibold">
        {formatTime(appointment.startAt, timezone)} · {householdName}
      </div>
      {!compact && (
        <>
          <div className="opacity-80">{petNames}</div>
          <div className="opacity-70">{statusLabel(appointment)}</div>
        </>
      )}
    </button>
  )
}
