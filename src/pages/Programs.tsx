import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  compareTerms,
  draftNextTerm,
  happeningNow,
  isDate,
  lifecycle,
  LIFECYCLE_LABEL,
  rangeText,
  whenText,
  type Lifecycle,
  type LifecycleState,
  type ListDiff,
} from '../../shared/programs'
import { STATUSES, type Department, type Program, type ProgramTerm, type Status } from '../../shared/types'
import { ChoiceList, type Choice } from '../components/Choices'
import { EntityActions } from '../components/Editor'
import { RefPicker } from '../components/Forms'
import { Icon } from '../components/Icon'
import { Sheet } from '../components/Sheet'
import { trustOf, TrustBadge, TrustStrip } from '../components/Trust'
import { Emblem, RefChip, RichText } from '../components/ui'
import { useCaptureTarget } from '../lib/capture'
import { fmtDate, hrefFor } from '../lib/meta'
import { useAnswerStatus, usePrograms } from '../lib/programs'
import { pushRecent, useAtlas, useStore, useToday } from '../lib/store'
import { NotFound } from './NotFound'

const KIND_LABEL: Record<Program['kind'], string> = { permanent: 'Program', seasonal: 'Seasonal program', promotion: 'Promotion' }

/** State in words plus a shape — never colour alone. */
export function StateMark({ state }: { state: LifecycleState }) {
  return (
    <span className={`lstate lstate--${state}`}>
      <span className="lstate__dot" aria-hidden="true" />
      {LIFECYCLE_LABEL[state]}
    </span>
  )
}

function lifeDetail(l: Lifecycle): string {
  const when = whenText(l)
  const range = l.term ? rangeText(l.term) : l.window ? rangeText(l.window) : undefined
  return [when, range && !when?.startsWith('Until') ? range : undefined].filter(Boolean).join(' · ')
}

