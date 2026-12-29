import { DateTime } from 'luxon'
import type { Appointment, Contact } from '../types/models'
import { toBusinessDateTime } from './datetime'

/** Phones, tablets and Macs open a ready-written text. Other computers can only copy it. */
export const canOpenTexts = () => matchMedia('(pointer: coarse)').matches || /mac/i.test(navigator.platform)

const agreedToTexts = (c: Contact) => Boolean(c.smsConsentAt) && !c.smsOptOut

/** Who to remind, preferring someone who said texts are OK. */
export function whoToRemind(contacts: Contact[]): { contact: Contact; canText: boolean } | null {
  const reachable = contacts.filter((c) => /\d/.test(c.phoneE164))
  const texts = reachable.find(agreedToTexts)
  const contact = texts ?? reachable[0]
  return contact ? { contact, canText: Boolean(texts) } : null
}

export function reminderText(visit: Appointment, contact: Contact, petNames: string, shop: string, timezone: string) {
  const start = toBusinessDateTime(visit.startAt, timezone)
  const daysAway = start.startOf('day').diff(DateTime.now().setZone(timezone).startOf('day'), 'days').days
  const when = daysAway === 0 ? 'today' : daysAway === 1 ? 'tomorrow' : `on ${start.toFormat('cccc, LLLL d')}`
  const hello = contact.name.trim() ? `Hi ${contact.name.trim().split(/\s+/)[0]}` : 'Hi'
  return `${hello}, it's ${shop}. ${petNames} ${visit.petIds.length > 1 ? 'are' : 'is'} booked ${when} at ${start.toFormat('h:mm a')}. Reply C to confirm, or let us know if you need to change it. Thanks!`
}

const dialable = (phone: string) => phone.replace(/[^\d+]/g, '')

// "?&" is what both iPhones and Android phones understand.
export const textLink = (phone: string, body: string) => `sms:${dialable(phone)}?&body=${encodeURIComponent(body)}`
export const callLink = (phone: string) => `tel:${dialable(phone)}`

/** "Texted at 2:14 PM", or "Texted Monday" once that day is over. */
export function remindedNote(visit: Appointment, timezone: string): string | null {
  if (!visit.remindedAt) return null
  const at = toBusinessDateTime(visit.remindedAt, timezone)
  const today = at.hasSame(DateTime.now().setZone(timezone), 'day')
  return `${visit.remindedBy === 'call' ? 'Called' : 'Texted'} ${today ? `at ${at.toFormat('h:mm a')}` : at.toFormat('cccc')}`
}
