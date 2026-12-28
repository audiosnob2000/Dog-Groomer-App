import { Timestamp } from 'firebase/firestore'
import { DateTime } from 'luxon'
import type { Pet } from '../../types/models'

export type PetSection = 'notes' | 'vaccines' | 'rebook' | 'sex'

export interface DraftVaccine {
  type: string
  expiresOn: string // yyyy-mm-dd
  custom: boolean // the name is typed in, not picked from the buttons
}

/** Everything typed into one pet box, before it is saved. */
export interface PetDraft {
  name: string
  breed: string
  weightLb: string
  sex: NonNullable<Pet['sex']>
  rebookWeeks: number // 0 = no schedule
  notes: { body: string; face: string; ears: string; finish: string; other: string }
  flags: string[]
  ownFlag: string | null // null = box not shown
  vaccines: DraftVaccine[]
  section: PetSection | null // the line that is open
}

export function toPetDraft(pet?: Pet | null, section: PetSection | null = null): PetDraft {
  return {
    name: pet?.name ?? '',
    breed: pet?.breed ?? '',
    weightLb: pet?.weightLb?.toString() ?? '',
    sex: pet?.sex ?? 'unknown',
    rebookWeeks: pet ? (pet.rebookEveryWeeks ?? 0) : 6,
    notes: {
      body: pet?.groomNotes?.body ?? '',
      face: pet?.groomNotes?.face ?? '',
      ears: pet?.groomNotes?.ears ?? '',
      finish: pet?.groomNotes?.finish ?? '',
      other: pet?.groomNotes?.other ?? '',
    },
    flags: pet?.handlingFlags ?? [],
    ownFlag: null,
    vaccines: (pet?.vaccines ?? []).map((v) => ({
      type: v.type,
      expiresOn: DateTime.fromJSDate(v.expiresOn.toDate()).toFormat('yyyy-MM-dd'),
      custom: false,
    })),
    section,
  }
}

/** True when nothing has been entered, so an unused pet box can be skipped. */
export function isBlankPet(d: PetDraft): boolean {
  return (
    ![d.name, d.breed, d.weightLb, d.ownFlag ?? '', ...Object.values(d.notes)].some((t) => t.trim()) &&
    d.flags.length === 0 &&
    d.vaccines.length === 0 &&
    d.sex === 'unknown'
  )
}

/** What still needs fixing before this pet can be saved, and the line to open for it. */
export function petProblem(d: PetDraft): { message: string; section: PetSection | null } | null {
  if (!d.name.trim()) return { message: 'Give this pet a name.', section: d.section }
  // Never drop a vaccine quietly: ask for whatever is missing.
  const unfinished = d.vaccines.find((v) => Boolean(v.type.trim()) !== Boolean(v.expiresOn))
  if (!unfinished) return null
  const type = unfinished.type.trim()
  return {
    message: type
      ? `Add the date ${type} is good until, or remove it.`
      : 'Name the vaccine that goes with that date, or remove it.',
    section: 'vaccines',
  }
}

export function vaccineTimestamp(expiresOn: string): Timestamp {
  return Timestamp.fromDate(new Date(`${expiresOn}T00:00:00`))
}

/** The saved form of a pet box. Blank fields come back undefined. */
export function petDraftToFields(d: PetDraft) {
  const pendingFlag = d.ownFlag?.trim()
  return {
    name: d.name.trim(),
    breed: d.breed.trim() || undefined,
    sex: d.sex,
    weightLb: d.weightLb ? Number(d.weightLb) : undefined,
    rebookEveryWeeks: d.rebookWeeks || undefined,
    groomNotes: {
      body: d.notes.body.trim() || undefined,
      face: d.notes.face.trim() || undefined,
      ears: d.notes.ears.trim() || undefined,
      finish: d.notes.finish.trim() || undefined,
      other: d.notes.other.trim() || undefined,
    },
    handlingFlags: pendingFlag && !d.flags.includes(pendingFlag) ? [...d.flags, pendingFlag] : d.flags,
    vaccines: d.vaccines
      .filter((v) => v.type.trim() && v.expiresOn)
      .map((v) => ({ type: v.type.trim(), expiresOn: vaccineTimestamp(v.expiresOn) })),
  }
}
