import { forwardRef, type ReactNode } from 'react'
import type { Flag } from '../../shared/toolkit'
import { Icon } from '../components/Icon'

/** A price box: "$" prefix, the decimal keypad on iPhone, 16px+ so Safari never zooms. */
export const MoneyInput = forwardRef<
  HTMLInputElement,
  { id: string; value: string; onChange: (v: string) => void; label: string; placeholder?: string; invalid?: boolean; hint?: ReactNode }
>(function MoneyInput({ id, value, onChange, label, placeholder = '0.00', invalid, hint }, ref) {
  return (
    <div className="fi">
      <label className="fi__label" htmlFor={id}>
        {label}
      </label>
      <div className={`tk-money ${invalid ? 'is-invalid' : ''}`}>
        <span aria-hidden="true">$</span>
        <input
          ref={ref}
          id={id}
          className="tk-money__input"
          inputMode="decimal"
          enterKeyHint="done"
          autoComplete="off"
          value={value}
          placeholder={placeholder}
          aria-invalid={invalid || undefined}
          onChange={(e) => onChange(e.target.value.replace(/[^0-9.,$]/g, ''))}
        />
      </div>
      {hint && <div className="fi__help">{hint}</div>}
    </div>
  )
})

/** One-tap choices: large buttons, one selected. */
export function Pick<T extends string>({
  label,
  options,
  value,
  onChange,
  className = '',
}: {
  label: string
  options: { value: T; label: ReactNode }[]
  value: T | undefined
  onChange: (v: T) => void
  className?: string
}) {
  return (
    <div className="fi">
      <span className="fi__label" id={`pick-${label.replace(/\W+/g, '-').toLowerCase()}`}>
        {label}
      </span>
      <div className={`tk-pick ${className}`} role="group" aria-labelledby={`pick-${label.replace(/\W+/g, '-').toLowerCase()}`}>
        {options.map((o) => (
          <button key={o.value} type="button" className={`tk-pick__opt ${value === o.value ? 'is-on' : ''}`} aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Internal checks, in words with a shape. Never rendered in Parent View. */
export function Flags({ flags, className = '' }: { flags: Flag[]; className?: string }) {
  if (!flags.length) return null
  return (
    <ul className={`tk-flags ${className}`}>
      {flags.map((f, i) => (
        <li key={i} className={`tk-flag tk-flag--${f.level}`}>
          <Icon name={f.level === 'warn' ? 'warning' : 'info'} size={15} />
          <span>{f.text}</span>
        </li>
      ))}
    </ul>
  )
}

export const fmtDay = (ymd: string) => new Date(ymd + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
