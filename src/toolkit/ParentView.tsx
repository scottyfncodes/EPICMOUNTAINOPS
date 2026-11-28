import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { money, packageTotals, tradeCredit, tradeLabel, type QuoteLine, type QuotePackage } from '../../shared/toolkit'
import { Icon } from '../components/Icon'
import { useToolkit } from '../lib/toolkit'

/** "Used · 130" — leaving out the condition when the name already says it. */
export function lineDetail(l: QuoteLine, extra?: string): string {
  const cond = l.condition === 'used' ? 'Used' : 'New'
  const named = new RegExp(`\\b${cond}\\b`, 'i').test(l.name)
  return [named ? null : cond, l.size, extra].filter(Boolean).join(' · ')
}

/**
 * The customer-facing estimate. A local presentation mode over the builder —
 * no URL, nothing to share or bookmark. Shows only what a parent needs:
 * equipment and prices, each trade-in credit, the savings and the estimated
 * out-of-pocket before tax. No SKUs, flags, dates, policy or editing.
 */
export function ParentView({ onClose, onFresh }: { onClose: () => void; onFresh: () => void }) {
  const { quote, policy } = useToolkit()
  const heading = useRef<HTMLHeadingElement>(null)
  const packages = quote.packages.filter((p) => p.lines.length)
  const credits = quote.tradeIns.map((t) => ({ t, r: tradeCredit(t, policy) }))
  const pending = credits.some((c) => c.r.cents === null)
  const totals = packages.map((p) => packageTotals(p, quote.tradeIns, policy))
  const two = packages.length === 2
  const date = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })

  useEffect(() => {
    heading.current?.focus()
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  const card = (p: QuotePackage, i: number) => {
    const t = totals[i]
    const leftover = t.credits - t.appliedCredits
    return (
      <article key={p.id} className="pv-card" aria-labelledby={`pv-${p.id}`}>
        {two ? (
          <h2 className="pv-card__name" id={`pv-${p.id}`}>
            {p.name}
          </h2>
        ) : (
          <h2 className="sr-only" id={`pv-${p.id}`}>
            Your estimate
          </h2>
        )}
        <h3 className="pv-label">Equipment</h3>
        <ul className="pv-list">
          {p.lines.map((l) => (
            <li key={l.id} className="pv-row">
              <span className="pv-row__name">
                {l.name}
                {lineDetail(l) && <small>{lineDetail(l)}</small>}
              </span>
              <span className="pv-num">{money(l.priceCents)}</span>
            </li>
          ))}
        </ul>
        <div className="pv-row pv-row--sum">
          <span>Subtotal</span>
          <span className="pv-num">{money(t.subtotal)}</span>
        </div>

        {credits.length > 0 && (
          <>
            <h3 className="pv-label">Trade-in credit</h3>
            <ul className="pv-list">
              {credits.map(({ t: tr, r }) => (
                <li key={tr.id} className="pv-row pv-row--credit">
                  <span className="pv-row__name">{tradeLabel(tr)}</span>
                  <span className="pv-num">{r.cents !== null ? `−${money(r.cents)}` : <em>To be confirmed</em>}</span>
                </li>
              ))}
            </ul>
            {t.appliedCredits > 0 && (
              <div className="pv-row pv-row--sum pv-row--save">
                <span>Total trade-in savings</span>
                <span className="pv-num">−{money(t.appliedCredits)}</span>
              </div>
            )}
            {leftover > 0 && <p className="pv-note">Remaining trade-in credit of {money(leftover)} — to be confirmed.</p>}
          </>
        )}

        <div className="pv-total">
          <span className="pv-total__label">
            Estimated out-of-pocket
            <small>before tax</small>
          </span>
          <span className="pv-total__amt" data-testid="parent-total">
            {money(t.total)}
          </span>
        </div>
      </article>
    )
  }

  const diff = two ? totals[1].total - totals[0].total : 0

  return createPortal(
    <div className="pv" role="dialog" aria-modal="true" aria-labelledby="pv-title">
      <div className="pv__bar">
        <button className="pv__btn" onClick={onClose}>
          <Icon name="back" size={20} /> Edit quote
        </button>
        <button className="pv__btn pv__btn--quiet" onClick={onFresh}>
          <Icon name="plus" size={18} /> New quote
        </button>
      </div>
      <div className="pv__page">
        <header className="pv__head">
          <p className="pv__eyebrow">Junior Trade</p>
          <h1 className="pv__title" id="pv-title" tabIndex={-1} ref={heading}>
            Equipment estimate
          </h1>
          <p className="pv__date">{date}</p>
        </header>

        {two && (
          <div className="pv-compare" aria-label="Compare options">
            {packages.map((p, i) => (
              <div key={p.id} className="pv-compare__opt">
                <span className="pv-compare__name">{p.name}</span>
                <span className="pv-compare__amt">{money(totals[i].total)}</span>
                <span className="pv-compare__sub">estimated, before tax</span>
              </div>
            ))}
            {diff !== 0 && (
              <p className="pv-compare__diff">
                {diff > 0 ? packages[1].name : packages[0].name} is {money(Math.abs(diff))} more
              </p>
            )}
          </div>
        )}

        <div className={`pv-cards ${two ? 'pv-cards--two' : ''}`}>{packages.map(card)}</div>

        <footer className="pv__foot">
          <p>
            <b>Unofficial estimate, before tax.</b> Prices and trade-in credit are confirmed at checkout.
            {pending ? ' Trade-in credit marked “to be confirmed” is not included in the total.' : ''}
          </p>
        </footer>
      </div>
    </div>,
    document.body,
  )
}
