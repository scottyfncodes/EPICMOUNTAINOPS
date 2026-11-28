import { useEffect, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { Answer, Department, EntityRef, Workflow } from '../../shared/types'
import { ChoiceList, type Choice } from '../components/Choices'
import { EntityActions } from '../components/Editor'
import { Icon } from '../components/Icon'
import { trustOf, TrustBadge, TrustStrip } from '../components/Trust'
import { Emblem, RefChip, RichText } from '../components/ui'
import { useCaptureTarget } from '../lib/capture'
import { fmtDate, hrefFor } from '../lib/meta'
import { useAnswerStatus } from '../lib/programs'
import { pushRecent, useAtlas, useStore } from '../lib/store'
import type { Program } from '../../shared/types'
import { NotFound } from './NotFound'

/** A titled block of the answer screen; renders nothing when it has nothing to say. */
function Block({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={`ablock ${className}`}>
      <h2 className="ablock__title">{title}</h2>
      {children}
    </section>
  )
}

function Bullets({ items }: { items?: string[] }) {
  return (
    <ul className="ablock__list">
      {items!.map((t, i) => (
        <li key={i}>
          <RichText text={t} as="span" />
        </li>
      ))}
    </ul>
  )
}

const has = (xs?: string[]) => Boolean(xs && xs.some((x) => x.trim()))

/** Workflow steps an answer links to, as rows that open the step in the field guide. */
function stepChoices(links: EntityRef[], get: (id: string) => any): Choice[] {
  return links
    .filter((l) => l.type === 'workflow')
    .map((l) => {
      const w = get(l.id) as Workflow | undefined
      if (!w || w.type !== 'workflow') return null
      const node = l.nodeId ? w.nodes.find((n) => n.id === l.nodeId) : undefined
      return {
        key: l.id + (l.nodeId || ''),
        to: `${hrefFor(w, node?.id)}${node ? '&' : '?'}view=guide`,
        title: node ? node.label : w.title,
        detail: (
          <>
            <span className="mono">{w.code}</span> {node ? w.title : 'Whole workflow'}
          </>
        ),
        lead: <Icon name="flow" size={18} />,
      }
    })
    .filter(Boolean) as Choice[]
}

export function AnswerPage() {
  const { id } = useParams()
  const atlas = useAtlas()
  const { canEdit } = useStore()
  const a = atlas.get<Answer>(id)
  const statusOf = useAnswerStatus()
  useEffect(() => {
    if (a) pushRecent({ type: 'answer', id: a.id })
  }, [a?.id])
  useCaptureTarget(a ? { type: 'answer', id: a.id, label: a.title } : null)
  if (!a || a.type !== 'answer') return <NotFound what="answer" />

  const depts = a.departmentIds.map((d) => atlas.get<Department>(d)).filter((d): d is Department => d?.type === 'department')
  const steps = stepChoices(a.links, (x) => atlas.get(x))
  const related = a.links.filter((l) => l.type !== 'workflow')
  const more = atlas
    .list('answer')
    .filter((o) => o.id !== a.id && o.departmentIds.some((d) => a.departmentIds.includes(d)))
    .slice(0, 3)
  const shown = statusOf(a)
  const verified = shown === 'verified'
  const programs = (a.programIds || []).map((p) => atlas.get<Program>(p)).filter((p): p is Program => p?.type === 'program')
  const why =
    shown !== a.status
      ? `Relies on ${programs.map((p) => p.title).join(' and ')}, whose current terms ${shown === 'outdated' ? 'have ended' : 'aren’t verified'} — so this answer isn’t either.`
      : undefined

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
      <h1 className="answer__q">{a.title}</h1>
      <TrustStrip entity={a} status={shown} why={why} />

      <div className="answer__a">
        <RichText text={a.answer} />
      </div>

      {a.sayThis?.trim() &&
        (verified ? (
          <section className="saythis" aria-label="Say this to the customer">
            <h2 className="ablock__title">Say this</h2>
            <p className="saythis__text">{a.sayThis}</p>
          </section>
        ) : (
          <p className="saythis-held">
            <Icon name="lock" size={14} /> Suggested customer wording appears once this answer is verified.
          </p>
        ))}

      {has(a.rules) && (
        <Block title="Rules">
          <Bullets items={a.rules} />
        </Block>
      )}
      {has(a.exclusions) && (
        <Block title="Doesn’t cover">
          <Bullets items={a.exclusions} />
        </Block>
      )}
      {has(a.exceptions) && (
        <Block title="Exceptions">
          <Bullets items={a.exceptions} />
        </Block>
      )}
      {(has(a.nextSteps) || steps.length > 0) && (
        <Block title="Next steps">
          {has(a.nextSteps) && <Bullets items={a.nextSteps} />}
          <ChoiceList items={steps} label="Open the step" className="picklist--compact" />
        </Block>
      )}

      <Block title="If this doesn’t cover it" className="ablock--escalate">
        <RichText text={a.escalation?.trim() || 'Ask a lead or the manager on shift. Don’t guess on policy or prices.'} />
      </Block>

      {programs.length > 0 && (
        <Block title="Program">
          <ChoiceList
            className="picklist--compact"
            label="Programs this relies on"
            items={programs.map((p) => ({ key: p.id, to: hrefFor(p), title: p.title, detail: 'Current terms, dates and past seasons', lead: <Icon name={p.kind === 'promotion' ? 'tag' : 'calendar'} size={18} /> }))}
          />
        </Block>
      )}

      {(related.length > 0 || more.length > 0) && (
        <Block title="Related">
          {related.length > 0 && (
            <div className="chips">
              {related.map((l) => (
                <RefChip key={l.id + (l.nodeId || '')} id={l.id} nodeId={l.nodeId} />
              ))}
            </div>
          )}
          <ChoiceList
            className="picklist--compact"
            label="More questions"
            items={more.map((o) => ({ key: o.id, to: hrefFor(o), title: o.title, detail: <TrustBadge status={statusOf(o)} />, lead: <Icon name="question" size={18} /> }))}
          />
        </Block>
      )}

      <Block title="Source" className="ablock--source">
        <dl className="provenance">
          <div>
            <dt>Status</dt>
            <dd>{trustOf(shown, a.lastVerifiedAt).label}</dd>
          </div>
          <div>
            <dt>Last verified</dt>
            <dd>{a.lastVerifiedAt ? fmtDate(a.lastVerifiedAt) : 'Never'}</dd>
          </div>
          <div>
            <dt>Updated</dt>
            <dd>{fmtDate(a.updatedAt)}</dd>
          </div>
        </dl>
        {a.source && <p className="prose provenance__note">{a.source}</p>}
        {a.sourceIds?.length ? (
          <div className="chips">
            {a.sourceIds.map((s) => (
              <SourceChip key={s} id={s} />
            ))}
          </div>
        ) : null}
        {canEdit && (
          <div className="answer__owner">
            <EntityActions entity={a} />
          </div>
        )}
      </Block>

      <nav className="answer__exit" aria-label="Not what you need?">
        <p>Not what you need?</p>
        <div className="row gap-s wrap">
          <Link className="btn btn--ghost" to="/search">
            <Icon name="search" size={16} /> Search
          </Link>
          <Link className="btn btn--ghost" to="/">
            <Icon name="home" size={16} /> Home
          </Link>
        </div>
      </nav>
    </article>
  )
}

