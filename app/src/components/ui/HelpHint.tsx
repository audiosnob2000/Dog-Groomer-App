import { useEffect, useRef, useState } from 'react'
import { useDemoMode } from '../../contexts/DemoModeContext'

interface HelpHintProps {
  text: string
  /** Tweak when the default (below, left-aligned) bubble would run off-screen. */
  align?: 'left' | 'right'
}

/**
 * A small "?" badge that shows an explanatory tooltip on hover or click —
 * only rendered in "Try the demo" read-only mode (see DemoModeContext).
 * Real paying customers already know the app; this is onboarding for a
 * prospect clicking around for the first time, not permanent UI chrome.
 */
export default function HelpHint({ text, align = 'left' }: HelpHintProps) {
  const { isDemoReadOnly } = useDemoMode()
  const [hovering, setHovering] = useState(false)
  const [pinned, setPinned] = useState(false)
  const wrapperRef = useRef<HTMLSpanElement>(null)

  const open = hovering || pinned

  useEffect(() => {
    if (!pinned) return
    function onDocPointerDown(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setPinned(false)
      }
    }
    document.addEventListener('mousedown', onDocPointerDown)
    return () => document.removeEventListener('mousedown', onDocPointerDown)
  }, [pinned])

  if (!isDemoReadOnly) return null

  return (
    <span
      ref={wrapperRef}
      className="relative inline-flex"
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
    >
      <button
        type="button"
        aria-label="Help"
        aria-expanded={open}
        onClick={() => setPinned((p) => !p)}
        className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border border-placeholder bg-white text-[11px] font-semibold text-ink-muted"
      >
        ?
      </button>
      {open && (
        <div
          role="tooltip"
          className={`absolute top-full z-20 mt-2 w-64 rounded-xl bg-ink px-3.5 py-3 text-[12.5px] leading-relaxed text-dark-text shadow-lg ${
            align === 'left' ? 'left-0' : 'right-0'
          }`}
        >
          <span
            className={`absolute -top-1.5 h-3 w-3 rotate-45 bg-ink ${align === 'left' ? 'left-3' : 'right-3'}`}
          />
          {text}
        </div>
      )}
    </span>
  )
}
