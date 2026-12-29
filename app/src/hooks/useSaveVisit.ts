import { deleteField, serverTimestamp, updateDoc } from 'firebase/firestore'
import { useBusiness } from '../contexts/BusinessContext'
import { useDemoMode } from '../contexts/DemoModeContext'
import { appointmentDoc } from '../firebase/firestore'
import type { Appointment } from '../types/models'

/** A field given as undefined is taken off the visit. */
export type VisitChange = Partial<
  Pick<Appointment, 'status' | 'startAt' | 'endAt' | 'payment' | 'confirmedAt' | 'remindedAt' | 'remindedBy'>
>

/** Saves a change to a visit, or keeps it in this browser for someone trying the demo. */
export function useSaveVisit() {
  const { business } = useBusiness()
  const { isDemoReadOnly, changeDemoVisit } = useDemoMode()

  return async (visit: Appointment, change: VisitChange) => {
    if (isDemoReadOnly) {
      changeDemoVisit({ ...visit, ...change })
      return
    }
    const fields = Object.fromEntries(Object.entries(change).map(([key, value]) => [key, value ?? deleteField()]))
    await updateDoc(appointmentDoc(business!.id, visit.id), { ...fields, updatedAt: serverTimestamp() })
  }
}
