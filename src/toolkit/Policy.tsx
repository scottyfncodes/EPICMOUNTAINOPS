import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { DEFAULT_POLICY, type PolicyTier } from '../../shared/toolkit'
import { Icon } from '../components/Icon'
import { ToolStrip } from './screening/parts'
import { api } from '../lib/api'
import { useStore } from '../lib/store'
import { useToolkit } from '../lib/toolkit'
import { fmtDay } from './parts'

/**
 * The trade-in policy the quote calculates with, in plain words: what is
 * calculated automatically, and what always needs a verified credit. The
 * owner can change the tiers as more is learned.
 */
export function PolicyPage() {
  const { canEdit, toast } = useStore()
  const { policy, setPolicy } = useToolkit()
  const [editing, setEditing] = useState(false)
  const [tiers, setTiers] = useState<PolicyTier[]>(policy.tiers)
  const [note, setNote] = useState(policy.note || '')
  const [includesUsed, setIncludesUsed] = useState(policy.includesUsed !== false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (!editing) {
      setTiers(policy.tiers)
      setNote(policy.note || '')
      setIncludesUsed(policy.includesUsed !== false)
    }
  }, [policy, editing])

  const best = Math.max(...policy.tiers.map((t) => t.percent))
  const last = policy.tiers.at(-1)
  const used = policy.includesUsed !== false

  const save = async (reset = false) => {
    setBusy(true)
    setErr(null)
    try {
      const saved = await api.savePolicy(reset ? null : { tiers: tiers.map((t) => ({ ...t, percent: Number(t.percent) })), includesUsed, note })
      setPolicy(saved)
      setEditing(false)
      toast(reset ? 'Policy reset to the known default' : 'Policy saved')
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page page--narrow tk">
      <ToolStrip />
      <header className="tk-head">
        <div>
          <p className="kicker">JR Trades toolkit</p>
          <h1 className="tk-head__title">Trade-in policy</h1>
        </div>
        {canEdit && !editing && (
          <button className="btn btn--ghost btn--small" onClick={() => setEditing(true)}>
            <Icon name="edit" size={16} /> Edit
          </button>
        )}
      </header>
      <p className="lede lede--small muted">How the quote calculates trade-in credit. Anything the policy doesn’t cover is flagged for a verified credit — never guessed.</p>

      {!editing ? (
        <>
          <section className="tk-sec" aria-labelledby="h-auto">
            <h2 id="h-auto" className="homehead">
              Calculated automatically
            </h2>
            <p className="tk-policy__scope">Equipment originally bought {used ? 'from us, new or used' : 'new from us'}:</p>
            <ul className="tk-tiers">
              {policy.tiers.map((t) => (
                <li key={t.id}>
                  <span>{t.label}</span>
                  <b>{t.percent}%</b>
                  <span className="tk-tiers__of">of the original purchase price</span>
                </li>
              ))}
            </ul>
          </section>
          <section className="tk-sec" aria-labelledby="h-manual">
            <h2 id="h-manual" className="homehead">
              Needs a verified credit
            </h2>
            <ul className="tk-bullets">
              <li>{used ? 'Equipment bought somewhere else' : 'Equipment first bought used, or bought somewhere else'}</li>
              <li>Equipment older than {last ? last.label.toLowerCase() : 'the last tier'}, or of unknown age</li>
              <li>Anything without an original purchase price</li>
              <li>Any other exception</li>
            </ul>
            <p className="tk-policy__flag">
              <Icon name="warning" size={15} /> A verified credit above {best}% of the original price, or above the price itself, is flagged.
            </p>
          </section>
          {policy.note && (
            <section className="tk-sec" aria-labelledby="h-note">
              <h2 id="h-note" className="homehead">
                Notes
              </h2>
              <p className="prose">{policy.note}</p>
            </section>
          )}
          <p className="tk-fine">
            {policy.custom && policy.updatedAt ? `Updated ${fmtDay(policy.updatedAt.slice(0, 10))}. ` : 'The known policy, as first set up. '}
            Confirm with a lead before quoting an unusual case.
          </p>
        </>
      ) : (
        <form
          className="form tk-sec"
          onSubmit={(e) => {
            e.preventDefault()
            save()
          }}
        >
          <p className="fi__help">Tiers apply to equipment originally bought from us. The employee picks the tier when adding a trade-in, youngest first.</p>
          <label className="check">
            <input type="checkbox" checked={includesUsed} onChange={(e) => setIncludesUsed(e.target.checked)} />
            <span>
              Include equipment first bought used from us
              <small>The public Junior Trade page says new or used purchases earn trade-in credit. Off: used purchases need a verified credit.</small>
            </span>
          </label>
          <ul className="tk-tieredit">
            {tiers.map((t, i) => (
              <li key={t.id}>
                <input
                  className="input"
                  aria-label={`Tier ${i + 1} label`}
                  value={t.label}
                  onChange={(e) => setTiers((list) => list.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
                  placeholder="e.g. Year 4"
                />
                <div className="tk-money tk-money--pct">
                  <input
                    className="tk-money__input"
                    inputMode="decimal"
                    aria-label={`Tier ${i + 1} percent`}
                    value={String(t.percent)}
                    onChange={(e) => setTiers((list) => list.map((x, j) => (j === i ? { ...x, percent: e.target.value.replace(/[^0-9.]/g, '') as unknown as number } : x)))}
                  />
                  <span aria-hidden="true">%</span>
                </div>
                <button type="button" className="iconbtn iconbtn--lg" disabled={tiers.length < 2} onClick={() => setTiers((list) => list.filter((_, j) => j !== i))} aria-label={`Remove tier ${t.label}`}>
                  <Icon name="trash" size={18} />
                </button>
              </li>
            ))}
          </ul>
          {tiers.length < 6 && (
            <button type="button" className="btn btn--ghost" onClick={() => setTiers((list) => [...list, { id: `t${Date.now().toString(36)}`, label: '', percent: 0 }])}>
              <Icon name="plus" size={16} /> Add a tier
            </button>
          )}
          <div className="fi">
            <label className="fi__label" htmlFor="policy-note">
              Notes <span className="fi__req">source, what’s still unknown</span>
            </label>
            <textarea id="policy-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
          </div>
          {err && (
            <p className="error-text" role="alert">
              {err}
            </p>
          )}
          <div className="row gap-s wrap">
            <button className="btn btn--primary" disabled={busy}>
              {busy ? 'Saving…' : 'Save policy'}
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => setEditing(false)} disabled={busy}>
              Cancel
            </button>
            {policy.custom && (
              <button
                type="button"
                className="btn btn--ghost"
                disabled={busy}
                onClick={() => {
                  if (confirm(`Reset to the known default (${DEFAULT_POLICY.tiers.map((t) => `${t.label} ${t.percent}%`).join(', ')})?`)) save(true)
                }}
              >
                Reset to default
              </button>
            )}
          </div>
        </form>
      )}
      <p className="homesec">
        <Link className="textlink" to="/toolkit">
          <Icon name="back" size={14} /> Back to the quote
        </Link>
      </p>
    </div>
  )
}
