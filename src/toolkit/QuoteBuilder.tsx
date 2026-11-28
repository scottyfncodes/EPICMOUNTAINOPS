import { useState } from 'react'
import { ChoiceList } from '../components/Choices'
import { Icon } from '../components/Icon'
import { ToolStrip } from './screening/parts'
import { lineFlags, localToday, money, packageTotals, tradeCredit, tradeLabel, type QuoteLine, type TradeIn } from '../../shared/toolkit'
import { useStore } from '../lib/store'
import { useToolkit } from '../lib/toolkit'
import { lineDetail, ParentView } from './ParentView'
import { LineSheet, TradeSheet } from './Sheets'

/**
 * JR Trade quote: replacement equipment, incoming trade-ins, the running
 * total, and one prominent way to show the parent. Useful with an empty
 * catalog: every line can be entered by hand.
 */
export function QuoteBuilder() {
  const tk = useToolkit()
  const { canEdit } = useStore()
  const { quote, policy, active } = tk
  const [lineSheet, setLineSheet] = useState<{ line: QuoteLine | null } | null>(null)
  const [tradeSheet, setTradeSheet] = useState<{ trade: TradeIn | null } | null>(null)
  const [parent, setParent] = useState(false)
  const [renaming, setRenaming] = useState<number | null>(null)
  const today = localToday()

  const pkg = quote.packages[active]
  const two = quote.packages.length > 1
  const totals = packageTotals(pkg, quote.tradeIns, policy)
  const results = quote.tradeIns.map((t) => tradeCredit(t, policy))
  const attention =
    pkg.lines.reduce((n, l) => n + (lineFlags(l, today).some((f) => f.level === 'warn') ? 1 : 0), 0) +
    results.filter((r) => r.kind === 'unresolved' || r.flags.some((f) => f.level === 'warn')).length +
    (totals.creditsExceed ? 1 : 0)
  const empty = !pkg.lines.length && !quote.tradeIns.length && !two

  const fresh = () => {
    if (!empty && !confirm('Start a fresh quote? This clears the current one from this device.')) return
    tk.reset()
    setParent(false)
  }

  return (
    <div className="page page--narrow tk">
      <ToolStrip />
      <header className="tk-head">
        <div>
          <p className="kicker">JR Trades toolkit</p>
          <h1 className="tk-head__title">Trade quote</h1>
        </div>
        {!empty && (
          <button className="btn btn--ghost btn--small" onClick={fresh}>
            <Icon name="plus" size={16} /> New quote
          </button>
        )}
      </header>

      {two && (
        <div className="tk-options" role="tablist" aria-label="Package options">
          {quote.packages.map((p, i) => {
            const t = packageTotals(p, quote.tradeIns, policy)
            return (
              <button key={p.id} role="tab" aria-selected={i === active} className={`tk-option ${i === active ? 'is-on' : ''}`} onClick={() => tk.setActive(i)}>
                <span className="tk-option__name">{p.name}</span>
                <span className="tk-option__total">{money(t.total)}</span>
              </button>
            )
          })}
        </div>
      )}

      <section className="tk-sec" aria-labelledby="h-equip">
        <div className="tk-sec__head">
          <h2 id="h-equip" className="homehead">
            {two ? `${pkg.name} · equipment` : 'Equipment'}
          </h2>
          {two &&
            (renaming === active ? (
              <form
                className="tk-rename"
                onSubmit={(e) => {
                  e.preventDefault()
                  setRenaming(null)
                }}
              >
                <input
                  className="input input--compact"
                  aria-label="Option name"
                  autoFocus
                  value={pkg.name}
                  onChange={(e) => tk.renameOption(active, e.target.value)}
                  onBlur={() => {
                    if (!pkg.name.trim()) tk.renameOption(active, active ? 'Upgrade' : 'Budget')
                    setRenaming(null)
                  }}
                />
              </form>
            ) : (
              <span className="row gap-s">
                <button className="textlink" onClick={() => setRenaming(active)}>
                  Rename
                </button>
                <button
                  className="textlink"
                  onClick={() => {
                    if (confirm(`Remove “${pkg.name}”? Its equipment is cleared; trade-ins stay.`)) tk.removeOption(active)
                  }}
                >
                  Remove option
                </button>
              </span>
            ))}
        </div>
        {pkg.lines.length ? (
          <ul className="tk-lines" aria-label="Equipment">
            {pkg.lines.map((l) => {
              const flags = lineFlags(l, today)
              return (
                <li key={l.id}>
                  <button className="tk-line" onClick={() => setLineSheet({ line: l })} aria-label={`${l.name}, ${money(l.priceCents)}. Change or remove`}>
                    <span className="tk-line__body">
                      <span className="tk-line__name">{l.name}</span>
                      <span className="tk-line__meta">
                        {lineDetail(l, l.productId ? 'Catalog' : undefined)}
                        {flags.length > 0 && (
                          <span className={`tk-line__flag tk-line__flag--${flags[0].level}`}>
                            <Icon name={flags[0].level === 'warn' ? 'warning' : 'info'} size={13} /> {flags[0].text}
                          </span>
                        )}
                      </span>
                    </span>
                    <span className="tk-line__amt">{money(l.priceCents)}</span>
                    <Icon name="chevron" size={16} className="tk-line__chev" />
                  </button>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="tk-empty">{two ? 'No equipment in this option yet.' : 'Add the equipment the family is replacing with — from the catalog or by hand.'}</p>
        )}
        <button className="tk-add" onClick={() => setLineSheet({ line: null })}>
          <Icon name="plus" size={20} /> Add equipment
        </button>
      </section>

      <section className="tk-sec" aria-labelledby="h-trades">
        <div className="tk-sec__head">
          <h2 id="h-trades" className="homehead">
            Trade-ins
          </h2>
          {two && <span className="tk-sec__note">Apply to both options</span>}
        </div>
        {quote.tradeIns.length > 0 && (
          <ul className="tk-lines" aria-label="Trade-ins">
            {quote.tradeIns.map((t, i) => {
              const r = results[i]
              const warn = r.flags.find((f) => f.level === 'warn')
              return (
                <li key={t.id}>
                  <button className="tk-line tk-line--credit" onClick={() => setTradeSheet({ trade: t })} aria-label={`${tradeLabel(t)}, ${r.cents !== null ? `credit ${money(r.cents)}` : 'credit not calculated'}. Change or remove`}>
                    <span className="tk-line__body">
                      <span className="tk-line__name">{tradeLabel(t)}</span>
                      <span className="tk-line__meta">
                        {r.kind === 'unresolved' ? (
                          <span className="tk-line__flag tk-line__flag--warn">
                            <Icon name="warning" size={13} /> Needs a verified credit
                          </span>
                        ) : (
                          <>
                            {r.basis}
                            {warn && (
                              <span className="tk-line__flag tk-line__flag--warn">
                                <Icon name="warning" size={13} /> {warn.text}
                              </span>
                            )}
                          </>
                        )}
                      </span>
                    </span>
                    <span className={`tk-line__amt ${r.cents === null ? 'is-pending' : ''}`}>{r.cents !== null ? `−${money(r.cents)}` : '—'}</span>
                    <Icon name="chevron" size={16} className="tk-line__chev" />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        <button className="tk-add tk-add--quiet" onClick={() => setTradeSheet({ trade: null })}>
          <Icon name="plus" size={20} /> Add a trade-in
        </button>
      </section>

      {!two && pkg.lines.length > 0 && (
        <button className="tk-compare" onClick={tk.addOption}>
          <Icon name="swap" size={18} />
          <span>
            <b>Compare a second package</b>
            <span>Starts as a copy — swap in the upgrade. Trade-ins carry over.</span>
          </span>
        </button>
      )}

      <section className="tk-sec tk-tools" aria-labelledby="h-tools">
        <h2 id="h-tools" className="homehead">
          Toolkit
        </h2>
        <ChoiceList
          className="picklist--quiet picklist--compact"
          label="Toolkit"
          items={[
            {
              key: 'products',
              to: '/toolkit/products',
              title: 'Product lookup',
              detail: canEdit ? (tk.catalogState === 'ready' ? `${tk.catalog.length} product${tk.catalog.length === 1 ? '' : 's'} · add, edit, import CSV` : 'Search, add and import products') : 'Owner only',
              lead: <Icon name="tag" />,
            },
            {
              key: 'policy',
              to: '/toolkit/policy',
              title: 'Trade-in policy',
              detail: policy.tiers.map((t) => `${t.label} ${t.percent}%`).join(' · '),
              lead: <Icon name="percent" />,
            },
          ]}
        />
      </section>

      {!empty && (
        <div className="tk-bar" role="region" aria-label="Quote total">
          <div className="tk-bar__sums">
            <span className="tk-bar__label">Estimated total{two ? ` · ${pkg.name}` : ''}</span>
            <span className="tk-bar__amt tk-num" data-testid="quote-total">
              {money(totals.total)}
            </span>
            <span className="tk-bar__sub tk-num">
              {totals.credits ? `${money(totals.subtotal)} − ${money(totals.credits)} trade-in` : 'No trade-in credit yet'}
            </span>
          </div>
          <button className="btn btn--primary tk-bar__show" onClick={() => setParent(true)} disabled={!quote.packages.some((p) => p.lines.length)}>
            <Icon name="present" size={20} /> Show Parent
          </button>
          {attention > 0 && (
            <p className="tk-bar__warn">
              <Icon name="warning" size={14} />
              {totals.creditsExceed
                ? 'Credits are more than the equipment total — confirm how the rest is handled.'
                : totals.unresolved
                  ? `${totals.unresolved} trade-in${totals.unresolved === 1 ? '' : 's'} need${totals.unresolved === 1 ? 's' : ''} a verified credit`
                  : `${attention} item${attention === 1 ? '' : 's'} to check`}
            </p>
          )}
        </div>
      )}
      <p className="tk-fine">Unofficial estimate before tax. Not the store’s point-of-sale system.</p>

      <LineSheet open={Boolean(lineSheet)} line={lineSheet?.line ?? null} onClose={() => setLineSheet(null)} />
      <TradeSheet open={Boolean(tradeSheet)} trade={tradeSheet?.trade ?? null} onClose={() => setTradeSheet(null)} />
      {parent && <ParentView onClose={() => setParent(false)} onFresh={fresh} />}
    </div>
  )
}
