import type { ReactNode } from 'react'
import Button from '../../components/ui/Button'
import TextField from '../../components/ui/TextField'
import { type VaccineStatus, vaccineStatus } from '../../lib/datetime'
import { type DraftVaccine, type PetDraft, type PetSection, vaccineTimestamp } from './petDraft'

const COMMON_FLAGS = ['Muzzle for nails', 'May bite', 'Nervous', 'Hates the dryer', 'Senior', 'Sore ears', 'Skin allergies']
const COMMON_VACCINES = ['Rabies', 'Bordetella', 'DHPP']
const REBOOK_WEEKS = [4, 6, 8, 12]
const SEX_LABELS = { male: 'Male', female: 'Female' }
const NOTE_EXAMPLES = { body: 'e.g. #5 blade', face: 'e.g. teddy bear', ears: 'e.g. plucked', finish: 'e.g. bandana' }
const VACCINE_WORDS: Record<VaccineStatus, string | undefined> = { expired: 'Expired', expiring: 'Due soon', ok: undefined }
const NONE = <span className="text-ink-muted">None yet</span>

function chipClass(on: boolean, warn = false) {
  const selected = warn ? 'border-warn-text bg-warn-soft text-warn-text' : 'border-accent bg-accent text-white'
  return `min-h-11 rounded-full border px-4 text-sm font-medium ${on ? selected : 'border-border bg-white text-ink'}`
}

function Section(props: { title: string; summary: ReactNode; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <div className="border-t border-border-soft">
      <button type="button" aria-expanded={props.open} onClick={props.onToggle} className="flex min-h-14 w-full items-center gap-3 text-left">
        <span className="shrink-0 text-sm font-semibold text-ink">{props.title}</span>
        <span className="min-w-0 flex-grow truncate text-right text-sm text-ink-dim">{props.summary}</span>
        <span aria-hidden="true" className="text-ink-muted">
          {props.open ? '▴' : '▾'}
        </span>
      </button>
      {props.open && <div className="space-y-3 pb-4">{props.children}</div>}
    </div>
  )
}

function draftVaccineStatus(v: DraftVaccine, timezone: string): VaccineStatus {
  return v.expiresOn ? vaccineStatus(vaccineTimestamp(v.expiresOn), timezone) : 'ok'
}

