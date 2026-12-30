import { Timestamp, query, where } from 'firebase/firestore'
import { DateTime } from 'luxon'
import { type ReactNode, useMemo, useState } from 'react'
import Modal from '../../components/ui/Modal'
import { useBusiness } from '../../contexts/BusinessContext'
import { useDemoMode } from '../../contexts/DemoModeContext'
import { appointmentsCol, householdsCol, petsCol } from '../../firebase/firestore'
import { useCollectionData } from '../../hooks/useCollectionData'
import { toBusinessDateTime } from '../../lib/datetime'
import { formatCents } from '../../lib/money'
import { withDemoVisits } from '../../lib/visits'
import type { Appointment } from '../../types/models'
import VisitPanel from '../calendar/VisitPanel'

type Span = 'day' | 'month'

const ARROW =
  'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-white text-base disabled:opacity-40'
const CARD = 'overflow-hidden rounded-[18px] border border-border bg-white'

const amountOf = (a: Appointment) => a.payment.subtotal + (a.payment.tip ?? 0)
const total = (visits: Appointment[]) => visits.reduce((sum, a) => sum + amountOf(a), 0)
const isPaid = (a: Appointment) => a.payment.status === 'paid'
/** Money counts on the day it was paid, to match the cash drawer. Older visits only know their own day. */
const paidOn = (a: Appointment) => a.payment.paidAt ?? a.startAt