/** A source chip that opens the public page directly when there is one. */
function SourceChip({ id }: { id: string }) {
  const atlas = useAtlas()
  const s = atlas.get(id)
  if (s?.type === 'source' && s.url)
    return (
      <a className="chip chip--source" href={s.url} target="_blank" rel="noopener noreferrer">
        <Icon name="link" size={14} />
        <span>{s.title}</span>
      </a>
    )
  return <RefChip id={id} />
}

/** Every question, grouped by department. */
export function AnswersIndex() {
  const atlas = useAtlas()
  const answers = atlas.list('answer')
  const statusOf = useAnswerStatus()
  const row = (o: Answer): Choice => ({ key: o.id, to: hrefFor(o), title: o.title, detail: <TrustBadge status={statusOf(o)} />, lead: <Icon name="question" size={18} /> })
  const groups = atlas.departments
    .map((d) => ({ d, items: answers.filter((o) => o.departmentIds.includes(d.id)) }))
    .filter((g) => g.items.length)
  const loose = answers.filter((o) => !o.departmentIds.some((d) => atlas.get(d)))
  return (
    <div className="page page--narrow">
      <h1 className="answer__q">All questions</h1>
      <p className="lede lede--small muted">Every standard answer, by department. A question can appear under more than one.</p>
      {groups.map(({ d, items }) => (
        <section key={d.id} className="homesec">
          <h2 className="homehead">{d.title}</h2>
          <ChoiceList items={items.map(row)} label={d.title} />
        </section>
      ))}
      {loose.length > 0 && (
        <section className="homesec">
          <h2 className="homehead">Other</h2>
          <ChoiceList items={loose.map(row)} label="Other questions" />
        </section>
      )}
      {!answers.length && <p className="muted">No answers yet.</p>}
    </div>
  )
}
