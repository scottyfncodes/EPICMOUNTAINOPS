import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  assessScreening,
  bindingName,
  bindingSignal,
  BOOT_TOPICS,
  bootConfirmed,
  NOT_FOUND_SIGNAL,
  OUTCOME_LABEL,
  screeningSummary,
  type BootTopic,
  type CheckAnswer,
  type Outcome,
} from '../../../shared/screening'
import { Icon, type IconName } from '../../components/Icon'
import { useScreening } from '../../lib/screening'
import { useStore } from '../../lib/store'
import { BootRefCard } from './Boots'
import { PageHead, Photo, ScreeningGate, ScreeningNotice, SignalChip, SignalPanel } from './parts'

const ANSWERS: { value: CheckAnswer; label: string; icon: IconName }[] = [
  { value: 'ok', label: 'OK', icon: 'check' },
  { value: 'unsure', label: 'Unsure', icon: 'question' },
  { value: 'fail', label: 'Fails', icon: 'close' },
  { value: 'na', label: 'N/A', icon: 'dot' },
]
const OUTCOME_ICON: Record<Outcome, IconName> = { continue: 'checkCircle', hold: 'warning', ineligible: 'octagon' }
const OUTCOME_SIGNAL: Record<Outcome, 'green' | 'amber' | 'red'> = { continue: 'green', hold: 'amber', ineligible: 'red' }

/**
 * The trade-in screening checklist: the binding, then each boot check with
 * its reference photos alongside, then one of three outcomes. The staff
 * member decides; the rules only stop an outcome the answers don't support.
 * Kept on this device; no customer details.
 */
export function ScreenPage() {
  return (
    <ScreeningGate title="Equipment screening">
      <Screen />
    </ScreeningGate>
  )
}

