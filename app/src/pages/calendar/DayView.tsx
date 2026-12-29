import { DateTime } from 'luxon'
import AppointmentBlock from './AppointmentBlock'
import { statusColorClasses, statusLabel } from '../../lib/appointmentStatus'
import { formatTime } from '../../lib/datetime'
import { openIntervalForDay } from '../../lib/scheduling'
import { isOff } from '../../lib/visits'
import type { Appointment, Business } from '../../types/models'

const HOUR_HEIGHT_PX = 60

interface DayViewProps {
  date: DateTime
  business: Business
  appointments: Appointment[]
  householdName: (householdId: string) => string
  petNames: (appointment: Appointment) => string
  onOpen: (appointmentId: string) => void
}

export default function DayView({ date, business, appointments, householdName, petNames, onOpen }: DayViewProps) {
  const openInterval = openIntervalForDay(business, date)
  const startHour = openInterval ? Math.max(0, openInterval.start!.hour - 1) : 7
  const endHour = openInterval ? Math.min(24, openInterval.end!.hour + 1) : 20
  const totalHours = Math.max(1, endHour - startHour)

  const now = DateTime.now().setZone(date.zone)
  const isToday = now.hasSame(date, 'day')
  const nowOffsetPx = ((now.hour + now.minute / 60 - startHour) / totalHours) * (totalHours * HOUR_HEIGHT_PX)

  const dayAppointments = appointments.filter((a) => {
    const start = DateTime.fromJSDate(a.startAt.toDate(), { zone: date.zone })
    return start.hasSame(date, 'day')
  })

  // Off the time grid, since another dog may now have the same time.
  const offAppointments = dayAppointments.filter(isOff)
  const onAppointments = dayAppointments.filter((a) => !isOff(a))
  const block = (appt: Appointment) => (
    <AppointmentBlock
      key={appt.id}
      appointment={appt}
      timezone={date.zone!.name}
      householdName={householdName(appt.householdId)}
      petNames={petNames(appt)}
      onOpen={onOpen}
    />
  )

  function minutesFromStart(dt: DateTime) {
    return (dt.hour - startHour) * 60 + dt.minute
  }

  if (!openInterval) {
    return (
      <div className="rounded-[18px] border border-dashed border-border p-8 text-center text-sm text-ink-muted">
        Closed on {date.toFormat('cccc')}s.
        {dayAppointments.length > 0 && (
          <div className="mx-auto mt-4 flex max-w-sm flex-col gap-1.5">{dayAppointments.map(block)}</div>
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      {offAppointments.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[13px] text-ink-muted">Not coming:</span>
          {offAppointments.map((appt) => (
            <div key={appt.id}>{block(appt)}</div>
          ))}
        </div>
      )}
      <div className="flex rounded-[18px] border border-border bg-white">
        <div className="w-16 shrink-0 border-r border-border-soft text-right text-[11.5px] tabular-nums text-ink-muted">
          {Array.from({ length: totalHours }, (_, i) => startHour + i).map((hour) => (
            <div key={hour} style={{ height: HOUR_HEIGHT_PX }} className="pr-2.5 pt-1">
              {DateTime.fromObject({ hour }).toFormat('h a')}
            </div>
          ))}
        </div>
        <div className="relative flex-1" style={{ height: totalHours * HOUR_HEIGHT_PX }}>
          {Array.from({ length: totalHours }, (_, i) => (
            <div
              key={i}
              className="absolute inset-x-0 border-t border-border-soft"
              style={{ top: i * HOUR_HEIGHT_PX }}
            />
          ))}
          {isToday && nowOffsetPx >= 0 && nowOffsetPx <= totalHours * HOUR_HEIGHT_PX && (
            <div className="absolute inset-x-0 z-10 border-t-2 border-danger-text" style={{ top: nowOffsetPx }}>
              <span className="absolute -left-1 -top-1 h-2.5 w-2.5 rounded-full bg-danger-text" />
            </div>
          )}
          {onAppointments.map((appt) => {
            const start = DateTime.fromJSDate(appt.startAt.toDate(), { zone: date.zone })
            const end = DateTime.fromJSDate(appt.endAt.toDate(), { zone: date.zone })
            const top = (minutesFromStart(start) / 60) * HOUR_HEIGHT_PX
            const height = Math.max(20, (end.diff(start, 'minutes').minutes / 60) * HOUR_HEIGHT_PX)
            return (
              <button
                key={appt.id}
                type="button"
                onClick={() => onOpen(appt.id)}
                className={`absolute left-1 right-1 flex overflow-hidden rounded-[10px] px-2.5 ${height < 44 ? 'items-center gap-2' : 'flex-col items-start py-1.5'} text-left text-xs hover:opacity-90 ${statusColorClasses(appt)}`}
                style={{ top, height }}
              >
                <span className="max-w-full shrink-0 truncate font-semibold">
                  {formatTime(appt.startAt, date.zone!.name)} · {householdName(appt.householdId)}
                </span>
                <span className="max-w-full truncate">
                  {petNames(appt)} · {statusLabel(appt)}
                </span>
              </button>
            )
          })}
          {onAppointments.length === 0 && (
            <p className="p-4 text-sm text-ink-muted">Nothing booked yet.</p>
          )}
        </div>
      </div>
    </div>
  )
}
