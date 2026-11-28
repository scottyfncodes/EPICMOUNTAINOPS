import { Link } from 'react-router-dom'
import { bindingName, bindingSignal, sourceLine } from '../../../shared/screening'
import { Icon } from '../../components/Icon'
import { EmptyState } from '../../components/ui'
import { useScreening } from '../../lib/screening'
import { fmtDay } from '../parts'
import { Loading, PageHead, Photo, ScreeningGate, ScreeningNotice, SignalChip } from './parts'

/**
 * Common rejects: bindings marked as frequently seen at the counter that are
 * confirmed RED for the reference season. Big photos first, so staff can
 * recognise them at a glance without searching.
 */
export function RejectsPage() {
  return (
    <ScreeningGate title="Common rejects">
      <Rejects />
    </ScreeningGate>
  )
}

function Rejects() {
  const scr = useScreening()
  const marked = scr.bindings.filter((b) => b.commonReject).map((b) => ({ b, s: bindingSignal(b, scr.season) }))
  const shown = marked.filter((x) => x.s.signal === 'red')
  const waiting = marked.filter((x) => x.s.signal !== 'red')

  return (
    <div className="page tk scr scr-rejects">
      <div className="page--narrow scr-rejects__head">
        <PageHead title="Common rejects" />
        <p className="scr-season">
          Confirmed ineligible for <b className="mono">{scr.season}</b>. Not on this page doesn’t mean eligible — look it up.
        </p>
      </div>

      {scr.state === 'loading' && !scr.bindings.length ? (
        <div className="page--narrow">
          <Loading />
        </div>
      ) : shown.length ? (
        <ul className="scr-gallery" aria-label="Common rejects">
          {shown.map(({ b, s }) => (
            <li key={b.id} className="scr-card">
              <Link to={`/toolkit/bindings/${b.id}`} className="scr-card__link" aria-label={`${bindingName(b)}: ${s.headline}. Open the record`}>
                {b.photos[0] ? (
                  <Photo id={b.photos[0].id} alt={b.photos[0].caption || bindingName(b)} className="scr-card__photo" />
                ) : (
                  <span className="scr-card__photo scr-card__photo--none">
                    <Icon name="binding" size={40} />
                    <span>No photo yet</span>
                  </span>
                )}
                <span className="scr-card__band">
                  <SignalChip signal="red" label={s.headline} />
                  <span className="mono">{s.entry?.season}</span>
                </span>
                <span className="scr-card__body">
                  <span className="scr-card__mfr">{b.manufacturer}</span>
                  <span className="scr-card__model">{b.model}</span>
                  {b.distinguishing && <span className="scr-card__dist">{b.distinguishing}</span>}
                  <span className="scr-card__reason">
                    <b>Reason</b> {s.detail}
                  </span>
                  <span className="scr-card__src">
                    {sourceLine(s.entry?.eligibility === 'ineligible' ? s.entry.policySource : s.entry?.source)}
                    {s.entry?.verifiedOn && ` · verified ${fmtDay(s.entry.verifiedOn)}`}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="page--narrow">
          <EmptyState icon="gallery" title="No confirmed common rejects">
            Mark a binding as a <i>common reject</i> in its record. It appears here once it is confirmed non-indemnified or ineligible for {scr.season} against an authorized source.
          </EmptyState>
        </div>
      )}

      {waiting.length > 0 && (
        <section className="tk-sec page--narrow" aria-labelledby="h-waiting">
          <h2 id="h-waiting" className="homehead">
            Marked, not shown — waiting for verification
          </h2>
          <ul className="scr-list">
            {waiting.map(({ b, s }) => (
              <li key={b.id}>
                <Link to={`/toolkit/bindings/${b.id}`} className={`scr-row sig--${s.signal}`}>
                  <span className="scr-row__body">
                    <span className="scr-row__name">
                      <span className="scr-row__mfr">{b.manufacturer}</span> {b.model}
                    </span>
                    <span className="scr-row__status">
                      <SignalChip signal={s.signal} label={s.headline} />
                    </span>
                  </span>
                  <Icon name="chevron" size={16} className="tk-line__chev" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="page--narrow">
        <ScreeningNotice compact />
      </div>
    </div>
  )
}