function Screen() {
  const scr = useScreening()
  const { toast } = useStore()
  const s = scr.screening
  const a = useMemo(() => assessScreening(s, scr.bindings, scr.boots, scr.season), [s, scr.bindings, scr.boots, scr.season])
  const answered = BOOT_TOPICS.filter((t) => s.checks[t.id]).length + (s.binding ? 1 : 0)
  const total = BOOT_TOPICS.length + 1
  const started = answered > 0 || Boolean(s.outcome)

  const fresh = () => {
    if (started && !s.outcome && !confirm('Start a new screening? This clears the current one.')) return
    scr.resetScreening()
    window.scrollTo({ top: 0 })
  }
  const answer = (t: BootTopic, v: CheckAnswer) => scr.setScreening((x) => ({ ...x, checks: { ...x.checks, [t]: x.checks[t] === v ? undefined : v }, outcome: undefined }))
  const record = (value: Outcome) => {
    if (!a.allowed[value]) return
    scr.setScreening((x) => ({ ...x, outcome: { value, at: new Date().toISOString(), reasons: [...a.grounds, ...a.holds] } }))
    setTimeout(() => document.getElementById('scr-result')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50)
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(screeningSummary(s, a, scr.season))
      toast('Summary copied')
    } catch {
      toast('Copy isn’t available in this browser', 'error')
    }
  }

  return (
    <div className="page page--narrow tk scr scr-screen">
      <PageHead
        title="Equipment screening"
        action={
          started ? (
            <button className="btn btn--ghost btn--small" onClick={fresh}>
              <Icon name="plus" size={16} /> New
            </button>
          ) : undefined
        }
      />
      <ScreeningNotice />
      <div className="scr-progress" role="progressbar" aria-label="Checks answered" aria-valuemin={0} aria-valuemax={total} aria-valuenow={answered} aria-valuetext={`${answered} of ${total} checks answered`}>
        <span style={{ width: `${(answered / total) * 100}%` }} />
      </div>

      <section className="tk-sec" aria-labelledby="h-binding">
        <h2 id="h-binding" className="scr-step">
          <span className="scr-step__n">1</span> Binding
        </h2>
        <BindingStep />
      </section>

      <section className="tk-sec" aria-labelledby="h-boots">
        <h2 id="h-boots" className="scr-step">
          <span className="scr-step__n">2</span> Boot condition
        </h2>
        <p className="tk-fine scr-step__help">Compare with the references. Pick N/A when a check doesn’t apply (no boots, or not this kind of boot).</p>
        <ul className="scr-checks">
          {BOOT_TOPICS.map((t) => (
            <CheckRow key={t.id} topic={t.id} label={t.label} value={s.checks[t.id]} onAnswer={(v) => answer(t.id, v)} />
          ))}
        </ul>
      </section>

      <section className="tk-sec" aria-labelledby="h-outcome">
        <h2 id="h-outcome" className="scr-step">
          <span className="scr-step__n">3</span> Screening outcome
        </h2>
        {(a.grounds.length > 0 || a.holds.length > 0) && (
          <ul className="scr-findings">
            {a.grounds.map((g) => (
              <li key={g} className="sig--red">
                <Icon name="octagon" size={16} /> {g}
              </li>
            ))}
            {a.holds.map((g) => (
              <li key={g} className="sig--amber">
                <Icon name="warning" size={16} /> {g}
              </li>
            ))}
          </ul>
        )}
        <div className="scr-outcomes" role="group" aria-label="Record an outcome">
          {(['continue', 'hold', 'ineligible'] as Outcome[]).map((o) => (
            <button
              key={o}
              className={`scr-outcome sig--${OUTCOME_SIGNAL[o]} ${s.outcome?.value === o ? 'is-on' : ''} ${a.suggested === o ? 'is-suggested' : ''}`}
              disabled={!a.allowed[o]}
              aria-pressed={s.outcome?.value === o}
              onClick={() => record(o)}
            >
              <Icon name={OUTCOME_ICON[o]} size={24} />
              <span className="scr-outcome__body">
                <span className="scr-outcome__label">{OUTCOME_LABEL[o]}</span>
                <span className="scr-outcome__why">{!a.allowed[o] ? a.why[o] : a.suggested === o ? 'Matches the answers so far' : o === 'hold' ? 'Always available' : ''}</span>
              </span>
            </button>
          ))}
        </div>

        {s.outcome && (
          <div id="scr-result" className={`scr-result sig--${OUTCOME_SIGNAL[s.outcome.value]}`} role="status">
            <p className="scr-result__kicker">Recorded {new Date(s.outcome.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })} · preliminary</p>
            <p className="scr-result__head">{OUTCOME_LABEL[s.outcome.value]}</p>
            <p className="scr-result__next">
              {s.outcome.value === 'continue'
                ? 'Go on to the required equipment inspection. This screening approves nothing.'
                : s.outcome.value === 'hold'
                  ? 'Set the equipment aside for a qualified technician.'
                  : 'Explain the verified reason to the family. A technician can confirm.'}
            </p>
            <div className="row gap-s wrap">
              <button className="btn btn--ghost" onClick={copy}>
                <Icon name="copy" size={16} /> Copy summary
              </button>
              <Link className="btn btn--ghost" to="/toolkit">
                <Icon name="calc" size={16} /> Trade quote
              </Link>
              <button className="btn btn--primary" onClick={fresh}>
                Next item
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}

function BindingStep() {
  const scr = useScreening()
  const [q, setQ] = useState('')
  const b = scr.screening.binding
  const set = (binding: typeof b) => scr.setScreening((x) => ({ ...x, binding, outcome: undefined }))

  if (b) {
    const rec = b.kind === 'record' ? scr.binding(b.id) : undefined
    const sig = rec ? bindingSignal(rec, scr.season) : null
    return (
      <div className="scr-chosen">
        {b.kind === 'none' ? (
          <p className="scr-chosen__none">
            <Icon name="dot" size={16} /> No bindings on this item
          </p>
        ) : b.kind === 'not-found' ? (
          <SignalPanel signal="amber" headline={NOT_FOUND_SIGNAL.headline} detail={NOT_FOUND_SIGNAL.detail} season={scr.season}>
            {b.query && <p className="sig-panel__fine">Searched for “{b.query}”.</p>}
          </SignalPanel>
        ) : rec && sig ? (
          <Link to={`/toolkit/bindings/${rec.id}`} className="scr-chosen__link">
            <SignalPanel signal={sig.signal} headline={`${bindingName(rec)}`} detail={<><b>{sig.headline}.</b> {sig.detail}</>} season={scr.season} />
          </Link>
        ) : (
          <SignalPanel signal="amber" headline={b.label || 'Binding record'} detail="This record is no longer in the reference. Hold for technician review." season={scr.season} />
        )}
        <button className="textlink" onClick={() => set(undefined)}>
          Change binding
        </button>
      </div>
    )
  }

  const hits = q.trim() ? scr.searchBindings(q, 6) : []
  return (
    <div className="scr-bstep">
      <div className="searchbar tk-find__bar tk-find__bar--page" role="search">
        <Icon name="search" size={20} />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Manufacturer, model or marking" aria-label="Find the binding" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="search" />
        {q && (
          <button className="iconbtn iconbtn--lg" onClick={() => setQ('')} aria-label="Clear search">
            <Icon name="close" size={18} />
          </button>
        )}
      </div>
      {hits.length > 0 && (
        <ul className="scr-list" aria-label="Matching bindings">
          {hits.map((h) => {
            const sig = bindingSignal(h, scr.season)
            return (
              <li key={h.id}>
                <button className={`scr-row sig--${sig.signal}`} onClick={() => set({ kind: 'record', id: h.id, label: bindingName(h) })}>
                  {h.photos[0] ? <Photo id={h.photos[0].id} alt="" className="scr-row__thumb" /> : <span className="scr-row__thumb scr-row__thumb--none" aria-hidden="true"><Icon name="binding" size={22} /></span>}
                  <span className="scr-row__body">
                    <span className="scr-row__name">
                      <span className="scr-row__mfr">{h.manufacturer}</span> {h.model}
                    </span>
                    <span className="scr-row__status">
                      <SignalChip signal={sig.signal} label={sig.headline} />
                    </span>
                  </span>
                  <Icon name="plus" size={18} className="tk-line__chev" />
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {q.trim() && !hits.length && <p className="scr-warnline">No match for “{q.trim()}”. That doesn’t make it non-indemnified.</p>}
      <div className="scr-bstep__alt">
        <button className="btn btn--ghost" onClick={() => set({ kind: 'not-found', query: q.trim() })}>
          Not in the reference
        </button>
        <button className="btn btn--ghost" onClick={() => set({ kind: 'none' })}>
          No bindings
        </button>
      </div>
      {!scr.bindings.length && (
        <p className="tk-fine">
          The binding reference is empty. <Link className="textlink" to="/toolkit/bindings">Import a manufacturer list</Link> to look bindings up here.
        </p>
      )}
    </div>
  )
}

function CheckRow({ topic, label, value, onAnswer }: { topic: BootTopic; label: string; value?: CheckAnswer; onAnswer: (v: CheckAnswer) => void }) {
  const scr = useScreening()
  const [open, setOpen] = useState(false)
  const refs = scr.boots.filter((r) => r.topic === topic)
  const verifiedReject = refs.some((r) => r.condition === 'unacceptable' && bootConfirmed(r))
  // Side by side: one acceptable and one unacceptable reference first, when there are both.
  const ordered = [...refs.filter((r) => r.condition === 'acceptable'), ...refs.filter((r) => r.condition === 'unacceptable'), ...refs.filter((r) => r.condition === 'review')]
  return (
    <li className={`scr-check-row ${value ? `is-${value}` : ''}`}>
      <div className="scr-check-row__head">
        <span className="scr-check-row__label">{label}</span>
        {refs.length > 0 ? (
          <button className="textlink" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            {open ? 'Hide' : 'References'} ({refs.length})
          </button>
        ) : (
          <span className="scr-check-row__none">No references</span>
        )}
      </div>
      {open && (
        <div className="scr-compare">
          {ordered.map((r) => (
            <div key={r.id} className={`scr-compare__col sig--${r.condition === 'acceptable' ? 'green' : r.condition === 'unacceptable' ? 'red' : 'amber'}`}>
              <span className="scr-compare__cond">{r.condition === 'acceptable' ? 'Acceptable' : r.condition === 'unacceptable' ? 'Unacceptable' : 'Tech review'}</span>
              <BootRefCard r={r} compact />
            </div>
          ))}
        </div>
      )}
      <div className="scr-answers" role="group" aria-label={label}>
        {ANSWERS.map((o) => (
          <button key={o.value} className={`scr-answer scr-answer--${o.value} ${value === o.value ? 'is-on' : ''}`} aria-pressed={value === o.value} onClick={() => onAnswer(o.value)}>
            <Icon name={o.icon} size={16} />
            {o.label}
          </button>
        ))}
      </div>
      {value === 'fail' && !verifiedReject && <p className="scr-warnline">No verified unacceptable criterion is recorded for this check, so it goes to a technician.</p>}
    </li>
  )
}
