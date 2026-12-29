import { DateTime } from 'luxon'
import type { ReactNode } from 'react'
import { useBusiness } from '../../contexts/BusinessContext'
import { openIntervalForDay } from '../../lib/scheduling'

const ARROW = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-white text-base'

interface PhoneCalendarProps {
  day: DateTime
  onChange: (day: DateTime) => void
  bookedCount: number
  isEmpty: boolean
  loading: boolean
  /** The day's appointments. */
  children: ReactNode
}

/** One day at a time, with seven days to tap that start from today. */
export default function PhoneCalendar({ day, onChange, bookedCount, isEmpty, loading, children }: PhoneCalendarProps) {
  const { business } = useBusiness()
  const today = DateTime.now().setZone(business!.timezone).startOf('day')
  const daysAway = Math.round(day.startOf('day').diff(today, 'days').days)
  const first = today.plus({ days: Math.floor(daysAway / 7) * 7 })
  const isClosed = !openIntervalForDay(business!, day)

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-serif text-[38px] font-normal leading-none">Calendar</h1>
        {daysAway !== 0 && (
          <button type="button" onClick={() => onChange(today)} className="h-11 px-1 text-[15px] font-semibold text-accent">
            Back to today
          </button>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <div className="grid grid-cols-7 gap-1.5">
          {Array.from({ length: 7 }, (_, i) => first.plus({ days: i })).map((d) => {
            const picked = d.hasSame(day, 'day')
            return (
              <button
                key={d.toISODate()}
                type="button"
                aria-pressed={picked}
                aria-label={d.toFormat('cccc, LLLL d')}
                onClick={() => onChange(d)}
                className={`flex h-16 flex-col items-center justify-center rounded-2xl border text-[13px] ${
                  picked
                    ? 'border-accent bg-accent text-white'
                    : openIntervalForDay(business!, d)
                      ? 'border-border bg-white text-ink-dim'
                      : 'border-transparent text-ink-muted'
                }`}
              >
                {d.hasSame(today, 'day') ? 'Today' : d.toFormat('ccc')}
                <span className={`font-serif text-2xl leading-tight ${picked ? '' : 'text-ink'}`}>{d.day}</span>
              </button>
            )
          })}
        </div>
        <div className="flex items-center gap-2">
          <button type="button" aria-label="Week before" onClick={() => onChange(day.minus({ weeks: 1 }))} className={ARROW}>
            ←
          </button>
          <input
            type="date"
            aria-label="Go to date"
            value={day.toISODate()!}
            onChange={(e) => {
              const next = DateTime.fromISO(e.target.value, { zone: business!.timezone })
              if (next.isValid) onChange(next)
            }}
            className="h-11 min-w-0 flex-grow rounded-xl border border-border bg-white px-3"
          />
          <button type="button" aria-label="Week after" onClick={() => onChange(day.plus({ weeks: 1 }))} className={ARROW}>
            →
          </button>
        </div>
      </div>

      <section>
        <h2 className="mb-2 mt-0 text-[15px] font-normal text-ink-muted">
          {day.toFormat('cccc, LLLL d')} · {bookedCount} booked
        </h2>
        <div className="overflow-hidden rounded-[18px] border border-border bg-white">
          {children}
          {isEmpty && (
            <p className="px-4 py-6 text-center text-ink-muted">
              {loading ? 'Loading…' : isClosed ? `Closed on ${day.toFormat('cccc')}s.` : 'Nothing booked yet.'}
            </p>
          )}
        </div>
      </section>
    </>
  )
}