/* ------------------------------------------------------------------ */
/* Home: Happening now                                                 */
/* ------------------------------------------------------------------ */
export function HappeningNow() {
  const programs = usePrograms()
  const rank: Record<LifecycleState, number> = { active: 0, awaiting: 1, upcoming: 2, expired: 3, dormant: 4 }
  const items = programs
    .filter(({ program, life }) => happeningNow(life, program.kind))
    // Ending soonest first; open-ended programs last.
    .sort((a, b) => rank[a.life.state] - rank[b.life.state] || (a.life.daysLeft ?? a.life.daysUntil ?? 9999) - (b.life.daysLeft ?? b.life.daysUntil ?? 9999))
  if (!items.length) return null
  const rows: Choice[] = items.map(({ program, life }) => ({
    key: program.id,
    to: hrefFor(program),
    title: program.title,
    detail: (
      <>
        <StateMark state={life.state} />
        {whenText(life) && <span className="hn__when"> · {whenText(life)}</span>}
      </>
    ),
    lead: <Icon name={program.kind === 'promotion' ? 'tag' : 'calendar'} />,
  }))
  return (
    <section className="homesec" aria-labelledby="h-now">
      <h2 id="h-now" className="homehead">
        Happening now
      </h2>
      <ChoiceList items={rows} label="Happening now" />
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* All programs                                                        */
/* ------------------------------------------------------------------ */
export function ProgramsIndex() {
  const programs = usePrograms()
  const { canEdit } = useStore()
  const groups: { title: string; states: LifecycleState[] }[] = [
    { title: 'Running now', states: ['active'] },
    { title: 'Needs confirming', states: ['awaiting'] },
    { title: 'Coming up', states: ['upcoming'] },
    { title: 'Not running', states: ['dormant'] },
    { title: 'Ended', states: ['expired'] },
  ]
  const row = ({ program, life }: (typeof programs)[number]): Choice => ({
    key: program.id,
    to: hrefFor(program),
    title: program.title,
    detail: (
      <>
        {KIND_LABEL[program.kind]}
        {lifeDetail(life) && ` · ${lifeDetail(life)}`}
      </>
    ),
    lead: <Icon name={program.kind === 'promotion' ? 'tag' : 'calendar'} size={18} />,
  })
  return (
    <div className="page page--narrow">
      <h1 className="answer__q">Programs &amp; seasons</h1>
      <p className="lede lede--small muted">Programs, seasons and promotions, with the terms in force today and every past season. Whether something is running is worked out from its dates.</p>
      {groups.map((g) => {
        const items = programs.filter((p) => g.states.includes(p.life.state))
        if (!items.length) return null
        return (
          <section key={g.title} className="homesec">
            <h2 className="homehead">{g.title}</h2>
            <ChoiceList items={items.map(row)} label={g.title} />
          </section>
        )
      })}
      {!programs.length && <p className="muted">No programs yet.</p>}
      {canEdit && (
        <p className="homesec">
          <Link className="btn btn--ghost" to="/add/program">
            <Icon name="plus" size={16} /> New program or promotion
          </Link>
        </p>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* One program                                                         */
/* ------------------------------------------------------------------ */
function Block({ title, children, id }: { title: string; children: ReactNode; id?: string }) {
  return (
    <section className="ablock" id={id}>
      <h2 className="ablock__title">{title}</h2>
      {children}
    </section>
  )
}

function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="ablock__list">
      {items.map((t, i) => (
        <li key={i}>
          <RichText text={t} as="span" />
        </li>
      ))}
    </ul>
  )
}

function SourceChips({ ids }: { ids?: string[] }) {
  const atlas = useAtlas()
  if (!ids?.length) return null
  return (
    <div className="chips">
      {ids.map((id) => {
        const s = atlas.get(id)
        return s?.type === 'source' && s.url ? (
          <a key={id} className="chip chip--source" href={s.url} target="_blank" rel="noopener noreferrer">
            <Icon name="link" size={14} />
            <span>{s.title}</span>
          </a>
        ) : (
          <RefChip key={id} id={id} />
        )
      })}
    </div>
  )
}

/** One season's terms, in full. */
function TermBody({ term, onEdit }: { term: ProgramTerm; onEdit?: () => void }) {
  return (
    <div className="term">
      <dl className="term__meta">
        <div>
          <dt>Dates</dt>
          <dd>{rangeText(term)}</dd>
        </div>
        <div>
          <dt>Trust</dt>
          <dd>
            <TrustBadge status={term.status} />
          </dd>
        </div>
      </dl>
      {term.eligibility?.trim() && (
        <Block title="Who qualifies">
          <RichText text={term.eligibility} />
        </Block>
      )}
      {term.rules.length > 0 && (
        <Block title="Rules">
          <Bullets items={term.rules} />
        </Block>
      )}
      {term.exclusions.length > 0 && (
        <Block title="Doesn’t cover">
          <Bullets items={term.exclusions} />
        </Block>
      )}
      {(term.source?.trim() || term.sourceIds?.length) && (
        <Block title="Source">
          {term.source?.trim() && <p className="prose">{term.source}</p>}
          <SourceChips ids={term.sourceIds} />
          {term.lastVerifiedAt && <p className="muted term__checked">Checked {fmtDate(term.lastVerifiedAt)}</p>}
        </Block>
      )}
      {onEdit && (
        <button className="btn btn--ghost btn--small term__edit" onClick={onEdit}>
          <Icon name="edit" size={15} /> Edit these terms
        </button>
      )}
    </div>
  )
}

function stateSentence(l: Lifecycle): { tone: string; title: string; detail: string } {
  const when = lifeDetail(l)
  switch (l.state) {
    case 'active':
      return { tone: 'verified', title: `Running now${l.term ? ` · ${l.term.label}` : ''}`, detail: when || 'No end date published.' }
    case 'awaiting':
      return l.term
        ? { tone: 'caution', title: `Awaiting verification · ${l.term.label}`, detail: `${when ? when + '. ' : ''}These terms haven’t been confirmed. Check with a lead before quoting them.` }
        : {
            tone: 'caution',
            title: 'Awaiting verification',
            detail: `${when ? when + '. ' : ''}This season’s terms haven’t been entered or confirmed yet. Don’t quote last season’s.`,
          }
    case 'upcoming':
      return { tone: 'firsthand', title: `Coming up${l.term ? ` · ${l.term.label}` : ''}`, detail: when || 'Starts soon.' }
    case 'expired':
      return { tone: 'stale', title: 'Ended', detail: `${when ? when + '. ' : ''}Kept for reference only — it doesn’t apply now.` }
    case 'dormant':
      return { tone: 'stale', title: 'Not running', detail: when ? `${when}.` : 'Outside its season.' }
  }
}

export function ProgramPage() {
  const { id } = useParams()
  const atlas = useAtlas()
  const today = useToday()
  const { canEdit, save, toast } = useStore()
  const statusOf = useAnswerStatus()
  const p = atlas.get<Program>(id)
  const [editing, setEditing] = useState<{ term: ProgramTerm; isNew: boolean } | null>(null)
  useEffect(() => {
    if (p) pushRecent({ type: 'program', id: p.id })
  }, [p?.id])
  useCaptureTarget(p ? { type: 'program', id: p.id, label: p.title } : null)
  const life = useMemo(() => (p?.type === 'program' ? lifecycle(p, today) : null), [p, today])
  if (!p || p.type !== 'program' || !life) return <NotFound what="program" />

  const depts = p.departmentIds.map((d) => atlas.get<Department>(d)).filter((d): d is Department => d?.type === 'department')
  const answers = atlas.list('answer').filter((a) => a.programIds?.includes(p.id))
  const s = stateSentence(life)
  const shown = life.term
  const history = [...p.terms].filter((t) => t !== shown).sort((a, b) => (b.from || b.to || '').localeCompare(a.from || a.to || ''))
  const canDraft = canEdit && (life.needsTerms || (p.kind !== 'permanent' && (life.state === 'expired' || life.state === 'dormant')))

  const saveTerms = async (terms: ProgramTerm[], note: string) => {
    await save({ ...p, terms }, { note })
  }
  const startDraft = async () => {
    const draft = draftNextTerm(p, today)
    try {
      await saveTerms([...p.terms, draft], `Season prep: started ${draft.label} from ${life.last?.label || 'the latest terms'}`)
      toast(`${draft.label} started as an unverified draft`)
      setEditing({ term: draft, isNew: false })
    } catch {
      /* toast shown */
    }
  }

  return (
    <article className="page page--answer">
      {depts.length > 0 && (
        <nav className="crumbs" aria-label="Departments">
          {depts.map((d) => (
            <Link key={d.id} to={hrefFor(d)} className="crumbs__item">
              <Emblem dept={d} size={16} />
              {d.title}
            </Link>
          ))}
        </nav>
      )}
      <p className="kicker">{KIND_LABEL[p.kind]}</p>
      <h1 className="answer__q">{p.title}</h1>
      <div className={`trust trust--${s.tone}`} role="note" aria-label={`Status: ${s.title}`}>
        <span className={`lstate__dot lstate__dot--big lstate--${life.state}`} aria-hidden="true" />
        <div>
          <b className="trust__label">{s.title}</b>
          <span className="trust__detail">{s.detail}</span>
        </div>
      </div>
      {p.summary && (
        <div className="answer__a">
          <RichText text={p.summary} />
        </div>
      )}
      {p.locations && (
        <p className="program__where">
          <Icon name="map" size={15} /> {p.locations}
        </p>
      )}

      {shown ? (
        <section className="ablock program__current" aria-labelledby="h-current">
          <h2 id="h-current" className="program__termtitle">
            {shown.label}
          </h2>
          {life.state !== 'active' && life.state !== 'upcoming' && <TrustStrip entity={{ status: shown.status }} status={shown.status} />}
          <TermBody term={shown} onEdit={canEdit ? () => setEditing({ term: shown, isNew: false }) : undefined} />
        </section>
      ) : (
        life.last && (
          <details className="lastseason">
            <summary>
              <Icon name="history" size={16} /> {life.last.label} — last season, not current policy
            </summary>
            <TermBody term={life.last} />
          </details>
        )
      )}

      {canDraft && (
        <div className="seasonprep">
          <p>
            <b>Season prep.</b> Start the next season’s terms as an unverified draft copied from {life.last?.label || 'the latest terms'}. Last season’s terms stay as they are.
          </p>
          <button className="btn btn--primary" onClick={startDraft}>
            <Icon name="plus" size={16} /> Start next season’s terms
          </button>
        </div>
      )}

      {answers.length > 0 && (
        <Block title="Questions about it">
          <ChoiceList
            className="picklist--compact"
            label="Questions"
            items={answers.map((a) => ({ key: a.id, to: hrefFor(a), title: a.title, detail: <TrustBadge status={statusOf(a)} />, lead: <Icon name="question" size={18} /> }))}
          />
        </Block>
      )}

      {p.description && (
        <Block title="About">
          <RichText text={p.description} />
        </Block>
      )}

      {history.length > 0 && (
        <Block title="Other seasons" id="history">
          <div className="seasons">
            {history.map((t) => (
              <details key={t.id} className="season">
                <summary>
                  <span className="season__label">{t.label}</span>
                  <span className="season__range">{rangeText(t)}</span>
                  <TrustBadge status={t.status} />
                </summary>
                <TermBody term={t} onEdit={canEdit ? () => setEditing({ term: t, isNew: false }) : undefined} />
              </details>
            ))}
          </div>
        </Block>
      )}

      {p.terms.length >= 2 && <Compare program={p} />}

      {canEdit && (
        <Block title="Owner">
          <div className="row gap-s wrap">
            <button
              className="btn btn--ghost"
              onClick={() =>
                setEditing({ term: { id: `t-${today}`, label: '', rules: [], exclusions: [], status: 'unverified', sourceIds: [] }, isNew: true })
              }
            >
              <Icon name="plus" size={16} /> Add terms
            </button>
          </div>
          <div className="answer__owner">
            <EntityActions entity={p} />
          </div>
        </Block>
      )}

      {editing && (
        <TermEditor
          program={p}
          term={editing.term}
          isNew={editing.isNew}
          onClose={() => setEditing(null)}
          onSave={async (t, note) => {
            const terms = editing.isNew ? [...p.terms, t] : p.terms.map((x) => (x.id === editing.term.id ? t : x))
            await saveTerms(terms, note)
            setEditing(null)
          }}
        />
      )}
    </article>
  )
}

/* ------------------------------------------------------------------ */
/* Compare seasons                                                     */
/* ------------------------------------------------------------------ */
function DiffList({ title, d }: { title: string; d: ListDiff }) {
  if (!d.added.length && !d.removed.length && !d.same.length) return null
  return (
    <div className="diff__group">
      <h3 className="diff__title">{title}</h3>
      <ul className="diff">
        {d.added.map((x, i) => (
          <li key={'a' + i} className="diff--add">
            <span className="diff__sign" aria-label="Added">
              +
            </span>
            {x}
          </li>
        ))}
        {d.removed.map((x, i) => (
          <li key={'r' + i} className="diff--del">
            <span className="diff__sign" aria-label="Removed">
              −
            </span>
            <s>{x}</s>
          </li>
        ))}
        {d.same.length > 0 && (
          <li className="diff--same">
            <span className="diff__sign" aria-hidden="true">
              =
            </span>
            {d.same.length} unchanged
          </li>
        )}
      </ul>
    </div>
  )
}

function Compare({ program }: { program: Program }) {
  const sorted = [...program.terms].sort((a, b) => (a.from || a.to || '').localeCompare(b.from || b.to || ''))
  const [olderId, setOlderId] = useState(sorted.at(-2)!.id)
  const [newerId, setNewerId] = useState(sorted.at(-1)!.id)
  const older = sorted.find((t) => t.id === olderId) || sorted.at(-2)!
  const newer = sorted.find((t) => t.id === newerId) || sorted.at(-1)!
  const d = compareTerms(older, newer)
  const nothing = !d.dates.changed && !d.eligibility.changed && !d.rules.added.length && !d.rules.removed.length && !d.exclusions.added.length && !d.exclusions.removed.length
  return (
    <Block title="Compare seasons" id="compare">
      <div className="compare__pick">
        <label>
          <span>From</span>
          <select className="input" value={older.id} onChange={(e) => setOlderId(e.target.value)}>
            {sorted.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <Icon name="chevron" size={16} />
        <label>
          <span>To</span>
          <select className="input" value={newer.id} onChange={(e) => setNewerId(e.target.value)}>
            {sorted.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {older.id === newer.id ? (
        <p className="muted">Pick two different seasons.</p>
      ) : nothing ? (
        <p className="muted">No differences in dates, eligibility, rules or exclusions.</p>
      ) : (
        <div className="compare">
          {d.dates.changed && (
            <p className="compare__line">
              <b>Dates</b> {d.dates.older} → {d.dates.newer}
            </p>
          )}
          {d.eligibility.changed && (
            <p className="compare__line">
              <b>Who qualifies</b> {d.eligibility.older || '—'} → {d.eligibility.newer || '—'}
            </p>
          )}
          <DiffList title="Rules" d={d.rules} />
          <DiffList title="Doesn’t cover" d={d.exclusions} />
        </div>
      )}
    </Block>
  )
}

/* ------------------------------------------------------------------ */
/* Term editor (owner)                                                 */
/* ------------------------------------------------------------------ */
const lines = (s: string) =>
  s
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean)

function TermEditor({
  program,
  term,
  isNew,
  onClose,
  onSave,
}: {
  program: Program
  term: ProgramTerm
  isNew: boolean
  onClose: () => void
  onSave: (t: ProgramTerm, note: string) => Promise<void>
}) {
  const atlas = useAtlas()
  const [label, setLabel] = useState(term.label)
  const [from, setFrom] = useState(term.from || '')
  const [to, setTo] = useState(term.to || '')
  const [eligibility, setEligibility] = useState(term.eligibility || '')
  const [rules, setRules] = useState(term.rules.join('\n'))
  const [exclusions, setExclusions] = useState(term.exclusions.join('\n'))
  const [status, setStatus] = useState<Status>(term.status)
  const [source, setSource] = useState(term.source || '')
  const [sourceIds, setSourceIds] = useState<string[]>(term.sourceIds || [])
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    if (!label.trim()) return setErr('Give these terms a label, e.g. “2026–27 season”.')
    if ((from && !isDate(from)) || (to && !isDate(to))) return setErr('Dates must be complete.')
    if (from && to && to < from) return setErr('The end date is before the start date.')
    if (status === 'verified' && !source.trim() && !sourceIds.some((id) => atlas.get(id)?.type === 'source' && (atlas.get(id) as any).authorized))
      return setErr('Verified terms need an authorized source: describe it, or link a source marked authorized.')
    let id = term.id
    if (isNew) {
      id =
        label
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 36) || term.id
      while (program.terms.some((t) => t.id === id)) id += '-2'
    }
    const next: ProgramTerm = {
      id,
      label: label.trim(),
      from: from || undefined,
      to: to || undefined,
      eligibility: eligibility.trim() || undefined,
      rules: lines(rules),
      exclusions: lines(exclusions),
      status,
      source: source.trim() || undefined,
      sourceIds,
      lastVerifiedAt: status === 'verified' ? (term.status === 'verified' ? term.lastVerifiedAt : new Date().toISOString()) : term.lastVerifiedAt,
    }
    setBusy(true)
    setErr(null)
    try {
      await onSave(next, isNew ? `Added terms: ${next.label}` : status !== term.status ? `${next.label}: ${trustOf(term.status).label} → ${trustOf(status).label}` : `Edited terms: ${next.label}`)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      modal
      size="full"
      kicker={program.title}
      title={isNew ? 'Add terms' : `Edit ${term.label}`}
      className="sheet--editor"
      footer={
        <div className="editor-foot">
          {err && (
            <p className="error-text" role="alert">
              {err}
            </p>
          )}
          <div className="row gap-s wrap">
            <button className="btn btn--primary" onClick={submit} disabled={busy}>
              {busy ? 'Saving…' : 'Save terms'}
            </button>
            <button className="btn btn--ghost" onClick={onClose} disabled={busy}>
              Cancel
            </button>
          </div>
        </div>
      }
    >
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <div className="fi">
          <label className="fi__label" htmlFor="t-label">
            Label
          </label>
          <input id="t-label" className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. 2026–27 season, Black Friday 2026" maxLength={80} />
        </div>
        <div className="termdates">
          <div className="fi">
            <label className="fi__label" htmlFor="t-from">
              Starts <span className="fi__req">blank = already running</span>
            </label>
            <input id="t-from" type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div className="fi">
            <label className="fi__label" htmlFor="t-to">
              Ends <span className="fi__req">blank = no end date</span>
            </label>
            <input id="t-to" type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        </div>
        <div className="fi">
          <label className="fi__label" htmlFor="t-elig">
            Who qualifies
          </label>
          <textarea id="t-elig" className="input" rows={2} value={eligibility} onChange={(e) => setEligibility(e.target.value)} maxLength={500} />
        </div>
        <div className="fi">
          <label className="fi__label" htmlFor="t-rules">
            Rules <span className="fi__req">one per line</span>
          </label>
          <textarea id="t-rules" className="input" rows={5} value={rules} onChange={(e) => setRules(e.target.value)} />
        </div>
        <div className="fi">
          <label className="fi__label" htmlFor="t-excl">
            Doesn’t cover <span className="fi__req">one per line</span>
          </label>
          <textarea id="t-excl" className="input" rows={4} value={exclusions} onChange={(e) => setExclusions(e.target.value)} />
        </div>
        <div className="fi">
          <label className="fi__label" htmlFor="t-status">
            Trust
          </label>
          <select id="t-status" className="input" value={status} onChange={(e) => setStatus(e.target.value as Status)}>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {trustOf(s).label}
              </option>
            ))}
          </select>
          <small className="fi__help">Only Verified or first-hand terms make the program show as running. Draft terms show as awaiting verification.</small>
        </div>
        <div className="fi">
          <label className="fi__label" htmlFor="t-source">
            Source / reference
          </label>
          <input id="t-source" className="input" value={source} onChange={(e) => setSource(e.target.value)} placeholder="e.g. Store manager memo, Nov 2026" />
        </div>
        <div className="fi">
          <span className="fi__label">Linked sources</span>
          <RefPicker types={['source']} value={sourceIds} onChange={setSourceIds} />
        </div>
      </form>
    </Sheet>
  )
}
