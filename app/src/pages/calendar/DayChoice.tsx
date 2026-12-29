import { DateTime } from 'luxon'
import { useMemo } from 'react'
import { Chip, Chips } from '../../components/ui/Chips'
import { useBusiness } from '../../contexts/BusinessContext'
import { nextOpenDays } from '../../lib/scheduling'

/** The next few open days as buttons, or any other date. */
export default function DayChoice({ date, onChange }: { date: string; onChange: (date: string) => void }) {
  const { business } = useBusiness()
  const timezone = business!.timezone
  const openDays = useMemo(() => nextOpenDays(business!, 5), [business])

  return (
    <>
      <Chips>
        {openDays.map((d) => (
          <Chip key={d.toISODate()} pressed={d.toISODate() === date} onClick={() => onChange(d.toISODate()!)}>
            {d.hasSame(DateTime.now().setZone(timezone), 'day') ? 'Today' : d.toFormat('ccc d')}
          </Chip>
        ))}
      </Chips>
      <label className="mt-3 flex items-center gap-2.5 text-sm text-ink-dim">
        Or pick a date
        <input
          type="date"
          value={date}
          onChange={(e) => onChange(e.target.value)}
          className="h-11 rounded-xl border border-border bg-white px-3 text-sm text-ink focus:border-accent"
        />
      </label>
    </>
  )
}
