import { getDocs } from 'firebase/firestore'
import { DateTime } from 'luxon'
import Papa from 'papaparse'
import { appointmentsCol, householdsCol, petsCol, servicesCol } from '../firebase/firestore'
import type { Appointment, Business, Pet } from '../types/models'
import { statusLabel } from './appointmentStatus'
import { toBusinessDateTime } from './datetime'
import { centsToDollarsInput } from './money'
import { formatPhoneForDisplay } from './phone'

export type ExportKind = 'clients' | 'visits'

const PAID_BY = { cash: 'Cash', card: 'Card', text_to_pay: 'Text to pay', other: 'Other' } as const

/** One row per pet, with column names "Import clients" understands. Extra contacts get rows of their own. */
async function clientRows({ id: bizId, timezone }: Business) {
  const [households, pets] = await Promise.all([getDocs(householdsCol(bizId)), getDocs(petsCol(bizId))])
  const day = (t: Pet['birthDate']) => (t ? toBusinessDateTime(t, timezone).toISODate() : '')
  const allPets = pets.docs.map((d) => d.data()).sort((a, b) => a.name.localeCompare(b.name))

  return households.docs
    .map((d) => d.data())
    .sort((a, b) => a.displayName.localeCompare(b.displayName))
    .flatMap((household) => {
      const theirs = allPets.filter((p) => p.householdId === household.id)
      const count = Math.max(1, theirs.length, household.contacts.length)
      return Array.from({ length: count }, (_, i) => {
        const pet = theirs.at(i)
        const contact = household.contacts[i] ?? household.contacts[0]
        return {
          Client: household.displayName,
          'Contact name': contact?.name ?? '',
          Phone: contact ? formatPhoneForDisplay(contact.phoneE164) : '',
          Email: contact?.email ?? '',
          'Client notes': household.notes ?? '',
          Pet: pet?.name ?? '',
          Breed: pet?.breed ?? '',
          Sex: pet?.sex && pet.sex !== 'unknown' ? pet.sex : '',
          'Weight (lb)': pet?.weightLb ?? '',
          Birthday: day(pet?.birthDate),
          Handling: pet?.handlingFlags.join('; ') ?? '',
          'Body notes': pet?.groomNotes?.body ?? '',
          'Face notes': pet?.groomNotes?.face ?? '',
          'Ears notes': pet?.groomNotes?.ears ?? '',
          'Finish notes': pet?.groomNotes?.finish ?? '',
          'Other notes': pet?.groomNotes?.other ?? '',
          Vaccines: pet?.vaccines.map((v) => `${v.type} good until ${day(v.expiresOn)}`).join('; ') ?? '',
          'Comes in every (weeks)': pet?.rebookEveryWeeks ?? '',
          'Photo links': pet?.photoUrls.join(' ') ?? '',
        }
      })
    })
}

async function visitRows({ id: bizId, timezone }: Business) {
  const [appointments, households, pets, services] = await Promise.all([
    getDocs(appointmentsCol(bizId)),
    getDocs(householdsCol(bizId)),
    getDocs(petsCol(bizId)),
    getDocs(servicesCol(bizId)),
  ])
  const clientNames = new Map(households.docs.map((d) => [d.id, d.data().displayName]))
  const petNames = new Map(pets.docs.map((d) => [d.id, d.data().name]))
  const serviceNames = new Map(services.docs.map((d) => [d.id, d.data().name]))
  const at = (t: Appointment['startAt'], format: string) => toBusinessDateTime(t, timezone).toFormat(format)

  return appointments.docs
    .map((d) => d.data())
    .sort((a, b) => a.startAt.toMillis() - b.startAt.toMillis())
    .map((a) => {
      const paid = a.payment.status === 'paid'
      return {
        Date: at(a.startAt, 'yyyy-MM-dd'),
        Starts: at(a.startAt, 'h:mm a'),
        Ends: at(a.endAt, 'h:mm a'),
        Client: clientNames.get(a.householdId) ?? '',
        Pets: a.petIds.map((id) => petNames.get(id) ?? '').filter(Boolean).join(', '),
        Services: a.services
          .map((s) => {
            const name = serviceNames.get(s.id) ?? 'Service'
            const pet = a.petIds.length > 1 && s.petId ? petNames.get(s.petId) : undefined
            return pet ? `${pet}: ${name}` : name
          })
          .join(', '),
        Price: centsToDollarsInput(a.payment.subtotal),
        Tip: paid && a.payment.tip ? centsToDollarsInput(a.payment.tip) : '',
        Status: statusLabel(a),
        Paid: paid ? 'Yes' : 'No',
        'Paid by': paid && a.payment.method ? PAID_BY[a.payment.method] : '',
        'Paid on': paid && a.payment.paidAt ? at(a.payment.paidAt, 'yyyy-MM-dd') : '',
      }
    })
}

/** Makes a spreadsheet of the shop's own records. Returns false if there's nothing to put in it yet. */
export async function exportData(business: Business, kind: ExportKind): Promise<boolean> {
  const rows: object[] = await (kind === 'clients' ? clientRows(business) : visitRows(business))
  if (rows.length === 0) return false
  // The first character tells Excel the file has accents and symbols in it.
  const csv = `\uFEFF${Papa.unparse(rows, { escapeFormulae: true })}`
  const today = DateTime.now().setZone(business.timezone).toISODate()
  await saveFile(new File([csv], `slotted-${kind}-${today}.csv`, { type: 'text/csv' }))
  return true
}

/** Phones and tablets get their share sheet ("Save to Files"), since home screen apps can't always download. */
async function saveFile(file: File) {
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return // they closed it
    }
  }
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
