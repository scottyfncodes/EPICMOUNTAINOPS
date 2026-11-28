import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from './Icon'

export interface Choice {
  key: string
  to: string
  title: ReactNode
  detail?: ReactNode
  /** Leading mark: an icon, an emblem. */
  lead?: ReactNode
  /** Trailing state, e.g. a trust badge. */
  trail?: ReactNode
}

/**
 * The one narrowing control: large, clearly labelled rows, the whole row a
 * target. Used for every "pick where you are" screen so they read the same.
 */
export function ChoiceList({ items, label, className = '' }: { items: Choice[]; label?: string; className?: string }) {
  if (!items.length) return null
  return (
    <ul className={`picklist ${className}`} aria-label={label}>
      {items.map((c) => (
        <li key={c.key}>
          <Link to={c.to} className="pick" viewTransition>
            {c.lead && <span className="pick__lead">{c.lead}</span>}
            <span className="pick__body">
              <span className="pick__title">{c.title}</span>
              {c.detail && <span className="pick__detail">{c.detail}</span>}
            </span>
            {c.trail && <span className="pick__trail">{c.trail}</span>}
            <Icon name="chevron" size={18} className="pick__chev" />
          </Link>
        </li>
      ))}
    </ul>
  )
}
