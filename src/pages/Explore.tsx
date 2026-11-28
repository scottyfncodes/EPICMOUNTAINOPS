import { ChoiceList, type Choice } from '../components/Choices'
import { Icon } from '../components/Icon'
import { RouteMap } from '../components/RouteMap'
import { useAtlas, useStore } from '../lib/store'

/**
 * Explore & learn: the comprehensive material (maps, systems, glossary, the
 * route map) for when there is time to learn — plus the owner's tools, kept
 * out of the way of someone with a customer in front of them.
 */
export function Explore() {
  const atlas = useAtlas()
  const { canEdit, isPrivate, requestEdit, lock, state } = useStore()
  const n = (t: Parameters<typeof atlas.list>[0]) => atlas.list(t).length
  const open = atlas.list('note').filter((x) => x.kind === 'question' && !x.resolved).length

  const learn: Choice[] = [
    { key: 'answers', to: '/answers', title: 'All questions', detail: `${n('answer')} standard answers, by department`, lead: <Icon name="question" /> },
    { key: 'depts', to: '/departments', title: 'Departments in depth', detail: 'Responsibilities, topics, systems and hand-offs', lead: <Icon name="peaks" /> },
    { key: 'workflows', to: '/workflows', title: 'Workflow maps', detail: `${n('workflow')} procedures as maps or step-by-step guides`, lead: <Icon name="flow" /> },
    { key: 'systems', to: '/systems', title: 'Systems & equipment', detail: `${n('system') + n('equipment')} entries, with every step that uses them`, lead: <Icon name="system" /> },
    { key: 'glossary', to: '/glossary', title: 'Glossary', detail: `${n('glossary')} terms, linked wherever they appear`, lead: <Icon name="book" /> },
  ]

  const owner: Choice[] = canEdit
    ? [
        { key: 'review', to: '/review', title: 'Review queue', detail: `${open} open question${open === 1 ? '' : 's'} · verification · sources`, lead: <Icon name="inbox" /> },
        { key: 'add', to: '/add', title: 'Add information', detail: 'Answers, workflows, terms, screenshots, observations', lead: <Icon name="plus" /> },
      ]
    : []

  return (
    <div className="page page--narrow">
      <h1 className="answer__q">Explore &amp; learn</h1>
      <p className="lede lede--small muted">For when there’s time to learn how it all fits together.</p>

      <section className="homesec" aria-labelledby="h-learn">
        <h2 id="h-learn" className="homehead">
          Reference
        </h2>
        <ChoiceList items={learn} label="Reference" />
      </section>

      <section className="homesec" id="routes" aria-labelledby="h-routes">
        <h2 id="h-routes" className="homehead">
          How work moves
        </h2>
        <RouteMap />
      </section>

      <section className="homesec" aria-labelledby="h-owner">
        <h2 id="h-owner" className="homehead">
          {canEdit ? 'Owner tools' : 'This device'}
        </h2>
        <ChoiceList items={owner} label="Owner tools" />
        <div className="row gap-s wrap homesec__actions">
          {canEdit ? (
            <button
              className="btn btn--ghost"
              onClick={() => {
                if (confirm('Lock editing on this device?')) lock()
              }}
            >
              <Icon name="unlock" size={16} /> Lock editing
            </button>
          ) : (
            <>
              <button className="btn btn--ghost" onClick={requestEdit}>
                <Icon name="key" size={16} /> Unlock editing
              </button>
              {isPrivate && state === 'ready' && (
                <button className="btn btn--ghost" onClick={lock}>
                  <Icon name="lock" size={16} /> Lock this device
                </button>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  )
}
