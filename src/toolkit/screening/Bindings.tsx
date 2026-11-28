import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  bindingName,
  bindingSignal,
  bySeasonDesc,
  ELIGIBILITY_LABEL,
  INDEMNIFICATION_LABEL,
  mergeListImport,
  NOT_FOUND_SIGNAL,
  parseBindingList,
  parseSeason,
  type BindingRecord,
  type BindingSeason,
  type Eligibility,
  type Indemnification,
  type ScreeningSource,
  type Signal,
} from '../../../shared/screening'
import { localToday } from '../../../shared/toolkit'
import { Icon } from '../../components/Icon'
import { Sheet } from '../../components/Sheet'
import { EmptyState } from '../../components/ui'
import { api } from '../../lib/api'
import { useScreening } from '../../lib/screening'
import { useStore } from '../../lib/store'
import { fmtDay, Pick } from '../parts'
import { Loading, PageHead, Photo, PhotoEditor, PhotoGrid, ScreeningGate, ScreeningNotice, SignalChip, SignalPanel, SourceFields, SourceView, ToolStrip } from './parts'

type SigFilter = 'all' | Signal

/* ------------------------------------------------------------------ */
/* Lookup                                                              */
/* ------------------------------------------------------------------ */
export function BindingsPage() {
  return (
    <ScreeningGate title="Binding lookup">
      <Bindings />
    </ScreeningGate>
  )
}

