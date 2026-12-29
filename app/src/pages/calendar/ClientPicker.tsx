import { type ReactNode, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Highlight from '../../components/ui/Highlight'
import { avatarColorFor } from '../../lib/avatarColors'
import { matchesClient } from '../../lib/clientSearch'
import type { Household, Pet } from '../../types/models'

/** A big shop has hundreds of pets; past this, typing a letter or two is quicker than scrolling. */
const MAX_SHOWN = 50

interface ClientPickerProps {
  households: Household[]
  pets: Pet[]
  loading: boolean
  petIds: string[]
  onChange: (householdId: string, petIds: string[]) => void
  onNewClient: () => void
  /** What goes inside a chosen pet's card, such as its services. */
  petDetails: (pet: Pet) => ReactNode
}

/** Who a visit is for: search for one pet, then add others from the same home. */
export default function ClientPicker({ households, pets, loading, petIds, onChange, onNewClient, petDetails }: ClientPickerProps) {
  const [search, setSearch] = useState('')
  const q = search.trim()

  const { found, withoutPets } = useMemo(() => {
    const petsByHousehold = new Map<string, Pet[]>()
    for (const pet of pets) petsByHousehold.set(pet.householdId, [...(petsByHousehold.get(pet.householdId) ?? []), pet])
    const found = households
      .flatMap((household) =>
        (petsByHousehold.get(household.id) ?? [])
          .filter((pet) => matchesClient(household, [pet.name], q))
          .map((pet) => ({ pet, household })),
      )
      .sort((a, b) => a.pet.name.localeCompare(b.pet.name))
    // Only worth a mention when someone looks for them.
    const withoutPets = q ? households.filter((h) => !petsByHousehold.has(h.id) && matchesClient(h, [], q)) : []
    return { found, withoutPets }
  }, [households, pets, q])

  if (petIds.length > 0) {
    const chosen = petIds.flatMap((id) => pets.find((p) => p.id === id) ?? [])
    if (chosen.length === 0) return <p className="text-sm text-ink-muted">Loading…</p>
    const householdId = chosen[0].householdId
    const owner = households.find((h) => h.id === householdId)?.displayName
    const others = pets.filter((p) => p.householdId === householdId && !petIds.includes(p.id))
    return (
      <div className="flex flex-col gap-2">
        {chosen.map((pet) => (
          <section key={pet.id} aria-label={pet.name} data-testid="chosen-pet" className="rounded-2xl border border-border px-3.5 py-2.5">
            <div className="flex items-center gap-3">
              <PetAvatar pet={pet} />
              <div className="min-w-0 flex-grow">
                <p className="truncate">
                  <span className="font-semibold text-ink">{pet.name}</span>
                  <span className="text-sm text-ink-muted"> · {owner}</span>
                </p>
                {pet.handlingFlags.length > 0 ? (
                  <p className="text-sm font-medium text-warn-text">⚠ {pet.handlingFlags.join(' · ')}</p>
                ) : (
                  pet.breed && <p className="text-sm text-ink-muted">{pet.breed}</p>
                )}
              </div>
              <button
                type="button"
                aria-label={chosen.length > 1 ? `Remove ${pet.name}` : undefined}
                onClick={() => {
                  setSearch('')
                  onChange(householdId, petIds.filter((id) => id !== pet.id))
                }}
                className="h-11 shrink-0 px-2 text-sm font-medium text-accent"
              >
                {chosen.length > 1 ? 'Remove' : 'Change'}
              </button>
            </div>
            {petDetails(pet)}
          </section>
        ))}
        {others.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {others.map((pet) => (
              <button
                key={pet.id}
                type="button"
                onClick={() => onChange(householdId, [...petIds, pet.id])}
                className="h-11 rounded-full border border-border px-4 text-sm font-medium text-accent hover:bg-page"
              >
                + {pet.name} too
              </button>
            ))}
          </div>
        )}
      </div>
    )
  }

  const pick = (pet: Pet) => onChange(pet.householdId, [pet.id])

  return (
    <div>
      <input
        type="search"
        aria-label="Search by pet, owner or phone"
        placeholder="Pet, owner or phone"
        autoComplete="off"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return
          e.preventDefault() // would send the booking form
          if (found.length === 1) pick(found[0].pet)
        }}
        className="h-12 w-full rounded-xl border border-border bg-white px-3.5 text-base focus:border-accent"
      />
      <div className="mt-2 divide-y divide-border-soft overflow-hidden sm:max-h-72 sm:overflow-y-auto rounded-2xl border border-border">
        {found.slice(0, MAX_SHOWN).map(({ pet, household }) => (
          <button
            key={pet.id}
            type="button"
            onClick={() => pick(pet)}
            className="flex min-h-[60px] w-full items-center gap-3 px-3.5 py-2 text-left hover:bg-page"
          >
            <PetAvatar pet={pet} />
            <span className="min-w-0">
              <span className="block truncate font-semibold text-ink">
                <Highlight text={pet.name} search={q} />
              </span>{' '}
              <span className="block truncate text-sm text-ink-muted">
                <Highlight text={household.displayName} search={q} />
              </span>
            </span>
          </button>
        ))}
        {found.length > MAX_SHOWN && (
          <p className="px-3.5 py-3 text-sm text-ink-muted">Type a name to see the other {found.length - MAX_SHOWN}.</p>
        )}
        {withoutPets.slice(0, MAX_SHOWN).map((household) => (
          <Link
            key={household.id}
            to={`/households/${household.id}`}
            className="flex min-h-[60px] flex-col justify-center px-3.5 py-2 no-underline hover:bg-page"
          >
            <span className="font-semibold text-ink">
              <Highlight text={household.displayName} search={q} />
            </span>
            <span className="text-sm text-ink-muted">No pets yet. Tap to add one.</span>
          </Link>
        ))}
        {found.length === 0 && withoutPets.length === 0 && (
          <p className="px-3.5 py-4 text-sm text-ink-muted">
            {loading ? 'Loading…' : q ? 'No one matches that.' : 'No pets yet.'}
          </p>
        )}
        <button
          type="button"
          onClick={onNewClient}
          className="sticky bottom-0 h-[52px] w-full bg-page px-3.5 text-left text-sm font-semibold text-accent"
        >
          + New client
        </button>
      </div>
    </div>
  )
}

function PetAvatar({ pet }: { pet: Pet }) {
  const avatar = avatarColorFor(pet.name)
  return (
    <span
      aria-hidden="true"
      className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full font-serif text-xl leading-none"
      style={{ background: avatar.bg, color: avatar.text }}
    >
      {pet.photoUrls[0] ? (
        <img src={pet.photoUrls[0]} alt="" className="h-full w-full object-cover" />
      ) : (
        pet.name.charAt(0).toUpperCase()
      )}
    </span>
  )
}
