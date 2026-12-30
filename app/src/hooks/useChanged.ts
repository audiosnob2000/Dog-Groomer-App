import { useState } from 'react'

/** Whether a form's answers are different from when it opened. Pass plain values only. */
export function useChanged(answers: unknown): boolean {
  const now = JSON.stringify(answers)
  const [atStart] = useState(now)
  return now !== atStart
}