function VaccineMark({ status, name }: { status: VaccineStatus; name?: string }) {
  const word = VACCINE_WORDS[status]
  if (!word) return null
  const color = status === 'expired' ? 'bg-expired-soft text-expired-text' : 'bg-warn-soft text-warn-text'
  return (
    <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-[13px] font-semibold ${color}`}>
      {name ? `${name} ${word.toLowerCase()}` : word}
    </span>
  )
}

/** Names only while closed; anything expired or due soon comes first, in color. */
function VaccineSummary({ vaccines, timezone }: { vaccines: DraftVaccine[]; timezone: string }) {
  const named = vaccines
    .filter((v) => v.type.trim())
    .map((v) => ({ name: v.type.trim(), status: draftVaccineStatus(v, timezone) }))
  if (named.length === 0) return NONE
  const ok = named.filter((v) => v.status === 'ok')
  const flagged = [...named.filter((v) => v.status === 'expired'), ...named.filter((v) => v.status === 'expiring')]
  return (
    <span className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1 whitespace-normal py-1">
      {flagged.map((v, i) => (
        <VaccineMark key={i} status={v.status} name={v.name} />
      ))}
      {ok.length > 0 && <span>{ok.map((v) => v.name).join(', ')}</span>}
    </span>
  )
}

interface PetFieldsProps {
  value: PetDraft
  onChange: (next: PetDraft) => void
  timezone: string
  /** Names the box for screen readers when there is more than one. */
  label: string
}

/** The one pet box, used for a new client, adding a pet and editing a pet. */
export default function PetFields({ value, onChange, timezone, label }: PetFieldsProps) {
  const { name, breed, weightLb, sex, rebookWeeks, notes, flags, ownFlag, vaccines, section } = value
  const set = (patch: Partial<PetDraft>) => onChange({ ...value, ...patch })

  const toggle = (s: PetSection) => () => set({ section: section === s ? null : s })
  const flagChoices = [...COMMON_FLAGS, ...flags.filter((f) => !COMMON_FLAGS.includes(f))]
  const rebookChoices = [...new Set([...REBOOK_WEEKS, ...(rebookWeeks ? [rebookWeeks] : [])])].sort((a, b) => a - b)
  const hasVaccine = (type: string) => vaccines.some((v) => v.type.toLowerCase() === type.toLowerCase())

  function toggleFlag(flag: string) {
    set({ flags: flags.includes(flag) ? flags.filter((f) => f !== flag) : [...flags, flag] })
  }

  function addOwnFlag() {
    const flag = ownFlag?.trim()
    set({ ownFlag: null, flags: flag && !flags.includes(flag) ? [...flags, flag] : flags })
  }

  function toggleVaccine(type: string) {
    set({
      vaccines: hasVaccine(type)
        ? vaccines.filter((v) => v.type.toLowerCase() !== type.toLowerCase())
        : [...vaccines, { type, expiresOn: '', custom: false }],
    })
  }

  function updateVaccine(i: number, patch: Partial<DraftVaccine>) {
    set({ vaccines: vaccines.map((v, n) => (n === i ? { ...v, ...patch } : v)) })
  }

  return (
    <div role="group" aria-label={label} className="space-y-4 rounded-2xl border border-border bg-page/50 px-4 pb-1 pt-4">
      <div className="grid grid-cols-[minmax(0,1fr)_100px] gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_100px]">
        <div className="col-span-2 sm:col-span-1">
          <TextField label="Pet’s name" placeholder="e.g. Pepper" value={name} onChange={(e) => set({ name: e.target.value })} />
        </div>
        <TextField label="Breed" value={breed} onChange={(e) => set({ breed: e.target.value })} />
        <TextField label="Weight (lb)" type="number" min={0} step="any" value={weightLb} onChange={(e) => set({ weightLb: e.target.value })} />
      </div>

      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-ink">Handle with care</h3>
        <p className="text-sm text-ink-muted">Tap anything that applies.</p>
        <div className="flex flex-wrap gap-2">
          {flagChoices.map((flag) => (
            <button key={flag} type="button" aria-pressed={flags.includes(flag)} onClick={() => toggleFlag(flag)} className={chipClass(flags.includes(flag), true)}>
              {flag}
            </button>
          ))}
          {ownFlag === null && (
            <button type="button" onClick={() => set({ ownFlag: '' })} className={chipClass(false)}>
              + Your own
            </button>
          )}
        </div>
        {ownFlag !== null && (
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <TextField
                label="Your own warning"
                autoFocus
                value={ownFlag}
                onChange={(e) => set({ ownFlag: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return
                  e.preventDefault()
                  addOwnFlag()
                }}
              />
            </div>
            <Button type="button" variant="secondary" onClick={addOwnFlag}>
              Add
            </Button>
          </div>
        )}
      </section>

      <div>
        <Section
          title="Groom notes"
          summary={Object.values(notes).map((n) => n.trim()).filter(Boolean).join(', ') || NONE}
          open={section === 'notes'}
          onToggle={toggle('notes')}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {(['body', 'face', 'ears', 'finish'] as const).map((key) => (
              <TextField
                key={key}
                label={key[0].toUpperCase() + key.slice(1)}
                value={notes[key]}
                placeholder={NOTE_EXAMPLES[key]}
                onChange={(e) => set({ notes: { ...notes, [key]: e.target.value } })}
              />
            ))}
          </div>
          <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
            Anything else
            <textarea
              rows={2}
              placeholder="e.g. Owner wants the tail left long"
              value={notes.other}
              onChange={(e) => set({ notes: { ...notes, other: e.target.value } })}
              className="rounded-xl border border-border bg-white px-3.5 py-2.5 text-sm text-ink focus:border-accent"
            />
          </label>
        </Section>

        <Section
          title="Vaccines"
          summary={<VaccineSummary vaccines={vaccines} timezone={timezone} />}
          open={section === 'vaccines'}
          onToggle={toggle('vaccines')}
        >
          <p className="text-sm text-ink-muted">Tap a vaccine, then put in the date it runs out.</p>
          <div className="flex flex-wrap gap-2">
            {COMMON_VACCINES.map((type) => (
              <button key={type} type="button" aria-pressed={hasVaccine(type)} onClick={() => toggleVaccine(type)} className={chipClass(hasVaccine(type))}>
                {type}
              </button>
            ))}
            <button type="button" onClick={() => set({ vaccines: [...vaccines, { type: '', expiresOn: '', custom: true }] })} className={chipClass(false)}>
              + Other vaccine
            </button>
          </div>
          {vaccines.map((v, i) => (
            <div key={i} className="flex items-end gap-2">
              {v.custom ? (
                <div className="flex-1">
                  <TextField
                    label="Vaccine name"
                    value={v.type}
                    onChange={(e) => updateVaccine(i, { type: e.target.value })}
                  />
                </div>
              ) : (
                <span className="flex min-h-11 flex-1 flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium text-ink">
                  {v.type}
                  <VaccineMark status={draftVaccineStatus(v, timezone)} />
                </span>
              )}
              <div className="flex-1">
                <TextField
                  label={`${v.type.trim() || 'Vaccine'} good until`}
                  type="date"
                  value={v.expiresOn}
                  onChange={(e) => updateVaccine(i, { expiresOn: e.target.value })}
                />
              </div>
              <button
                type="button"
                aria-label={`Remove ${v.type.trim() || 'vaccine'}`}
                onClick={() => set({ vaccines: vaccines.filter((_, n) => n !== i) })}
                className="h-11 w-11 text-ink-muted hover:text-danger-text"
              >
                ✕
              </button>
            </div>
          ))}
        </Section>

        <Section
          title="Comes back every"
          summary={rebookWeeks ? `${rebookWeeks} weeks` : 'No schedule'}
          open={section === 'rebook'}
          onToggle={toggle('rebook')}
        >
          <div className="flex flex-wrap gap-2">
            {[...rebookChoices, 0].map((weeks) => (
              <button key={weeks} type="button" aria-pressed={rebookWeeks === weeks} onClick={() => set({ rebookWeeks: weeks })} className={chipClass(rebookWeeks === weeks)}>
                {weeks ? `${weeks} weeks` : 'No schedule'}
              </button>
            ))}
          </div>
        </Section>

        <Section title="Sex" summary={sex === 'unknown' ? <span className="text-ink-muted">Not set</span> : SEX_LABELS[sex]} open={section === 'sex'} onToggle={toggle('sex')}>
          <div className="flex flex-wrap gap-2">
            {(['female', 'male'] as const).map((value) => (
              <button key={value} type="button" aria-pressed={sex === value} onClick={() => set({ sex: sex === value ? 'unknown' : value })} className={chipClass(sex === value)}>
                {SEX_LABELS[value]}
              </button>
            ))}
          </div>
        </Section>
      </div>
    </div>
  )
}