/** What came in, by cash, card and other, for one day or a whole month. */
export default function MoneyPage() {
  const { business } = useBusiness()
  const { demoVisits } = useDemoMode()
  const bizId = business!.id
  const timezone = business!.timezone
  const today = DateTime.now().setZone(timezone).startOf('day')

  const [span, setSpan] = useState<Span>('day')
  const [anchor, setAnchor] = useState(today)
  const start = anchor.startOf(span)
  const startMs = start.toMillis()
  const endMs = start.endOf(span).toMillis()

  const [paidQuery, visitQuery] = useMemo(() => {
    const during = (field: string) =>
      query(
        appointmentsCol(bizId),
        where(field, '>=', Timestamp.fromMillis(startMs)),
        where(field, '<=', Timestamp.fromMillis(endMs)),
      )
    return [during('payment.paidAt'), during('startAt')]
  }, [bizId, startMs, endMs])
  const paidThen = useCollectionData(paidQuery)
  const visitedThen = useCollectionData(visitQuery)
  const { data: pets } = useCollectionData(useMemo(() => petsCol(bizId), [bizId]))
  const { data: households } = useCollectionData(useMemo(() => householdsCol(bizId), [bizId]))
  const loading = paidThen.loading || visitedThen.loading
  const error = paidThen.error ?? visitedThen.error

  const within = (t: Timestamp) => t.toMillis() >= startMs && t.toMillis() <= endMs
  const found = new Map([...paidThen.data, ...visitedThen.data].map((a) => [a.id, a]))
  const visits = withDemoVisits([...found.values()], demoVisits, () => true)
  const paid = visits.filter((a) => isPaid(a) && within(paidOn(a)))
  const unpaid = visits.filter((a) => a.status === 'completed' && !isPaid(a) && within(a.startAt))

  const cash = paid.filter((a) => a.payment.method === 'cash')
  const card = paid.filter((a) => a.payment.method === 'card')
  const notRecorded = paid.filter((a) => !a.payment.method)
  const other = paid.filter((a) => a.payment.method && a.payment.method !== 'cash' && a.payment.method !== 'card')

  const days = new Map<string, Appointment[]>()
  for (const a of paid) {
    const day = toBusinessDateTime(paidOn(a), timezone).toISODate()!
    days.set(day, [...(days.get(day) ?? []), a])
  }

  const [payingId, setPayingId] = useState<string | null>(null)

  const petNames = (a: Appointment) => a.petIds.map((id) => pets.find((p) => p.id === id)?.name ?? '?').join(' and ')
  const isLatest = start.hasSame(today, span)
  const label =
    span === 'month'
      ? start.toFormat('LLLL yyyy')
      : isLatest
        ? `Today, ${start.toFormat('LLLL d')}`
        : start.toFormat('cccc, LLLL d')

  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <h1 className="font-serif text-[46px] font-normal leading-none tracking-tight max-lg:text-[38px]">Money in</h1>

      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Show" className="grid grid-cols-2 gap-1 rounded-2xl bg-border-soft p-1 max-sm:w-full sm:w-64">
          {(['day', 'month'] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={span === s}
              onClick={() => setSpan(s)}
              className={`h-11 rounded-xl text-[15px] font-semibold capitalize ${
                span === s ? 'bg-white shadow-[0_1px_2px_rgba(28,26,23,0.08)]' : 'text-ink-dim'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 max-sm:w-full sm:w-80">
          <button
            type="button"
            aria-label={span === 'day' ? 'Day before' : 'Month before'}
            onClick={() => setAnchor(start.minus({ [span]: 1 }))}
            className={ARROW}
          >
            ←
          </button>
          <h2 aria-live="polite" className="m-0 flex-grow text-center text-base font-semibold">
            {label}
          </h2>
          <button
            type="button"
            aria-label={span === 'day' ? 'Day after' : 'Month after'}
            disabled={isLatest}
            onClick={() => setAnchor(start.plus({ [span]: 1 }))}
            className={ARROW}
          >
            →
          </button>
        </div>
      </div>

      {error && <p className="text-sm text-danger-text">{error}</p>}
      {loading ? (
        <p className="text-ink-muted">Loading…</p>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <section aria-label="Came in" className={CARD}>
            <div className="px-5 pb-4 pt-5">
              <p className="text-base text-ink-dim">Came in</p>
              <p className="mt-1 font-serif text-[56px] leading-none tabular-nums">{formatCents(total(paid))}</p>
            </div>
            <Split name="Cash" visits={cash} />
            <Split name="Card" visits={card} />
            <Split name="Other" visits={other} />
            {notRecorded.length > 0 && <Split name="Not recorded" visits={notRecorded} />}
            <div className="flex min-h-[58px] items-center gap-3 border-t border-border-soft bg-accent-soft px-5 py-2 text-accent-soft-text">
              <div className="flex-grow">
                <p className="text-base font-semibold">Tips</p>
                <p className="text-sm">Already counted above</p>
              </div>
              <span data-testid="money-Tips" className="text-lg font-semibold tabular-nums">
                {formatCents(paid.reduce((sum, a) => sum + (a.payment.tip ?? 0), 0))}
              </span>
            </div>
          </section>

          <Block title={unpaid.length > 0 ? `Still not paid: ${formatCents(total(unpaid))}` : 'Still not paid'}>
            {unpaid.length === 0 && <p className="px-5 py-4 text-ink-dim">Nobody owes for this {span}.</p>}
            {unpaid.map((a) => (
              <div key={a.id} className="flex items-center gap-3 border-b border-border-soft px-5 py-3 last:border-b-0">
                <div className="min-w-0 flex-grow">
                  <p className="text-base">
                    <span className="font-semibold">{petNames(a)}</span> · {formatCents(amountOf(a))}
                  </p>
                  <p className="text-sm text-ink-muted">
                    {households.find((h) => h.id === a.householdId)?.displayName}
                    {span === 'month' && (
                      <span className="whitespace-nowrap"> · {toBusinessDateTime(a.startAt, timezone).toFormat('ccc, LLL d')}</span>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPayingId(a.id)}
                  className="h-11 shrink-0 rounded-xl bg-accent px-4 text-[15px] font-semibold text-white hover:bg-accent-dark"
                >
                  Mark paid
                </button>
              </div>
            ))}
          </Block>

          {span === 'month' && days.size > 0 && (
            <Block title="Day by day">
              {[...days.keys()]
                .sort()
                .reverse()
                .map((day) => {
                  const date = DateTime.fromISO(day, { zone: timezone })
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() => {
                        setAnchor(date)
                        setSpan('day')
                      }}
                      className="flex min-h-[52px] w-full items-center gap-3 border-b border-border-soft px-5 text-left text-base last:border-b-0 hover:bg-page"
                    >
                      <span className="flex-grow">{date.toFormat('ccc, LLL d')}</span>
                      <span className="font-semibold tabular-nums">{formatCents(total(days.get(day)!))}</span>
                      <span aria-hidden="true" className="text-ink-muted">
                        ›
                      </span>
                    </button>
                  )
                })}
            </Block>
          )}
        </div>
      )}

      <VisitPanel
        appointmentId={payingId}
        startWithPayment
        frame={(visit) => (
          <Modal open onClose={() => setPayingId(null)} title="Appointment">
            {visit}
          </Modal>
        )}
      />
    </div>
  )
}

function Split({ name, visits }: { name: string; visits: Appointment[] }) {
  return (
    <div className="flex min-h-[58px] items-center gap-3 border-t border-border-soft px-5 py-2">
      <div className="flex-grow">
        <p className="text-base font-semibold">{name}</p>
        <p className="text-sm text-ink-muted">
          {visits.length} {visits.length === 1 ? 'visit' : 'visits'}
        </p>
      </div>
      <span data-testid={`money-${name}`} className="text-lg font-semibold tabular-nums">
        {formatCents(total(visits))}
      </span>
    </div>
  )
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 mt-0 text-base font-semibold">{title}</h2>
      <div className={CARD}>{children}</div>
    </section>
  )
}
