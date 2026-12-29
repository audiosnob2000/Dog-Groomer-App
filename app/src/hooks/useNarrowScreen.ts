import { useSyncExternalStore } from 'react'

/** Same widths as Tailwind's `sm` and `lg`: under 640px is a phone, under 1024px uses the bottom menu. */
const WIDTHS = { phone: '(max-width: 639.98px)', compact: '(max-width: 1023.98px)' }

export function useNarrowScreen(size: keyof typeof WIDTHS): boolean {
  const media = window.matchMedia(WIDTHS[size])
  return useSyncExternalStore(
    (onChange) => {
      media.addEventListener('change', onChange)
      return () => media.removeEventListener('change', onChange)
    },
    () => media.matches,
  )
}
