import { useEffect, useRef } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'
import { useBusiness } from '../../contexts/BusinessContext'
import { useDemoMode } from '../../contexts/DemoModeContext'
import { useFreshDemoDates } from '../../hooks/useFreshDemoDates'
import ResetDemoDataButton from './ResetDemoDataButton'

// Icon paths copied from the design mockup (Main.dc.html's sidebar) for
// exact visual parity — 24x24 viewBox, 1.7 stroke, round caps/joins.
const ICONS = {
  today: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  calendar: 'M3 9.5h18M8 2.5v4M16 2.5v4',
  households: 'M2.5 20a6.5 6.5 0 0 1 13 0',
} as const

// Only nav items whose screen actually exists in this Phase 1 build.
// PLAN.md's mockup also shows Messages, which comes with Phase 2; a nav link
// that goes nowhere is worse than a shorter sidebar for now.
const NAV_ITEMS = [
  { to: '/', label: 'Today', end: true, icon: ICONS.today },
  { to: '/calendar', label: 'Calendar', end: false, icon: 'calendar-rect' },
  { to: '/households', label: 'Clients', end: false, icon: 'households-full' },
]

/** On a phone these open from Today, so the bottom menu isn't crowded. */
const SIDE_ONLY_ITEMS = [
  { to: '/money', label: 'Money', end: false, icon: 'money' },
  { to: '/settings', label: 'Settings', end: false, icon: 'M4 7h8M16.5 7H20M4 17h3.5M12 17h8M14.2 4.8a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4zM9.8 14.8a2.2 2.2 0 1 1 0 4.4 2.2 2.2 0 0 1 0-4.4z' },
]

/** A button in the phone's bottom menu. */
const TAB =
  'flex h-[54px] flex-col items-center justify-center gap-1 rounded-xl text-[13px] font-medium no-underline [&_svg]:h-[22px] [&_svg]:w-[22px]'

function NavIcon({ name }: { name: string }) {
  if (name === 'money') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="2.5" y="6" width="19" height="12" rx="2" />
        <circle cx="12" cy="12" r="2.6" />
        <path d="M6 12h.01M18 12h.01" />
      </svg>
    )
  }
  if (name === 'calendar-rect') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="4.5" width="18" height="16.5" rx="2" />
        <path d={ICONS.calendar} />
      </svg>
    )
  }
  if (name === 'households-full') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="9" cy="8" r="3.5" />
        <path d={ICONS.households} />
        <path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 14.2A6.5 6.5 0 0 1 21.5 20" />
      </svg>
    )
  }
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={name} />
    </svg>
  )
}

