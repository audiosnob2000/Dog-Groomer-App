import { type ReactNode, createContext, useContext, useEffect, useRef, useState } from 'react'
import Button from './Button'

interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  wide?: boolean
  /** Something was typed that closing would lose, so ask first. */
  changed?: boolean
  /** A save is running: a stray tap on the background shouldn't hide how it went. */
  saving?: boolean
}

/** Long enough that a double tap on the button that opened this can't also close it. */
const DOUBLE_TAP_MS = 500

const CloseContext = createContext<() => void>(() => {})

export default function Modal(props: ModalProps) {
  if (!props.open) return null
  return <OpenModal {...props} />
}

function OpenModal({ onClose, title, children, wide = false, changed = false, saving = false }: ModalProps) {
  const [asking, setAsking] = useState(false)
  const typingIn = useRef<HTMLElement | null>(null)
  const settled = useRef(false)
  const pressedBackground = useRef(false)

  function close() {
    // Once it's being saved there's nothing left to throw away.
    if (!changed || saving) return onClose()
    typingIn.current = document.activeElement as HTMLElement | null
    setAsking(true)
  }

  function keepEditing() {
    setAsking(false)
    // The form can't take focus until it's back in use.
    requestAnimationFrame(() => typingIn.current?.focus())
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      settled.current = true
    }, DOUBLE_TAP_MS)
    return () => clearTimeout(timer)
  }, [])

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      if (asking) keepEditing()
      else close()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  })

  return (
    <CloseContext value={close}>
      <div
        data-testid="modal-background"
        className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/40 sm:px-4 sm:py-10"
        // Selecting text and letting go outside the form also counts as a click
        // here, so the press has to start on the background too.
        onPointerDown={(e) => {
          pressedBackground.current = settled.current && e.target === e.currentTarget
        }}
        onClick={(e) => {
          if (pressedBackground.current && e.target === e.currentTarget && !saving) close()
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={title}
          inert={asking}
          className={`w-full ${wide ? 'max-w-2xl' : 'max-w-md'} bg-white px-4 pb-6 pt-3 max-sm:min-h-full sm:rounded-2xl sm:border sm:border-border sm:p-6 sm:shadow-xl`}
        >
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-serif text-xl font-normal text-ink max-sm:text-[32px] max-sm:leading-tight">{title}</h2>
            <button
              type="button"
              onClick={close}
              aria-label="Close"
              className="text-ink-muted hover:text-ink max-sm:-mr-3 max-sm:h-11 max-sm:w-11 max-sm:text-lg"
            >
              ✕
            </button>
          </div>
          {children}
        </div>
      </div>
      {asking && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-ink/40 p-4">
          <div role="alertdialog" aria-modal="true" aria-label="Throw away what you typed?" className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
            <h2 className="m-0 text-lg font-semibold text-ink">Throw away what you typed?</h2>
            <p className="mt-1 text-[15px] text-ink-dim">It hasn’t been saved.</p>
            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <Button type="button" variant="danger" onClick={onClose}>
                Throw away
              </Button>
              <Button type="button" autoFocus onClick={keepEditing}>
                Keep editing
              </Button>
            </div>
          </div>
        </div>
      )}
    </CloseContext>
  )
}

/** A form's buttons. On a phone they stay at the bottom of the screen. */
export function ModalFooter({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap justify-end gap-2 max-sm:sticky max-sm:bottom-0 max-sm:z-10 max-sm:-mx-4 max-sm:-mb-6 max-sm:border-t max-sm:border-border max-sm:bg-white max-sm:px-4 max-sm:pb-[max(12px,env(safe-area-inset-bottom))] max-sm:pt-3">
      {children}
    </div>
  )
}

/** Closes the form the same way the ✕ does. Phones only show the ✕. */
export function CancelButton() {
  const close = useContext(CloseContext)
  return (
    <Button type="button" variant="ghost" className="max-sm:hidden" onClick={close}>
      Cancel
    </Button>
  )
}
