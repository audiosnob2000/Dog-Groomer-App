import { type ReactNode, useEffect } from 'react'

interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  wide?: boolean
}

export default function Modal({ open, onClose, title, children, wide = false }: ModalProps) {
  useEffect(() => {
    if (!open) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/40 sm:px-4 sm:py-10">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`w-full ${wide ? 'max-w-2xl' : 'max-w-md'} bg-white px-4 pb-6 pt-3 max-sm:min-h-full sm:rounded-2xl sm:border sm:border-border sm:p-6 sm:shadow-xl`}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-serif text-xl font-normal text-ink max-sm:text-[32px] max-sm:leading-tight">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="text-ink-muted hover:text-ink max-sm:-mr-3 max-sm:h-11 max-sm:w-11 max-sm:text-lg"
          >
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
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
