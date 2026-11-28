import { Link } from 'react-router-dom'
import type { Status } from '../../shared/types'
import { KIND_LABEL, snippet, type ResultKind, type SearchHit } from '../lib/search'
import { Icon } from './Icon'
import { StatusBadge } from './ui'

export const KIND_ICON: Record<ResultKind, string> = {
  answer: 'question',
  program: 'calendar',
  department: 'peaks',
  section: 'layers',
  workflow: 'flow',
  step: 'flow',
  system: 'system',
  equipment: 'wrench',
  glossary: 'book',
  note: 'question',
  source: 'layers',
}

export function Highlight({ text, terms }: { text: string; terms: string[] }) {
  if (!terms.length || !text) return <>{text}</>
  const re = new RegExp(`(${terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi')
  const parts = text.split(re)
  return (
    <>
      {parts.map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : p))}
    </>
  )
}

/** Search hits as tappable rows: type and where it lives, the title, a matching excerpt, trust state. */
export function ResultList({ hits, active = -1, label }: { hits: SearchHit[]; active?: number; label?: string }) {
  return (
    <ol className="results" aria-live="polite" aria-label={label}>
      {hits.map((h, i) => (
        <li key={h.id}>
          <Link to={h.href} className={`result result--${h.kind} ${i === active ? 'is-active' : ''}`} viewTransition>
            <span className={`result__icon result__icon--${h.kind}`}>
              <Icon name={KIND_ICON[h.kind]} size={16} />
            </span>
            <span className="result__main">
              <span className="result__where">
                {KIND_LABEL[h.kind]}
                {h.where ? ` · ${h.where}` : ''}
              </span>
              <span className="result__title">
                <Highlight text={h.title} terms={h.terms} />
              </span>
              {h.body && (
                <span className="result__snip">
                  <Highlight text={snippet(h.body, h.terms)} terms={h.terms} />
                </span>
              )}
            </span>
            {h.status && <StatusBadge status={h.status as Status} compact />}
          </Link>
        </li>
      ))}
    </ol>
  )
}
