import type { Household } from '../types/models'

/** The digits of a search that looks like (part of) a phone number, however it's written. */
function phoneDigits(search: string): string {
  return /^[\d\s().+-]+$/.test(search) ? search.replace(/\D/g, '') : ''
}

export function isPhoneMatch(phoneE164: string, search: string): boolean {
  const digits = phoneDigits(search)
  return digits !== '' && phoneE164.replace(/\D/g, '').includes(digits)
}

/** Finds a client by their name, a contact's name, a pet's name or a phone number. Blank finds everyone. */
export function matchesClient(household: Household, petNames: string[], search: string): boolean {
  if (household.contacts.some((c) => isPhoneMatch(c.phoneE164, search))) return true
  const names = [household.displayName, ...household.contacts.map((c) => c.name), ...petNames].join('\n').toLowerCase()
  return search
    .toLowerCase()
    .split(/\s+/)
    .every((word) => names.includes(word))
}