function Bindings() {
  const scr = useScreening()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [sig, setSig] = useState<SigFilter>('all')
  const [editing, setEditing] = useState(false)
  const [importing, setImporting] = useState(false)
  const [seasonSheet, setSeasonSheet] = useState(false)

  const hits = useMemo(() => scr.searchBindings(q, 200).map((b) => ({ b, s: bindingSignal(b, scr.season) })), [scr, q])
  const list = sig === 'all' ? hits : hits.filter((h) => h.s.signal === sig)
  const counts = useMemo(() => {
    const c = { green: 0, red: 0, amber: 0 }
    for (const b of scr.bindings) c[bindingSignal(b, scr.season).signal]++
    return c
  }, [scr.bindings, scr.season])

  const useNotFound = () => {
    scr.setScreening((s) => ({ ...s, binding: { kind: 'not-found', query: q.trim() }, outcome: undefined }))
    navigate('/toolkit/screen')
  }

  return (
    <div className="page page--narrow tk scr">
      <PageHead
        title="Binding lookup"
        action={
          <button className="btn btn--primary btn--small" onClick={() => setEditing(true)}>
            <Icon name="plus" size={16} /> Binding
          </button>
        }
      />
      <p className="scr-season">
        Reference season <b className="mono">{scr.season}</b>
        {scr.settings.season ? ' (set by you)' : ' (automatic)'} ·{' '}
        <button className="textlink" onClick={() => setSeasonSheet(true)}>
          Change
        </button>
      </p>

      <div className="searchbar tk-find__bar tk-find__bar--page" role="search">
        <Icon name="search" size={20} />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Manufacturer, model, alias or marking"
          aria-label="Search bindings"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="search"
        />
        {q && (
          <button className="iconbtn iconbtn--lg" onClick={() => setQ('')} aria-label="Clear search">
            <Icon name="close" size={18} />
          </button>
        )}
      </div>

      {scr.bindings.length > 0 && (
        <div className="tk-filters" aria-label="Filter by signal">
          {(['all', 'green', 'red', 'amber'] as SigFilter[]).map((f) => (
            <button key={f} className={`tk-chip scr-chip--${f} ${sig === f ? 'is-on' : ''}`} aria-pressed={sig === f} onClick={() => setSig(f)}>
              {f === 'all' ? 'All' : f === 'green' ? `Green ${counts.green}` : f === 'red' ? `Red ${counts.red}` : `Amber ${counts.amber}`}
            </button>
          ))}
        </div>
      )}

      {scr.state === 'loading' && !scr.bindings.length ? (
        <Loading />
      ) : !scr.bindings.length ? (
        <EmptyState icon="binding" title="No bindings yet">
          Import a manufacturer’s indemnification list (CSV, or paste one model per line), or add bindings one at a time. Nothing is pre-loaded: every record comes from documentation you add.
        </EmptyState>
      ) : list.length ? (
        <>
          <p className="tk-count">{list.length === scr.bindings.length ? `${list.length} binding${list.length === 1 ? '' : 's'}` : `${list.length} of ${scr.bindings.length}`}</p>
          <ul className="scr-list" aria-label="Bindings">
            {list.map(({ b, s }) => (
              <li key={b.id}>
                <Link to={`/toolkit/bindings/${b.id}`} className={`scr-row sig--${s.signal}`}>
                  {b.photos[0] ? <Photo id={b.photos[0].id} alt="" className="scr-row__thumb" /> : <span className="scr-row__thumb scr-row__thumb--none" aria-hidden="true"><Icon name="binding" size={22} /></span>}
                  <span className="scr-row__body">
                    <span className="scr-row__name">
                      <span className="scr-row__mfr">{b.manufacturer}</span> {b.model}
                    </span>
                    {b.aliases.length > 0 && <span className="scr-row__meta">Also: {b.aliases.slice(0, 3).join(', ')}{b.aliases.length > 3 ? '…' : ''}</span>}
                    <span className="scr-row__status">
                      <SignalChip signal={s.signal} label={s.headline} />
                    </span>
                  </span>
                  <Icon name="chevron" size={16} className="tk-line__chev" />
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : q.trim() ? (
        <div className="scr-notfound">
          <SignalPanel signal="amber" headline={NOT_FOUND_SIGNAL.headline} detail={NOT_FOUND_SIGNAL.detail} season={scr.season} />
          <p className="muted">Nothing matches “{q.trim()}”. Try the model number alone, or a marking printed on the binding.</p>
          <button className="btn btn--ghost btn--block" onClick={useNotFound}>
            <Icon name="clipboard" size={18} /> Record “not in the reference” in the screening
          </button>
        </div>
      ) : (
        <EmptyState icon="search" title="No bindings with this signal" />
      )}

      <section className="tk-sec" aria-labelledby="h-bulk">
        <h2 id="h-bulk" className="homehead">
          Manufacturer lists
        </h2>
        <button className="btn btn--ghost" onClick={() => setImporting(true)}>
          <Icon name="upload" size={16} /> Import a list
        </button>
        <p className="tk-fine">An import updates one season from one source. Bindings that aren’t on the list are left alone — missing from a list never means non-indemnified.</p>
      </section>
      <ScreeningNotice compact />

      <BindingSheet open={editing} binding={null} onClose={() => setEditing(false)} onSaved={(b) => navigate(`/toolkit/bindings/${b.id}`)} />
      <ImportListSheet open={importing} onClose={() => setImporting(false)} />
      <SeasonSheet open={seasonSheet} onClose={() => setSeasonSheet(false)} />
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Detail                                                              */
/* ------------------------------------------------------------------ */
export function BindingPage() {
  return (
    <ScreeningGate title="Binding">
      <BindingDetail />
    </ScreeningGate>
  )
}

function seasonTag(s: string, current: string) {
  return s === current ? 'Current season' : s < current ? 'Past season' : 'Upcoming season'
}

function BindingDetail() {
  const { id = '' } = useParams()
  const scr = useScreening()
  const navigate = useNavigate()
  const { toast } = useStore()
  const [editing, setEditing] = useState(false)
  const [history, setHistory] = useState<{ id: number; action: string; note?: string; createdAt: string }[] | null>(null)
  const b = scr.binding(id)

  if (!b)
    return (
      <div className="page page--narrow tk scr">
        <ToolStrip />
        {scr.state === 'loading' || scr.state === 'idle' ? (
          <Loading />
        ) : (
          <EmptyState icon="search" title="Binding not found" action={<Link className="btn btn--ghost" to="/toolkit/bindings">Search bindings</Link>}>
            It may have been deleted, or it was never in this reference.
          </EmptyState>
        )}
      </div>
    )

  const s = bindingSignal(b, scr.season)
  const e = s.entry ?? s.outdated
  const pastOrOther = [...b.seasons].sort(bySeasonDesc)

  const useInScreening = () => {
    scr.setScreening((x) => ({ ...x, binding: { kind: 'record', id: b.id, label: bindingName(b) }, outcome: undefined }))
    toast(`${bindingName(b)} added to the screening`)
    navigate('/toolkit/screen')
  }

  return (
    <div className="page page--narrow tk scr">
      <ToolStrip />
      <header className="scr-dhead">
        <p className="kicker">{b.manufacturer}</p>
        <h1 className="tk-head__title">{b.model}</h1>
        {b.aliases.length > 0 && <p className="scr-dhead__aka">Also listed as {b.aliases.join(' · ')}</p>}
      </header>

      <SignalPanel signal={s.signal} headline={s.headline} detail={s.detail} season={scr.season}>
        {s.signal === 'green' && <p className="sig-panel__fine">Indemnification is not an approval. The required inspection still decides.</p>}
      </SignalPanel>

      <div className="scr-actions">
        <button className="btn btn--primary grow" onClick={useInScreening}>
          <Icon name="clipboard" size={18} /> Use in screening
        </button>
        <button className="btn btn--ghost" onClick={() => setEditing(true)}>
          <Icon name="edit" size={16} /> Edit
        </button>
      </div>

      <PhotoGrid photos={b.photos} alt={bindingName(b)} large />
      {!b.photos.length && <p className="scr-nophoto">No reference photo yet.</p>}

      {(b.markings || b.distinguishing) && (
        <section className="tk-sec">
          {b.markings && (
            <div className="scr-fact">
              <h2 className="homehead">Identifying markings</h2>
              <p className="prose">{b.markings}</p>
            </div>
          )}
          {b.distinguishing && (
            <div className="scr-fact">
              <h2 className="homehead">Tells it apart</h2>
              <p className="prose">{b.distinguishing}</p>
            </div>
          )}
        </section>
      )}

      <section className="tk-sec" aria-labelledby="h-status">
        <h2 id="h-status" className="homehead">
          {e ? `${e.season} record` : 'Status'}
          {e && e.season !== scr.season && <span className="scr-outdated">Outdated</span>}
        </h2>
        {e ? <SeasonFacts e={e} /> : <p className="muted">No season has been recorded for this binding.</p>}
      </section>

      {pastOrOther.length > 1 && (
        <section className="tk-sec" aria-labelledby="h-seasons">
          <h2 id="h-seasons" className="homehead">
            Season history
          </h2>
          <ul className="scr-seasons">
            {pastOrOther.map((x) => (
              <li key={x.season} className={x.season === e?.season ? 'is-shown' : ''}>
                <span className="mono">{x.season}</span>
                <span>
                  {INDEMNIFICATION_LABEL[x.indemnification]} · {x.eligibility === 'unknown' ? 'eligibility unknown' : ELIGIBILITY_LABEL[x.eligibility].toLowerCase()}
                </span>
                <span className="muted">{seasonTag(x.season, scr.season)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {b.notes && (
        <section className="tk-sec">
          <h2 className="homehead">Staff notes</h2>
          <p className="prose">{b.notes}</p>
        </section>
      )}

      <section className="tk-sec">
        <h2 className="homehead">Changes</h2>
        <p className="tk-fine">
          {b.updatedAt ? `Last changed ${fmtDay(b.updatedAt.slice(0, 10))}${b.rev ? ` · revision ${b.rev}` : ''}` : ''}{' '}
          {history === null && (
            <button className="textlink" onClick={() => api.screeningHistory(b.id).then(setHistory).catch((err) => toast((err as Error).message, 'error'))}>
              Show history
            </button>
          )}
        </p>
        {history && (
          <ul className="scr-history">
            {history.map((h) => (
              <li key={h.id}>
                <span className="mono">{new Date(h.createdAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}</span>
                <span>{h.note || (h.action === 'create' ? 'Created' : h.action === 'import' ? 'Imported' : 'Edited')}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <ScreeningNotice compact />

      <BindingSheet open={editing} binding={b} onClose={() => setEditing(false)} onSaved={() => undefined} onDeleted={() => navigate('/toolkit/bindings', { replace: true })} />
    </div>
  )
}

function SeasonFacts({ e }: { e: BindingSeason }) {
  return (
    <div className="scr-facts">
      <div className="scr-factrow">
        <span className="scr-factrow__k">Indemnification</span>
        <span className={`scr-factrow__v scr-v--${e.indemnification}`}>{INDEMNIFICATION_LABEL[e.indemnification]}</span>
        <SourceView source={e.source} verifiedOn={e.verifiedOn} label="Indemnification source" />
      </div>
      <div className="scr-factrow">
        <span className="scr-factrow__k">JR Trades eligibility</span>
        <span className={`scr-factrow__v scr-v--${e.eligibility}`}>{ELIGIBILITY_LABEL[e.eligibility]}</span>
        {e.rejectionReason && <p className="scr-reason">{e.rejectionReason}</p>}
        {(e.policySource || e.eligibility !== 'unknown') && <SourceView source={e.policySource} verifiedOn={e.verifiedOn} label="Program policy source" />}
      </div>
      {e.note && <p className="prose scr-note">{e.note}</p>}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Editor                                                              */
/* ------------------------------------------------------------------ */
type Draft = Omit<BindingRecord, 'id' | 'kind' | 'aliases'> & { aliases: string }

const blankSeason = (season: string): BindingSeason => ({ season, indemnification: 'unknown', eligibility: 'unknown' })

export function BindingSheet({ open, binding, onClose, onSaved, onDeleted }: { open: boolean; binding: BindingRecord | null; onClose: () => void; onSaved: (b: BindingRecord) => void; onDeleted?: () => void }) {
  const scr = useScreening()
  const { toast } = useStore()
  const today = localToday()
  const [d, setD] = useState<Draft | null>(null)
  const [openSeason, setOpenSeason] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setErr(null)
    const base = binding ?? { manufacturer: '', model: '', aliases: [], photos: [], commonReject: false, seasons: [blankSeason(scr.season)] }
    setD({ ...base, aliases: base.aliases.join(', '), seasons: base.seasons.map((x) => ({ ...x })) } as Draft)
    setOpenSeason(binding ? (binding.seasons.find((x) => x.season === scr.season) ? scr.season : null) : scr.season)
  }, [open, binding, scr.season])

  if (!d) return null
  const set = (patch: Partial<Draft>) => setD((x) => (x ? { ...x, ...patch } : x))
  const setSeason = (season: string, patch: Partial<BindingSeason>) => set({ seasons: d.seasons.map((x) => (x.season === season ? { ...x, ...patch } : x)) })

  const save = async () => {
    setBusy(true)
    setErr(null)
    try {
      const saved = await api.saveScreening<BindingRecord>(
        { ...d, id: binding?.id, kind: 'binding', aliases: d.aliases.split(/[,;|]/).map((a) => a.trim()).filter(Boolean) },
        { baseUpdatedAt: binding?.updatedAt },
      )
      scr.put(saved)
      toast(binding ? 'Binding saved' : 'Binding added')
      onClose()
      onSaved(saved)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!binding || !confirm(`Delete ${bindingName(binding)} from the reference? Its history is kept.`)) return
    setBusy(true)
    try {
      await api.removeScreening(binding.id)
      scr.drop(binding.id)
      toast('Binding deleted', 'info')
      onClose()
      onDeleted?.()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const nextSeason = () => {
    const have = new Set(d.seasons.map((x) => x.season))
    const y = Number(scr.season.slice(0, 4))
    for (let k = 0; k < 30; k++) {
      const s = `${y - k}-${String((y - k + 1) % 100).padStart(2, '0')}`
      if (!have.has(s)) return s
    }
    return null
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      modal
      size="full"
      className="sheet--compact tk-sheet scr-sheet"
      kicker="Binding reference"
      title={binding ? bindingName(binding) : 'New binding'}
      labelledBy="binding-title"
      footer={
        <div className="tk-sheet__foot">
          {binding && (
            <button type="button" className="btn btn--danger-ghost" onClick={remove} disabled={busy} aria-label="Delete binding">
              <Icon name="trash" size={16} />
            </button>
          )}
          <button type="button" className="btn btn--primary grow" onClick={save} disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      }
    >
      <form
        className="form tk-form"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <div className="tk-two">
          <Field id="b-mfr" label="Manufacturer" value={d.manufacturer} onChange={(v) => set({ manufacturer: v })} placeholder="As on the list" />
          <Field id="b-model" label="Model" value={d.model} onChange={(v) => set({ model: v })} placeholder="As on the list" />
        </div>
        <Field id="b-aliases" label="Model aliases" optional value={d.aliases} onChange={(v) => set({ aliases: v })} placeholder="Other names, separated by commas" />
        <Area id="b-markings" label="Identifying markings" value={d.markings || ''} onChange={(v) => set({ markings: v })} placeholder="Printed name, toe/heel markings, colours" />

        <div className="fi">
          <span className="fi__label">Seasons</span>
          <p className="fi__help">Indemnification (from the manufacturer list) and JR Trades eligibility (from program policy) are separate. A season is confirmed only with an authorized source and a verified date.</p>
          <ul className="scr-seasonedit">
            {[...d.seasons].sort(bySeasonDesc).map((x) => (
              <li key={x.season} className={openSeason === x.season ? 'is-open' : ''}>
                <button type="button" className="scr-seasonedit__head" aria-expanded={openSeason === x.season} onClick={() => setOpenSeason(openSeason === x.season ? null : x.season)}>
                  <span className="mono">{x.season}</span>
                  <span className="muted">
                    {INDEMNIFICATION_LABEL[x.indemnification]} · {x.eligibility === 'unknown' ? 'eligibility unknown' : ELIGIBILITY_LABEL[x.eligibility].toLowerCase()}
                  </span>
                  <Icon name="down" size={16} />
                </button>
                {openSeason === x.season && (
                  <div className="scr-seasonedit__body">
                    <Pick<Indemnification>
                      label={`Indemnification ${x.season}`}
                      options={[
                        { value: 'indemnified', label: 'Indemnified' },
                        { value: 'not-indemnified', label: 'Not indemnified' },
                        { value: 'unknown', label: 'Unknown' },
                      ]}
                      value={x.indemnification}
                      onChange={(v) => setSeason(x.season, { indemnification: v })}
                      className="tk-pick--wrap"
                    />
                    <SourceFields id={`src-${x.season}`} legend="Indemnification source" value={x.source} onChange={(src) => setSeason(x.season, { source: src })} help="The manufacturer’s indemnification list." />
                    <Pick<Eligibility>
                      label={`JR Trades eligibility ${x.season}`}
                      options={[
                        { value: 'eligible', label: 'Not excluded' },
                        { value: 'ineligible', label: 'Ineligible' },
                        { value: 'review', label: 'Tech review' },
                        { value: 'unknown', label: 'Unknown' },
                      ]}
                      value={x.eligibility}
                      onChange={(v) => setSeason(x.season, { eligibility: v })}
                      className="tk-pick--2x2"
                    />
                    {(x.eligibility === 'ineligible' || x.eligibility === 'review' || x.indemnification === 'not-indemnified' || x.rejectionReason) && (
                      <Area id={`reason-${x.season}`} label={x.eligibility === 'ineligible' ? 'Rejection reason (required)' : 'Reason'} value={x.rejectionReason || ''} onChange={(v) => setSeason(x.season, { rejectionReason: v })} placeholder="As the policy states it" />
                    )}
                    <SourceFields id={`pol-${x.season}`} legend="Program policy source" value={x.policySource} onChange={(src) => setSeason(x.season, { policySource: src })} help="Needed for a red “ineligible” — the policy that excludes it." />
                    <div className="fi">
                      <label className="fi__label" htmlFor={`ver-${x.season}`}>
                        Last verified
                      </label>
                      <div className="row gap-s">
                        <input id={`ver-${x.season}`} className="input grow" type="date" max={today} value={x.verifiedOn || ''} onChange={(ev) => setSeason(x.season, { verifiedOn: ev.target.value || undefined })} />
                        {x.verifiedOn !== today && (
                          <button type="button" className="btn btn--ghost" onClick={() => setSeason(x.season, { verifiedOn: today })}>
                            Today
                          </button>
                        )}
                      </div>
                    </div>
                    <Area id={`note-${x.season}`} label="Season note" value={x.note || ''} onChange={(v) => setSeason(x.season, { note: v })} placeholder="Optional" />
                    <button type="button" className="textlink scr-danger" onClick={() => confirm(`Remove the ${x.season} record from this binding?`) && set({ seasons: d.seasons.filter((y) => y.season !== x.season) })}>
                      Remove {x.season}
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          <SeasonAdder
            onAdd={(s) => {
              if (d.seasons.some((x) => x.season === s)) return setOpenSeason(s)
              set({ seasons: [...d.seasons, blankSeason(s)] })
              setOpenSeason(s)
            }}
            suggest={d.seasons.some((x) => x.season === scr.season) ? nextSeason() : scr.season}
          />
        </div>

        <PhotoEditor photos={d.photos} onChange={(photos) => set({ photos })} allowField />
        <label className="scr-check">
          <input type="checkbox" checked={d.commonReject} onChange={(e) => set({ commonReject: e.target.checked })} />
          <span>
            <b>Common reject.</b> Show it in the Common Rejects gallery while it is confirmed red for the season.
          </span>
        </label>
        {d.commonReject && <Area id="b-dist" label="Distinguishing visual characteristics" value={d.distinguishing || ''} onChange={(v) => set({ distinguishing: v })} placeholder="What to spot at a glance" />}
        <Area id="b-notes" label="Staff notes" value={d.notes || ''} onChange={(v) => set({ notes: v })} placeholder="Optional" />
        {err && (
          <p className="error-text" role="alert">
            {err}
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}

function SeasonAdder({ onAdd, suggest }: { onAdd: (s: string) => void; suggest: string | null }) {
  const [text, setText] = useState('')
  const parsed = text ? parseSeason(text) : null
  return (
    <div className="row gap-s wrap scr-seasonadd">
      {suggest && (
        <button type="button" className="btn btn--ghost btn--small" onClick={() => onAdd(suggest)}>
          <Icon name="plus" size={14} /> {suggest}
        </button>
      )}
      <input className="input input--compact" value={text} onChange={(e) => setText(e.target.value)} placeholder="Other season, e.g. 2024-25" aria-label="Add a season" inputMode="numeric" />
      <button
        type="button"
        className="btn btn--ghost btn--small"
        disabled={!parsed}
        onClick={() => {
          if (parsed) onAdd(parsed)
          setText('')
        }}
      >
        Add
      </button>
    </div>
  )
}

function Field({ id, label, value, onChange, placeholder, optional }: { id: string; label: string; value: string; onChange: (v: string) => void; placeholder?: string; optional?: boolean }) {
  return (
    <div className="fi">
      <label className="fi__label" htmlFor={id}>
        {label} {optional && <span className="fi__req">optional</span>}
      </label>
      <input id={id} className="input" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoComplete="off" />
    </div>
  )
}

export function Area({ id, label, value, onChange, placeholder }: { id: string; label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="fi">
      <label className="fi__label" htmlFor={id}>
        {label}
      </label>
      <textarea id={id} className="input scr-area" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} rows={2} />
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Season setting                                                      */
/* ------------------------------------------------------------------ */
function SeasonSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const scr = useScreening()
  const { toast } = useStore()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (open) setText(scr.settings.season || '')
  }, [open, scr.settings.season])
  const parsed = text.trim() ? parseSeason(text) : null
  const save = async (season?: string) => {
    setBusy(true)
    try {
      const s = await api.saveScreeningSettings(season ? { season } : {})
      scr.setSettings(s)
      toast(season ? `Reference season set to ${season}` : 'Reference season is automatic')
      onClose()
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet open={open} onClose={onClose} modal className="sheet--compact tk-sheet" kicker="Binding lookup" title="Reference season" labelledBy="season-title">
      <div className="form tk-form">
        <p className="muted">
          Signals are checked against one season’s records. Automatic is <b className="mono">{scr.automaticSeason}</b> (changes on 1 July). Set a season if the program switches lists on a different date.
        </p>
        <div className="fi">
          <label className="fi__label" htmlFor="season-in">
            Season
          </label>
          <input id="season-in" className="input mono" value={text} onChange={(e) => setText(e.target.value)} placeholder={scr.automaticSeason} inputMode="numeric" />
        </div>
        <div className="tk-sheet__foot">
          {scr.settings.season && (
            <button className="btn btn--ghost" onClick={() => save()} disabled={busy}>
              Use automatic
            </button>
          )}
          <button className="btn btn--primary grow" disabled={busy || !parsed} onClick={() => parsed && save(parsed)}>
            {parsed ? `Use ${parsed}` : 'Enter a season'}
          </button>
        </div>
      </div>
    </Sheet>
  )
}

/* ------------------------------------------------------------------ */
/* Manufacturer list import: preview first, one transaction             */
/* ------------------------------------------------------------------ */
function ImportListSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const scr = useScreening()
  const { toast } = useStore()
  const today = localToday()
  const [season, setSeason] = useState(scr.season)
  const [listStatus, setListStatus] = useState<'indemnified' | 'not-indemnified'>('indemnified')
  const [manufacturer, setManufacturer] = useState('')
  const [source, setSource] = useState<ScreeningSource | undefined>()
  const [verifiedOn, setVerifiedOn] = useState(today)
  const [textIn, setTextIn] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setSeason(scr.season)
    setTextIn('')
    setErr(null)
    setVerifiedOn(localToday())
  }, [open, scr.season])

  const parsed = useMemo(() => (textIn.trim() ? parseBindingList(textIn, { manufacturer, listStatus }) : null), [textIn, manufacturer, listStatus])
  const good = parsed?.rows.flatMap((r) => (r.row ? [r.row] : [])) || []
  const bad = parsed?.rows.filter((r) => r.error) || []
  const seasonOk = parseSeason(season)
  const preview = useMemo(
    () => (good.length && seasonOk ? mergeListImport(scr.bindings, { season: seasonOk, listStatus, source: source ?? { title: '', authorized: false }, verifiedOn, rows: good }) : null),
    [good, seasonOk, scr.bindings, listStatus, source, verifiedOn],
  )
  const ready = Boolean(good.length && seasonOk && source?.title.trim() && verifiedOn)

  const run = async () => {
    if (!ready || !seasonOk || !source) return
    setBusy(true)
    setErr(null)
    try {
      const r = await api.importBindingList({ season: seasonOk, listStatus, source, verifiedOn, rows: good })
      await scr.load(true)
      toast(`Imported: ${r.added} new, ${r.updated} updated`)
      onClose()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      modal
      size="full"
      className="sheet--compact tk-sheet scr-sheet"
      kicker="Binding lookup"
      title="Import a manufacturer list"
      labelledBy="import-list-title"
      footer={
        <div className="tk-sheet__foot">
          <button type="button" className="btn btn--primary grow" onClick={run} disabled={busy || !ready}>
            {busy ? 'Importing…' : good.length ? `Import ${good.length} binding${good.length === 1 ? '' : 's'}` : 'Import'}
          </button>
        </div>
      }
    >
      <div className="form tk-form">
        <div className="tk-two">
          <div className="fi">
            <label className="fi__label" htmlFor="imp-season">
              Season
            </label>
            <input id="imp-season" className="input mono" value={season} onChange={(e) => setSeason(e.target.value)} inputMode="numeric" aria-invalid={!seasonOk || undefined} />
          </div>
          <div className="fi">
            <label className="fi__label" htmlFor="imp-date">
              List checked on
            </label>
            <input id="imp-date" className="input" type="date" max={today} value={verifiedOn} onChange={(e) => setVerifiedOn(e.target.value)} />
          </div>
        </div>
        <Pick<'indemnified' | 'not-indemnified'>
          label="The models on this list are"
          options={[
            { value: 'indemnified', label: 'Indemnified' },
            { value: 'not-indemnified', label: 'Not indemnified' },
          ]}
          value={listStatus}
          onChange={setListStatus}
          className="tk-pick--even"
        />
        <Field id="imp-mfr" label="Manufacturer" optional value={manufacturer} onChange={setManufacturer} placeholder="For lists without a manufacturer column" />
        <SourceFields id="imp-src" legend="Source document" value={source} onChange={setSource} help="Required. Rows are confirmed only if this is marked authorized." />
        <div className="fi">
          <label className="fi__label" htmlFor="imp-text">
            The list
          </label>
          <p className="fi__help">
            A CSV with a header row (<span className="mono">manufacturer, model, aliases, status</span>; aliases separated by <span className="mono">;</span>), or one model per line copied from the document.
          </p>
          <label className="btn btn--ghost tk-file">
            <Icon name="upload" size={16} /> Choose a CSV or text file
            <input
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              onChange={async (e) => {
                const file = e.target.files?.[0]
                if (!file) return
                if (file.size > 2_000_000) return setErr('That file is larger than 2 MB.')
                setTextIn(await file.text())
              }}
            />
          </label>
          <textarea id="imp-text" className="input mono tk-csv" value={textIn} onChange={(e) => setTextIn(e.target.value)} placeholder={'manufacturer,model,aliases\n…'} spellCheck={false} autoCapitalize="off" autoCorrect="off" />
        </div>
        {parsed && (
          <div className="tk-preview" aria-live="polite">
            <p>
              <b>{good.length}</b> ready{bad.length ? <> · <b>{bad.length}</b> skipped</> : ''}
              {preview && (
                <>
                  {' '}
                  · {preview.added} new, {preview.updated} updated for {seasonOk}
                </>
              )}
            </p>
            {good.length > 0 && (
              <ul className="tk-preview__list">
                {good.slice(0, 5).map((g, i) => (
                  <li key={i}>
                    <span>
                      {g.manufacturer} {g.model}
                    </span>
                    <span className="mono">{INDEMNIFICATION_LABEL[g.indemnification]}</span>
                  </li>
                ))}
                {good.length > 5 && <li className="muted">…and {good.length - 5} more</li>}
              </ul>
            )}
            {bad.length > 0 && (
              <ul className="tk-flags">
                {bad.slice(0, 6).map((b) => (
                  <li key={b.line} className="tk-flag tk-flag--warn">
                    <Icon name="warning" size={15} />
                    <span>
                      Line {b.line}: {b.error}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {!source?.authorized && good.length > 0 && <p className="scr-warnline">Without “Authorized source” ticked, every imported row stays amber (unverified).</p>}
          </div>
        )}
        <p className="tk-fine">Only this season’s indemnification, source and date change. Eligibility, reasons, photos, notes and other seasons are kept. Bindings not on the list are not touched.</p>
        {err && (
          <p className="error-text" role="alert">
            {err}
          </p>
        )}
      </div>
    </Sheet>
  )
}