export default function AppLayout() {
  const { business } = useBusiness()
  const { user, signOutUser } = useAuth()
  const { isDemoReadOnly, exitReadOnlyDemo } = useDemoMode()
  useFreshDemoDates()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const mainRef = useRef<HTMLElement>(null)
  useEffect(() => {
    // No return value: newer browsers return a promise here, which React would try to run as clean-up.
    mainRef.current?.scrollTo(0, 0)
  }, [pathname])

  const ownerInitial = (user?.email ?? '?').charAt(0).toUpperCase()

  async function handleSignOut() {
    exitReadOnlyDemo()
    await signOutUser()
  }

  // Signing up needs to actually land on the signup form — but /signup
  // redirects a signed-in user straight back here (RedirectIfSignedIn), and
  // right now that's the demo account. So sign out of it first.
  async function handleSignUpFromDemo() {
    await handleSignOut()
    navigate('/signup')
  }

  return (
    <div className="flex h-dvh overflow-hidden max-lg:flex-col bg-page text-ink font-sans text-sm">
      <nav aria-label="Main" className="flex w-[248px] shrink-0 flex-col gap-[30px] border-r border-border bg-sidebar px-[18px] pb-[22px] pt-[30px] max-lg:hidden">
        <div className="flex flex-col gap-1 px-3">
          <div className="font-serif text-[32px] leading-none tracking-tight">Slotted</div>
          <div className="text-[12.5px] text-ink-muted">{business?.name ?? '…'}</div>
        </div>

        <div className="flex flex-col gap-[3px]">
          {[...NAV_ITEMS, ...SIDE_ONLY_ITEMS].map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex h-10 items-center gap-3 rounded-[10px] px-3 text-[14.5px] font-medium no-underline ${
                  isActive
                    ? 'bg-white text-ink shadow-[0_1px_2px_rgba(28,26,23,0.06),0_0_0_1px_#E5DFD4]'
                    : 'text-ink-dim'
                }`
              }
            >
              <NavIcon name={item.icon} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </div>

        <div className="grow" />

        {business?.isDemo && !isDemoReadOnly && <ResetDemoDataButton />}

        <div className="flex flex-col gap-1.5 rounded-[14px] border border-border bg-white p-3.5">
          <div className="flex items-center gap-2 text-[12.5px] font-medium text-ink-dim">
            <span className="h-[7px] w-[7px] rounded-full bg-border" />
            Texting isn't set up yet
          </div>
          <div className="text-xs leading-snug text-ink-muted">
            Texting your clients is coming later.
          </div>
        </div>

        <div className="flex items-center gap-2.5 rounded-lg px-1.5 py-1">
          <span
            aria-hidden="true"
            className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full bg-accent-pale font-serif text-[17px] leading-none text-accent"
          >
            {ownerInitial}
          </span>
          <span className="flex min-w-0 flex-col gap-px">
            <span className="truncate text-[13.5px] font-medium">{user?.email}</span>
            <span className="text-xs text-ink-muted">
              Owner{business?.subscriptionStatus === 'trialing' ? ' · Trial' : ''}
            </span>
          </span>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="ml-auto shrink-0 text-xs font-medium text-ink-muted hover:text-ink"
          >
            Sign out
          </button>
        </div>
      </nav>

      <main ref={mainRef} className="min-w-0 grow overflow-y-auto px-10 py-8 max-lg:min-h-0 max-lg:px-4 max-lg:pb-7 max-lg:pt-[max(16px,env(safe-area-inset-top))]">
        {isDemoReadOnly && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-accent/30 bg-accent-pale px-4 py-3 text-sm text-accent-soft-text">
            <span>
              <strong className="font-semibold">You're looking around a shared demo.</strong> Forms work
              like normal, but nothing you enter here is actually saved.
            </span>
            <button
              type="button"
              onClick={() => void handleSignUpFromDemo()}
              className="shrink-0 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white"
            >
              Sign up to start your own shop
            </button>
          </div>
        )}
        <Outlet />
        {pathname === '/' && (
          <div className="mt-6 flex items-center justify-between gap-3 text-ink-muted lg:hidden">
            <span className="min-w-0 truncate">
              {business?.name} · {user?.email}
            </span>
            <Link to="/settings" className="ml-auto flex h-11 shrink-0 items-center px-1 font-medium text-accent">
              Settings
            </Link>
            <button type="button" onClick={() => void handleSignOut()} className="h-11 shrink-0 px-1 font-medium text-accent">
              Sign out
            </button>
          </div>
        )}
      </main>

      <nav
        aria-label="Main"
        className="grid shrink-0 grid-cols-4 border-t border-border bg-white px-1.5 pb-[max(8px,env(safe-area-inset-bottom))] pt-1.5 lg:hidden"
      >
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) => `${TAB} ${isActive ? 'bg-accent-soft font-semibold text-accent' : 'text-ink-muted'}`}
          >
            <NavIcon name={item.icon} />
            {item.label}
          </NavLink>
        ))}
        <button
          type="button"
          onClick={() => navigate('/calendar', { state: { book: { householdId: '', petIds: [] } } })}
          className={`${TAB} text-ink-muted`}
        >
          <NavIcon name="M12 5v14M5 12h14" />
          Book
        </button>
      </nav>
    </div>
  )
}
