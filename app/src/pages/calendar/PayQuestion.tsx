import { useState } from 'react'
import { dollarsToCents, formatCents } from '../../lib/money'

const TIPS = [0, 500, 1000, 1500, 2000]
const METHODS = [['cash', 'Cash'], ['card', 'Card'], ['other', 'Other']] as const

interface PayQuestionProps {
  price: number // cents
  disabled: boolean
  onPay: (method: 'cash' | 'card' | 'other', tip: number) => void
}

/** Any tip, then how they paid. "No tip" starts picked, so most visits are still one tap. */
export default function PayQuestion({ price, disabled, onPay }: PayQuestionProps) {
  const [picked, setPicked] = useState<number | 'own'>(0)
  const [own, setOwn] = useState('')
  const tip = picked === 'own' ? dollarsToCents(own) : picked

  const tipButton = (isPicked: boolean) =>
    `h-12 rounded-xl border font-semibold ${
      isPicked ? 'border-accent bg-accent-soft text-accent-soft-text ring-1 ring-accent' : 'border-border bg-white hover:bg-page'
    }`

  return (
    <>
      <div role="group" aria-label="Any tip?">
        <h3 className="mb-2 mt-0 text-[15px] font-semibold">Any tip?</h3>
        <div className="grid grid-cols-3 gap-2">
          {TIPS.map((cents) => (
            <button key={cents} type="button" aria-pressed={picked === cents} onClick={() => setPicked(cents)} className={tipButton(picked === cents)}>
              {cents ? `$${cents / 100}` : 'No tip'}
            </button>
          ))}
          <button type="button" aria-label="Other amount" aria-pressed={picked === 'own'} onClick={() => setPicked('own')} className={tipButton(picked === 'own')}>
            Other
          </button>
        </div>
        {picked === 'own' && (
          <label className="mt-2.5 flex items-center gap-2 font-semibold">
            $
            <input
              autoFocus
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              aria-label="Tip amount"
              placeholder="Tip amount"
              value={own}
              onChange={(e) => setOwn(e.target.value)}
              className="h-12 min-w-0 flex-grow rounded-xl border border-border bg-white px-3 text-base font-normal focus:border-accent"
            />
          </label>
        )}
      </div>
      <div className="mb-3 mt-4 flex items-baseline justify-between gap-3 border-t border-border pt-3.5">
        <h3 className="m-0 text-[15px] font-semibold">How did they pay?</h3>
        <span data-testid="pay-total" className="font-serif text-[34px] leading-none">
          {formatCents(price + tip)}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {METHODS.map(([method, label]) => (
          <button
            key={method}
            type="button"
            disabled={disabled}
            onClick={() => onPay(method, tip)}
            className="h-[54px] rounded-xl bg-accent text-[17px] font-semibold text-white hover:bg-accent-dark disabled:opacity-60"
          >
            {label}
          </button>
        ))}
      </div>
    </>
  )
}
