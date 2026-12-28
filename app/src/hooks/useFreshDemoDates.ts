import { useEffect } from 'react'
import { useBusiness } from '../contexts/BusinessContext'
import { isDemoBusiness, refreshDemoDates } from '../lib/demoDates'

/** Brings the demo account's calendar up to today when it's opened, or come back to on a later day. */
export function useFreshDemoDates() {
  const { business } = useBusiness()
  const demoBizId = business && isDemoBusiness(business) ? business.id : null

  useEffect(() => {
    if (!demoBizId) return
    const refresh = () => {
      if (document.visibilityState !== 'visible') return
      // Worst case the demo shows older dates; never block the app over it.
      refreshDemoDates(demoBizId).catch((err) => console.warn('[demo] could not update the demo dates:', err))
    }
    refresh()
    document.addEventListener('visibilitychange', refresh)
    return () => document.removeEventListener('visibilitychange', refresh)
  }, [demoBizId])
}
