import { orderBy, query } from 'firebase/firestore'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Button from '../../components/ui/Button'
import HelpHint from '../../components/ui/HelpHint'
import Highlight from '../../components/ui/Highlight'
import { useBusiness } from '../../contexts/BusinessContext'
import { householdsCol, petsCol } from '../../firebase/firestore'
import { useCollectionData } from '../../hooks/useCollectionData'
import { avatarColorFor } from '../../lib/avatarColors'
import { isPhoneMatch, matchesClient } from '../../lib/clientSearch'
import { formatPhoneForDisplay } from '../../lib/phone'
import CsvImportModal from './CsvImportModal'
import NewClientModal from './NewClientModal'

export default function HouseholdsPage() {
  const { business } = useBusiness()
  const bizId = business!.id

  const householdsQuery = useMemo(() => query(householdsCol(bizId), orderBy('displayName')), [bizId])
  const { data: households, loading } = useCollectionData(householdsQuery)
  const { data: pets } = useCollectionData(useMemo(() => petsCol(bizId), [bizId]))

  const petNamesByHousehold = useMemo(() => {
    const names = new Map<string, string[]>()
    for (const pet of pets) names.set(pet.householdId, [...(names.get(pet.householdId) ?? []), pet.name])
    return names
  }, [pets])

  const [search, setSearch] = useState('')
  const [addOpen, setAddOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)

  const q = search.trim()
  const filtered = useMemo(
    () => households.filter((h) => matchesClient(h, petNamesByHousehold.get(h.id) ?? [], q)),
    [households, petNamesByHousehold, q],
  )

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="font-serif text-4xl font-normal leading-none tracking-tight">Clients</h1>
        <div className="flex gap-2.5">
          <Button variant="secondary" className="max-sm:hidden" onClick={() => setImportOpen(true)}>
            Import CSV
          </Button>
          <Button onClick={() => setAddOpen(true)}>+ New client</Button>
          <HelpHint align="right" text="One client can have several pets and a second contact, such as a partner." />
        </div>
      </header>

      <label className="flex h-11 w-full max-w-md items-center max-lg:max-w-none gap-2.5 rounded-xl border border-border bg-white px-3.5 text-ink-muted">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          type="search"
          aria-label="Search clients"
          placeholder="Search by pet, owner or phone"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="min-w-0 flex-grow border-0 bg-transparent text-sm text-ink outline-none"
        />
      </label>

      {loading && <p className="text-sm text-ink-muted">Loading…</p>}

      {!loading && filtered.length === 0 && (
        <div className="rounded-[18px] border border-dashed border-border p-8 text-center text-sm text-ink-muted">
          {households.length === 0
            ? 'No clients yet. Add your first one, or import a client list from CSV.'
            : 'No clients match your search.'}
        </div>
      )}

      <ul className="flex flex-col overflow-hidden rounded-[18px] border border-border bg-white">
        {filtered.map((household) => {
          // Show whichever contact was searched for, if that's how they were found.
          const contact =
            household.contacts.find((c) => isPhoneMatch(c.phoneE164, q) || (q && c.name.toLowerCase().includes(q.toLowerCase()))) ??
            household.contacts[0]
          const petNames = petNamesByHousehold.get(household.id) ?? []
          const avatar = avatarColorFor(household.displayName)
          return (
            <li key={household.id} className="border-b border-border-soft last:border-b-0">
              <Link
                to={`/households/${household.id}`}
                className="flex items-center gap-3.5 px-4 py-3 no-underline hover:bg-page"
              >
                <span
                  aria-hidden="true"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-serif text-lg leading-none"
                  style={{ background: avatar.bg, color: avatar.text }}
                >
                  {household.displayName.charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0 flex-grow">
                  <p className="font-medium text-ink">
                    <Highlight text={household.displayName} search={q} />
                  </p>
                  <p className="text-sm text-ink-muted">
                    {petNames.length > 0 ? <Highlight text={petNames.join(', ')} search={q} /> : 'No pets yet'}
                    {contact && contact.name !== household.displayName && (
                      <>
                        {' · '}
                        <Highlight text={contact.name} search={q} />
                      </>
                    )}
                    {contact && (
                      <>
                        {' · '}
                        <span className={`whitespace-nowrap ${isPhoneMatch(contact.phoneE164, q) ? 'rounded-[3px] bg-warn-soft' : ''}`}>
                          {formatPhoneForDisplay(contact.phoneE164)}
                        </span>
                      </>
                    )}
                  </p>
                </div>
              </Link>
            </li>
          )
        })}
      </ul>

      <NewClientModal bizId={bizId} open={addOpen} onClose={() => setAddOpen(false)} />
      <CsvImportModal bizId={bizId} open={importOpen} onClose={() => setImportOpen(false)} />
    </div>
  )
}
