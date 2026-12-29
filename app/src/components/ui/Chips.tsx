import type { ReactNode } from 'react'

export function Chips({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>
}

export function Chip({
  children,
  pressed,
  ...rest
}: {
  children: ReactNode
  pressed?: boolean
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      {...rest}
      className={`h-11 rounded-full border px-4 font-medium disabled:opacity-60 ${
        pressed ? 'border-accent bg-accent text-white' : 'border-border bg-white hover:bg-page'
      }`}
    >
      {children}
    </button>
  )
}
