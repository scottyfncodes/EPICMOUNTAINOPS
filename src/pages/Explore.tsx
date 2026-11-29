import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChoiceList, type Choice } from '../components/Choices'
import { Icon } from '../components/Icon'
import { RouteMap } from '../components/RouteMap'
import { api, passkeyRegister, type PasskeyInfo } from '../lib/api'
import { fmtDate, relTime } from '../lib/meta'
import { useAtlas, useStore } from '../lib/store'

/**
 * Explore & learn: the comprehensive material (maps, systems, glossary, the
 * route map) for when there is time to learn — plus the owner's tools, kept
 * out of the way of someone with a customer in front of them.
 */
export function Explore() {
  const atlas = useAtlas()
  const { canEdit, isPrivate, requestEdit, lock, state } = useStore()
  const navigate = useNavigate()
  const n = (t: Parameters<typeof atlas.list>[0]) => atlas.list(t).length
  const open = atlas.list('note').filter((x) => x.kind === 'question' && !x.resolved).length

  const learn: Choice[] = [
    { key: 'answers', to: '/answers', title: 'All questions', detail: `${n('answer')} standard answers, by department`, lead: <Icon name="question" /> },
    { key: 'programs', to: '/programs', title: 'Programs & seasons', detail: `${n('program')} programs and promotions, with past seasons`, lead: <Icon name="calendar" /> },
    { key: 'perks', to: '/perks', title: 'Employee perks', detail: 'Benefits, discounts, where they apply and how to redeem', lead: <Icon name="gift" /> },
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
              onClick={async () => {
                if (!confirm('Sign out on this device?')) return
                await lock()
                navigate('/', { replace: true })
              }}
            >
              <Icon name="unlock" size={16} /> Sign out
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
        {canEdit && <Passkeys />}
      </section>
    </div>
  )
}

/** The owner's passkeys: which devices can sign in, when each was last used. */
function Passkeys() {
  const { toast, lock } = useStore()
  const navigate = useNavigate()
  const [list, setList] = useState<PasskeyInfo[] | null>(null)
  const [busy, setBusy] = useState(false)
  const reload = () =>
    api
      .passkeys()
      .then(setList)
      .catch(() => setList([]))
  useEffect(() => {
    reload()
  }, [])
  if (!list) return null
  return (
    <div className="passkeys">
      <h3 className="passkeys__title">Sign-in passkeys</h3>
      {list.length ? (
        <ul className="passkeys__list">
          {list.map((k) => (
            <li key={k.id} className="passkeys__item">
              <Icon name="key" size={18} />
              <span className="passkeys__main">
                <b>{k.name}</b>
                {k.current && <span className="tag">This device</span>}
                <span className="passkeys__meta">
                  Added {fmtDate(k.createdAt)}
                  {k.lastUsedAt ? ` · last used ${relTime(k.lastUsedAt)}` : ''}
                </span>
              </span>
              <button
                className="btn btn--ghost btn--small"
                aria-label={`Remove passkey ${k.name}`}
                onClick={async () => {
                  if (!confirm(k.current ? 'Remove this device’s passkey? You’ll be signed out here.' : `Remove “${k.name}”? It will no longer sign in.`)) return
                  await api.removePasskey(k.id)
                  if (k.current) {
                    await lock()
                    navigate('/', { replace: true })
                  }
                  else reload()
                }}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">No passkeys yet — add one so this device signs in with Face ID or Touch ID.</p>
      )}
      <button
        className="btn btn--ghost"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          try {
            await passkeyRegister()
            toast('Passkey added')
            reload()
          } catch (e) {
            toast((e as Error).message, 'error')
          } finally {
            setBusy(false)
          }
        }}
      >
        <Icon name="plus" size={16} /> Add a passkey
      </button>
    </div>
  )
}
