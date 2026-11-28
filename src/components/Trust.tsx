import type { Entity, Status } from '../../shared/types'
import { fmtDate } from '../lib/meta'
import { StatusGlyph } from './ui'

/**
 * What an employee needs to know about trust, in words: three states, not four.
 * Verified · Not verified (first-hand or unconfirmed) · Not current.
 * Colour always comes with a shape (StatusGlyph) and a sentence.
 */
export function trustOf(status: Status, lastVerifiedAt?: string) {
  switch (status) {
    case 'verified':
      return {
        tone: 'verified',
        label: 'Verified',
        detail: lastVerifiedAt ? `Checked against an authorized source on ${fmtDate(lastVerifiedAt)}.` : 'Checked against an authorized source.',
      }
    case 'observed':
      return { tone: 'firsthand', label: 'Not verified · first-hand', detail: 'From first-hand experience on the floor, not official policy. Confirm with a lead before quoting it.' }
    case 'unverified':
      return { tone: 'caution', label: 'Not verified', detail: 'Not confirmed against an authorized source. Confirm with a lead before telling a customer.' }
    case 'outdated':
      return { tone: 'stale', label: 'Not current', detail: 'Kept for reference only. It may no longer apply — don’t quote it.' }
  }
}

/**
 * `status` overrides the entity's own status — e.g. an answer shown at the
 * weaker trust of the program terms it relies on; `why` says so in words.
 */
export function TrustStrip({ entity, status, why }: { entity: Pick<Entity, 'status' | 'lastVerifiedAt' | 'illustrative'>; status?: Status; why?: string }) {
  const s = status ?? entity.status
  const t = trustOf(s, s === entity.status ? entity.lastVerifiedAt : undefined)
  return (
    <div className={`trust trust--${t.tone}`} role="note" aria-label={`Trust: ${t.label}`}>
      <StatusGlyph status={s} size={16} />
      <div>
        <b className="trust__label">{t.label}</b>
        <span className="trust__detail">{t.detail}</span>
        {why && <span className="trust__detail trust__illus">{why}</span>}
        {entity.illustrative && <span className="trust__detail trust__illus">Illustrative example — not a real procedure.</span>}
      </div>
    </div>
  )
}

const SHORT: Record<Status, string> = { verified: 'Verified', observed: 'First-hand', unverified: 'Unverified', outdated: 'Not current' }

/** Compact trust marker for lists: shape + one plain word, never an abbreviation. */
export function TrustBadge({ status }: { status: Status }) {
  return (
    <span className={`status status--${status} trustbadge`} title={trustOf(status).detail}>
      <StatusGlyph status={status} />
      {SHORT[status]}
    </span>
  )
}
