import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  allLocations,
  availableAt,
  fmtPerkDay,
  LIMIT_PERIODS,
  needsAttention,
  newUseId,
  PERIOD,
  perkScore,
  perkTrust,
  PerkError,
  seasonOfDay,
  sourceAuthorizes,
  TRUST_RANK,
  usageSummary,
  validatePerk,
  whereText,
  type LimitPeriod,
  type Perk,
  type PerkCategory,
  type PerkPersonal,
  type PerkTrust,
} from '../../shared/perks'
import { parseSeason } from '../../shared/screening'
import { STATUSES, type Status } from '../../shared/types'
import { Icon } from '../components/Icon'
import { Sheet } from '../components/Sheet'
import { trustOf } from '../components/Trust'
import { EmptyState, StatusGlyph } from '../components/ui'
import { api } from '../lib/api'
import { usePerks } from '../lib/perks'
import { useStore, useToday } from '../lib/store'

/* ------------------------------------------------------------------ */
/* Shared pieces                                                       */
/* ------------------------------------------------------------------ */
/** The owner's tools and private layer need both: an editing session here, and the server agreeing it's the owner. */
function useOwner() {
  const { canEdit } = useStore()
  const perks = usePerks()
  return canEdit && perks.owner
}

/** The standing reminder: what this section is, and what is authoritative. */
function PerksNotice({ compact = false }: { compact?: boolean }) {
  return (
    <p className={`perk-notice ${compact ? 'is-compact' : ''}`} role="note">
      <Icon name="info" size={16} />
      <span>
        <b>Personal reference, not an official benefits resource.</b> Official company resources are authoritative — confirm a perk there before relying on it.
      </span>
    </p>
  )
}

const TONE: Record<PerkTrust['state'], string> = { verified: 'verified', reverify: 'caution', unverified: 'caution', outdated: 'stale' }

function TrustGlyph({ trust, status, size = 13 }: { trust: PerkTrust; status: Status; size?: number }) {
  if (trust.state === 'reverify') return <Icon name="history" size={size + 2} className="perk-glyph" />
  const s: Status = trust.state === 'verified' ? 'verified' : trust.state === 'outdated' ? 'outdated' : status === 'observed' ? 'observed' : 'unverified'
  return <StatusGlyph status={s} size={size} />
}

/** Compact trust for lists: shape + words. */
export function PerkTrustMark({ trust, status }: { trust: PerkTrust; status: Status }) {
  const short = trust.state === 'verified' ? 'Verified' : trust.state === 'reverify' ? 'Re-verify' : trust.state === 'outdated' ? trust.label : status === 'observed' ? 'First-hand' : 'Unverified'
  return (
    <span className={`perk-trust perk-trust--${trust.state} ${status === 'observed' && trust.state === 'unverified' ? 'is-firsthand' : ''}`} title={trust.detail}>
      <TrustGlyph trust={trust} status={status} />
      {short}
    </span>
  )
}

function Star({ on }: { on: boolean }) {
  return <Icon name="star" size={22} className={`perk-star ${on ? 'is-on' : ''}`} />
}

function FavoriteButton({ perk, className = '' }: { perk: Perk; className?: string }) {
  const perks = usePerks()
  const { toast } = useStore()
  const mine = perks.personalFor(perk.id)
  const toggle = async () => {
    const next = { ...mine, favorite: !mine.favorite }
    perks.putPersonal(next)
    try {
      perks.putPersonal(await api.savePerkPersonal(next))
    } catch (e) {
      perks.putPersonal(mine)
      toast((e as Error).message, 'error')
    }
  }
  return (
    <button className={`iconbtn iconbtn--lg perk-fav ${className}`} onClick={toggle} aria-pressed={mine.favorite} aria-label={mine.favorite ? `Remove ${perk.title} from favorites` : `Add ${perk.title} to favorites`}>
      <Star on={mine.favorite} />
    </button>
  )
}

function Loading() {
  return (
    <div className="skeleton-list" aria-busy="true">
      <span />
      <span />
      <span />
    </div>
  )
}

/** Loads perks when a perks screen opens; employee-only, so a signed-out visitor sees nothing but a sign-in. */
function PerksGate({ children }: { children: ReactNode }) {
  const perks = usePerks()
  const { requestEdit } = useStore()
  useEffect(() => {
    perks.want()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  if (perks.state === 'locked')
    return (
      <div className="page page--narrow perks">
        <h1 className="answer__q">Employee perks</h1>
        <EmptyState
          icon="lock"
          title="Employees only"
          action={
            <button className="btn btn--primary" onClick={requestEdit}>
              Sign in
            </button>
          }
        >
          Perks are employee-only information, so they open only after signing in on this device.
        </EmptyState>
      </div>
    )
  if (perks.state === 'error' && !perks.categories.length)
    return (
      <div className="page page--narrow perks">
        <h1 className="answer__q">Employee perks</h1>
        <EmptyState
          icon="warning"
          title="Couldn’t load perks"
          action={
            <button className="btn btn--ghost" onClick={() => perks.load()}>
              Try again
            </button>
          }
        >
          {perks.error}
        </EmptyState>
      </div>
    )
  if (!perks.categories.length)
    return (
      <div className="page page--narrow perks">
        <h1 className="answer__q">Employee perks</h1>
        <Loading />
      </div>
    )
  return <>{children}</>
}

/* ------------------------------------------------------------------ */
/* All perks                                                           */
/* ------------------------------------------------------------------ */
type View = 'all' | 'favorites' | 'attention' | 'archived'

export function PerksIndex() {
  return (
    <PerksGate>
      <PerksList />
    </PerksGate>
  )
}

function PerksList() {
  const perks = usePerks()
  const owner = useOwner()
  const today = useToday()
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState(params.get('q') || '')
  const [editing, setEditing] = useState(false)
  const [managing, setManaging] = useState(false)
  const navigate = useNavigate()
  const view = ((owner && params.get('view')) || 'all') as View
  const cat = params.get('category') || ''
  const where = params.get('where') || ''

  const setParam = (k: string, v: string) =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p)
        if (v) n.set(k, v)
        else n.delete(k)
        return n
      },
      { replace: true },
    )
  // Keep the query in the URL so Back returns to the same results.
  useEffect(() => {
    const t = setTimeout(() => setParam('q', q.trim()), 300)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  const catTitle = (id: string) => perks.category(id)?.title || 'Uncategorized'
  const rows = useMemo(
    () =>
      perks.perks.map((p) => ({
        p,
        trust: perkTrust(p, today),
        fav: Boolean(perks.personal[p.id]?.favorite),
      })),
    [perks.perks, perks.personal, today],
  )
  const live = rows.filter((r) => !r.p.archived)
  const counts = {
    favorites: live.filter((r) => r.fav).length,
    attention: live.filter((r) => needsAttention(r.trust)).length,
    archived: rows.length - live.length,
  }

  const base = view === 'archived' ? rows.filter((r) => r.p.archived) : live
  const filtered = base
    .filter((r) => (view === 'favorites' ? r.fav : view === 'attention' ? needsAttention(r.trust) : true))
    .filter((r) => !cat || r.p.categoryId === cat)
    .filter((r) => availableAt(r.p, where))
    .map((r) => ({ ...r, score: perkScore(r.p, catTitle(r.p.categoryId), q) }))
    .filter((r) => r.score > 0)
  const byRank = (a: (typeof filtered)[number], b: (typeof filtered)[number]) =>
    Number(b.fav) - Number(a.fav) || TRUST_RANK[a.trust.state] - TRUST_RANK[b.trust.state] || a.p.title.localeCompare(b.p.title)
  const searching = q.trim().length > 0
  const sorted = [...filtered].sort((a, b) => (searching ? b.score - a.score : 0) || byRank(a, b))
  const grouped = !searching && !cat && view === 'all'

  const categories = perks.categories.filter((c) => !c.archived)
  const locations = allLocations(live.map((r) => r.p))
  const empty = categories.filter((c) => !live.some((r) => r.p.categoryId === c.id))
  const narrowed = searching || cat || where || view !== 'all'

  return (
    <div className="page page--narrow perks">
      <div className="perks__head">
        <h1 className="answer__q">Employee perks</h1>
        {owner && (
          <button className="btn btn--primary btn--small" onClick={() => setEditing(true)}>
            <Icon name="plus" size={16} /> Perk
          </button>
        )}
      </div>
      <p className="lede lede--small muted">What you get, where you can use it, and how to redeem it.</p>

      <div className="searchbar tk-find__bar tk-find__bar--page" role="search">
        <Icon name="search" size={20} />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search perks, places, discounts"
          aria-label="Search perks"
          autoComplete="off"
          enterKeyHint="search"
        />
        {q && (
          <button className="iconbtn iconbtn--lg" onClick={() => setQ('')} aria-label="Clear search">
            <Icon name="close" size={18} />
          </button>
        )}
      </div>

      <div className="tk-filters perks__filters">
        <label className="perks__select">
          <span className="sr-only">Category</span>
          <select className="input tk-filters__cat" value={cat} onChange={(e) => setParam('category', e.target.value)}>
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </label>
        <label className="perks__select">
          <span className="sr-only">Where</span>
          <select className="input tk-filters__cat" value={where} onChange={(e) => setParam('where', e.target.value)}>
            <option value="">Anywhere</option>
            <option value="company">Company-wide only</option>
            {locations.length > 0 && (
              <optgroup label="Usable at">
                {locations.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
      </div>
      {owner && (
        <div className="tk-filters perks__views" role="group" aria-label="Show">
          {(
            [
              ['all', 'All'],
              ['favorites', `Favorites ${counts.favorites}`],
              ['attention', `Needs checking ${counts.attention}`],
              ...(counts.archived ? [['archived', `Archived ${counts.archived}`]] : []),
            ] as [View, string][]
          ).map(([v, label]) => (
            <button key={v} className={`tk-chip ${view === v ? 'is-on' : ''}`} aria-pressed={view === v} onClick={() => setParam('view', v === 'all' ? '' : v)}>
              {v === 'favorites' && <Icon name="star" size={14} className={`perk-star ${view === v ? '' : 'is-on'}`} />}
              {label}
            </button>
          ))}
        </div>
      )}
      {where && where !== 'company' && <p className="tk-fine perks__wherenote">Showing perks listed for {where}, plus company-wide perks.</p>}

      {!live.length && view !== 'archived' ? (
        <div className="perks__empty">
          <EmptyState
            icon="gift"
            title="No perks recorded yet"
            action={
              owner ? (
                <button className="btn btn--primary" onClick={() => setEditing(true)}>
                  <Icon name="plus" size={16} /> Add the first perk
                </button>
              ) : undefined
            }
          >
            {owner
              ? 'Add perks from official company resources as you confirm them. Nothing is pre-loaded, and categories stay empty until you add something real.'
              : 'Nothing has been added yet. Check the official company resources for current benefits.'}
          </EmptyState>
          <p className="homehead perks__cats-label">Categories</p>
          <ul className="perks__catlist">
            {categories.map((c) => (
              <li key={c.id}>{c.title}</li>
            ))}
          </ul>
        </div>
      ) : !sorted.length ? (
        <EmptyState icon="search" title={searching ? `Nothing matches “${q.trim()}”` : 'No perks here'}>
          {narrowed ? 'Try fewer words, or clear a filter.' : undefined}
          {narrowed && (
            <div className="perks__reset">
              <button
                className="btn btn--ghost btn--small"
                onClick={() => {
                  setQ('')
                  setParams({}, { replace: true })
                }}
              >
                Clear search and filters
              </button>
            </div>
          )}
        </EmptyState>
      ) : grouped ? (
        categories
          .map((c) => ({ c, items: sorted.filter((r) => r.p.categoryId === c.id) }))
          .filter((g) => g.items.length)
          .map(({ c, items }) => (
            <section key={c.id} className="homesec" aria-labelledby={`h-${c.id}`}>
              <h2 id={`h-${c.id}`} className="homehead perks__cathead">
                <span>{c.title}</span>
                <span className="perks__count">{items.length}</span>
              </h2>
              <PerkRows rows={items} owner={owner} />
            </section>
          ))
      ) : (
        <>
          <p className="tk-count">{sorted.length === base.length ? `${sorted.length} perk${sorted.length === 1 ? '' : 's'}` : `${sorted.length} of ${base.length}`}</p>
          <PerkRows rows={sorted} owner={owner} showCategory={!cat} />
        </>
      )}

      {grouped && live.length > 0 && owner && empty.length > 0 && (
        <p className="tk-fine">
          <b>Nothing recorded yet:</b> {empty.map((c) => c.title).join(' · ')}
        </p>
      )}

      {owner && (
        <section className="homesec perks__owner" aria-labelledby="h-perk-owner">
          <h2 id="h-perk-owner" className="homehead">
            Owner
          </h2>
          <div className="row gap-s wrap">
            <button className="btn btn--ghost" onClick={() => setManaging(true)}>
              <Icon name="layers" size={16} /> Categories
            </button>
          </div>
          <p className="tk-fine">
            Perks verified in an earlier season are flagged <b>Re-verify</b> from 1 July. Expired perks and perks for a past season show as not current. <i>Needs checking</i> lists everything that isn’t verified for this season, or expires within 30 days.
          </p>
        </section>
      )}
      <PerksNotice compact />

      {editing && <PerkEditor perk={null} defaultCategory={cat} onClose={() => setEditing(false)} onSaved={(p) => navigate(`/perks/${p.id}`)} />}
      {managing && <CategoriesSheet onClose={() => setManaging(false)} />}
    </div>
  )
}

function PerkRows({ rows, owner, showCategory = false }: { rows: { p: Perk; trust: PerkTrust }[]; owner: boolean; showCategory?: boolean }) {
  const perks = usePerks()
  const today = useToday()
  return (
    <ul className="perk-list" aria-label="Perks">
      {rows.map(({ p, trust }) => {
        const usage = owner && p.limit ? usageSummary(p, perks.personalFor(p.id).uses, today) : null
        return (
          <li key={p.id} className={`perk-row is-${trust.state}`}>
            <Link to={`/perks/${p.id}`} className="perk-row__main" viewTransition>
              {showCategory && <span className="perk-row__cat">{perks.category(p.categoryId)?.title}</span>}
              <span className="perk-row__title">{p.title}</span>
              {p.value && <span className="perk-row__value">{p.value}</span>}
              <span className="perk-row__where">
                <Icon name="map" size={14} />
                {whereText(p)}
              </span>
              <span className="perk-row__foot">
                <PerkTrustMark trust={trust} status={p.status} />
                {trust.expiringIn !== undefined && trust.state !== 'outdated' && (
                  <span className="perk-flag">{trust.expiringIn === 0 ? 'Expires today' : `Expires in ${trust.expiringIn} day${trust.expiringIn === 1 ? '' : 's'}`}</span>
                )}
                {usage && <span className={`perk-flag ${usage.remaining === 0 ? 'is-out' : 'is-count'}`}>{usage.remaining} of {usage.limit} left {usage.per}</span>}
              </span>
            </Link>
            {owner && !p.archived && <FavoriteButton perk={p} className="perk-row__fav" />}
          </li>
        )
      })}
    </ul>
  )
}

/* ------------------------------------------------------------------ */
/* One perk                                                            */
/* ------------------------------------------------------------------ */
export function PerkPage() {
  return (
    <PerksGate>
      <PerkDetail />
    </PerksGate>
  )
}

function Block({ title, children, className = '' }: { title: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`ablock ${className}`}>
      <h2 className="ablock__title">{title}</h2>
      {children}
    </section>
  )
}

function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="ablock__list">
      {items.map((t, i) => (
        <li key={i}>{t}</li>
      ))}
    </ul>
  )
}

function ExtLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="chip chip--source perk-link" href={href} target="_blank" rel="noopener noreferrer">
      <Icon name="external" size={14} />
      <span>{children}</span>
    </a>
  )
}

function PerkDetail() {
  const { id = '' } = useParams()
  const perks = usePerks()
  const owner = useOwner()
  const today = useToday()
  const { toast } = useStore()
  const [editing, setEditing] = useState(false)
  const p = perks.perk(id)

  if (!p)
    return (
      <div className="page page--narrow perks">
        <EmptyState
          icon="gift"
          title="Perk not found"
          action={
            <Link className="btn btn--ghost" to="/perks">
              All perks
            </Link>
          }
        >
          It may have been archived, or the link is incomplete.
        </EmptyState>
      </div>
    )

  const trust = perkTrust(p, today)
  const cat = perks.category(p.categoryId)
  const tone = trust.state === 'unverified' && p.status === 'observed' ? 'firsthand' : TONE[trust.state]
  const canVerify = sourceAuthorizes(p.source)

  const save = async (patch: Partial<Perk>, note: string, done: string) => {
    try {
      const saved = await api.savePerk<Perk>({ ...p, ...patch }, { baseUpdatedAt: p.updatedAt, note })
      perks.put(saved)
      toast(done)
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }

  return (
    <article className="page page--answer perks">
      <nav className="crumbs" aria-label="Section">
        <Link to="/perks" className="crumbs__item">
          <Icon name="gift" size={15} /> Perks
        </Link>
        {cat && (
          <Link to={`/perks?category=${cat.id}`} className="crumbs__item">
            {cat.title}
          </Link>
        )}
      </nav>
      <div className="perk__title">
        <h1 className="answer__q">{p.title}</h1>
        {owner && !p.archived && <FavoriteButton perk={p} />}
      </div>
      {p.archived && (
        <div className="trust trust--stale" role="note">
          <Icon name="inbox" size={16} />
          <div>
            <b className="trust__label">Archived</b>
            <span className="trust__detail">Hidden from the perks list{p.archivedAt ? ` since ${fmtPerkDay(p.archivedAt.slice(0, 10))}` : ''}. Restore it to show it again.</span>
          </div>
        </div>
      )}
      <div className={`trust trust--${tone}`} role="note" aria-label={`Trust: ${trust.label}`}>
        <TrustGlyph trust={trust} status={p.status} size={16} />
        <div>
          <b className="trust__label">{trust.label}</b>
          <span className="trust__detail">{trust.detail}</span>
          {trust.expiringIn !== undefined && trust.state !== 'outdated' && (
            <span className="trust__detail trust__illus">{trust.expiringIn === 0 ? 'Expires today.' : `Expires ${fmtPerkDay(p.expires!)} — in ${trust.expiringIn} day${trust.expiringIn === 1 ? '' : 's'}.`}</span>
          )}
        </div>
      </div>

      {/* The three questions, answered first. */}
      <div className="perk-key">
        <section className="perk-key__q" aria-labelledby="k-what">
          <h2 id="k-what" className="ablock__title">
            What you get
          </h2>
          {p.value ? <p className="perk-key__value">{p.value}</p> : !p.summary && <p className="muted">Not recorded.</p>}
          {p.summary && <p className="perk-key__summary">{p.summary}</p>}
        </section>
        <section className="perk-key__q" aria-labelledby="k-where">
          <h2 id="k-where" className="ablock__title">
            Where you can use it
          </h2>
          {p.companyWide && (
            <p className="perk-key__where">
              <Icon name="peaks" size={18} /> Company-wide
            </p>
          )}
          {p.locations.length > 0 && (
            <ul className="perk-places">
              {p.locations.map((l) => (
                <li key={l}>
                  <Link to={`/perks?where=${encodeURIComponent(l)}`}>{l}</Link>
                </li>
              ))}
            </ul>
          )}
          {!p.companyWide && !p.locations.length && <p className="muted">Not recorded.</p>}
        </section>
        <section className="perk-key__q" aria-labelledby="k-how">
          <h2 id="k-how" className="ablock__title">
            How to redeem
          </h2>
          {p.redeem.length ? (
            <ol className="perk-steps">
              {p.redeem.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
          ) : (
            <p className="muted">Not recorded.</p>
          )}
        </section>
      </div>

      {p.eligibility && (
        <Block title="Who’s eligible">
          <p className="prose perk-prose">{p.eligibility}</p>
        </Block>
      )}
      {p.restrictions.length > 0 && (
        <Block title="Restrictions & exclusions">
          <Bullets items={p.restrictions} />
        </Block>
      )}
      {p.blackout && (
        <Block title="Blackout dates">
          <p className="prose perk-prose">{p.blackout}</p>
        </Block>
      )}
      {(p.limit || p.limitNote) && (
        <Block title="Usage limit">
          {p.limit && (
            <p className="perk-limit">
              <b>{p.limit.count}</b> {PERIOD[p.limit.period].label.toLowerCase()}
              {p.limit.period === 'season' && <span className="muted"> · seasons run Jul 1 – Jun 30</span>}
            </p>
          )}
          {p.limitNote && <p className="prose perk-prose">{p.limitNote}</p>}
        </Block>
      )}
      {(p.expires || p.season) && (
        <Block title="When">
          <dl className="term__meta perk-when">
            {p.season && (
              <div>
                <dt>Season</dt>
                <dd>
                  {p.season}
                  {p.season === seasonOfDay(today) ? ' (this season)' : p.season > seasonOfDay(today) ? ' (upcoming)' : ' (past)'}
                </dd>
              </div>
            )}
            {p.expires && (
              <div>
                <dt>{p.expires < today ? 'Expired' : 'Expires'}</dt>
                <dd>{fmtPerkDay(p.expires)}</dd>
              </div>
            )}
          </dl>
        </Block>
      )}
      {(p.source || p.links.length > 0) && (
        <Block title="Official source & links">
          {p.source && (
            <div className="perk-source">
              <p className="prose perk-prose">
                {p.source.url ? (
                  <a href={p.source.url} target="_blank" rel="noopener noreferrer" className="textlink">
                    {p.source.title} <Icon name="external" size={13} />
                  </a>
                ) : (
                  p.source.title
                )}
              </p>
              <p className="perk-source__meta">
                {p.source.authorized ? 'Official company resource' : 'Not marked as an official resource'}
                {p.verifiedOn ? ` · last checked ${fmtPerkDay(p.verifiedOn)}` : ''}
              </p>
            </div>
          )}
          {p.links.length > 0 && (
            <div className="chips">
              {p.links.map((l) => (
                <ExtLink key={l.url} href={l.url}>
                  {l.label}
                </ExtLink>
              ))}
            </div>
          )}
        </Block>
      )}

      {owner && <MyPerk perk={p} />}

      {owner && (
        <Block title="Owner" className="perk-ownerblock">
          <div className="row gap-s wrap">
            <button className="btn btn--ghost" onClick={() => setEditing(true)}>
              <Icon name="edit" size={16} /> Edit
            </button>
            {!p.archived && (
              <button
                className="btn btn--ghost"
                onClick={() =>
                  canVerify
                    ? save({ status: 'verified', verifiedOn: today }, `Verified against ${p.source!.title}`, 'Marked verified today')
                    : (toast('Add the official source first, and confirm it’s an authorized company resource.', 'info'), setEditing(true))
                }
              >
                <Icon name="checkCircle" size={16} /> Verified today
              </button>
            )}
            {p.archived ? (
              <button className="btn btn--ghost" onClick={() => save({ archived: false }, 'Restored', 'Restored')}>
                <Icon name="undo" size={16} /> Restore
              </button>
            ) : (
              <button
                className="btn btn--ghost"
                onClick={() => {
                  if (confirm(`Archive “${p.title}”? It leaves the perks list; you can restore it from Archived.`)) save({ archived: true }, 'Archived', 'Archived')
                }}
              >
                <Icon name="inbox" size={16} /> Archive
              </button>
            )}
          </div>
          <p className="tk-fine">
            {canVerify
              ? 'Verified today confirms you’ve just checked this against its official source.'
              : 'To verify, name the official source in Edit and confirm it’s an authorized company resource.'}
          </p>
          <History id={p.id} />
        </Block>
      )}

      <PerksNotice compact />
      {editing && <PerkEditor perk={p} onClose={() => setEditing(false)} onSaved={() => setEditing(false)} />}
    </article>
  )
}

function History({ id }: { id: string }) {
  const [list, setList] = useState<{ id: number; action: string; note?: string; createdAt: string; status?: string }[] | null>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (open && !list)
      api
        .perkHistory(id)
        .then(setList)
        .catch(() => setList([]))
  }, [open, list, id])
  const words: Record<string, string> = { create: 'Created', update: 'Edited', archive: 'Archived', restore: 'Restored' }
  return (
    <details className="perk-history" onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary>
        <Icon name="history" size={16} /> History
      </summary>
      {!list ? (
        <p className="muted">Loading…</p>
      ) : (
        <ul>
          {list.map((h) => (
            <li key={h.id}>
              <span className="mono">{fmtPerkDay(h.createdAt.slice(0, 10))}</span> {words[h.action] || h.action}
              {h.note && h.note !== words[h.action] ? ` — ${h.note}` : ''}
            </li>
          ))}
        </ul>
      )}
    </details>
  )
}

/* ------------------------------------------------------------------ */
/* The owner's private layer: notes and usage                          */
/* ------------------------------------------------------------------ */
function MyPerk({ perk }: { perk: Perk }) {
  const perks = usePerks()
  const today = useToday()
  const { toast } = useStore()
  const mine = perks.personalFor(perk.id)
  const [notes, setNotes] = useState(mine.notes || '')
  const [savedNotes, setSavedNotes] = useState(mine.notes || '')
  const [busy, setBusy] = useState(false)
  const [when, setWhen] = useState(today)
  const [useNote, setUseNote] = useState('')
  const usage = usageSummary(perk, mine.uses, today)

  const write = async (next: PerkPersonal, ok?: string) => {
    perks.putPersonal(next)
    setBusy(true)
    try {
      const saved = await api.savePerkPersonal({ perkId: next.perkId, favorite: next.favorite, notes: next.notes, uses: next.uses })
      perks.putPersonal(saved)
      if (ok) toast(ok)
      return true
    } catch (e) {
      perks.putPersonal(mine)
      toast((e as Error).message, 'error')
      return false
    } finally {
      setBusy(false)
    }
  }

  const logUse = async () => {
    if (!when || when > today) return toast('Pick today or an earlier date.', 'info')
    const next = { ...mine, uses: [{ id: newUseId(), on: when, note: useNote.trim() || undefined }, ...mine.uses].sort((a, b) => b.on.localeCompare(a.on)) }
    if (await write(next, 'Use logged')) {
      setUseNote('')
      setWhen(today)
    }
  }

  return (
    <section className="perk-mine" aria-labelledby="h-mine">
      <h2 id="h-mine" className="perk-mine__title">
        <Icon name="lock" size={15} /> Just for you
        <span className="perk-mine__private">Private — never shown to anyone else</span>
      </h2>

      {perk.limit && (
        <div className="perk-usage">
          <div className={`perk-usage__meter ${usage.remaining === 0 ? 'is-out' : ''}`}>
            <span className="perk-usage__big">{usage.remaining}</span>
            <span>
              of {usage.limit} left {usage.per}
              {usage.over && <b className="perk-usage__over"> · {usage.used - usage.limit!} over the limit</b>}
            </span>
          </div>
          <div className="perk-usage__bar" role="img" aria-label={`${usage.used} of ${usage.limit} used ${usage.per}`}>
            {Array.from({ length: Math.min(usage.limit!, 20) }, (_, i) => (
              <span key={i} className={i < usage.used ? 'is-used' : ''} />
            ))}
          </div>
        </div>
      )}

      <div className="perk-log">
        <div className="perk-log__form">
          <div className="fi">
            <label className="fi__label" htmlFor="use-when">
              {perk.limit ? 'Log a use' : 'Track a use'}
            </label>
            <input id="use-when" type="date" className="input" value={when} max={today} onChange={(e) => setWhen(e.target.value)} />
          </div>
          <div className="fi">
            <label className="fi__label" htmlFor="use-note">
              Note <span className="fi__req">optional</span>
            </label>
            <input id="use-note" className="input" value={useNote} onChange={(e) => setUseNote(e.target.value)} maxLength={200} placeholder="e.g. Ticket for a friend" />
          </div>
          <button className="btn btn--primary" onClick={logUse} disabled={busy}>
            <Icon name="plus" size={16} /> Log use
          </button>
        </div>
        {mine.uses.length > 0 && (
          <ul className="perk-log__list" aria-label="Logged uses">
            {mine.uses.slice(0, 30).map((u) => (
              <li key={u.id}>
                <span className="mono">{fmtPerkDay(u.on)}</span>
                {u.note && <span className="perk-log__note">{u.note}</span>}
                <button
                  className="iconbtn"
                  aria-label={`Remove the use on ${fmtPerkDay(u.on)}`}
                  disabled={busy}
                  onClick={() => write({ ...mine, uses: mine.uses.filter((x) => x.id !== u.id) }, 'Use removed')}
                >
                  <Icon name="close" size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="fi perk-notes">
        <label className="fi__label" htmlFor="perk-notes">
          My notes
        </label>
        <textarea id="perk-notes" className="input" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={4000} placeholder="Reminders, who to ask, what worked last time" />
        {notes !== savedNotes && (
          <div className="row gap-s">
            <button
              className="btn btn--primary btn--small"
              disabled={busy}
              onClick={async () => {
                if (await write({ ...mine, notes: notes.trim() || undefined }, 'Notes saved')) setSavedNotes(notes)
              }}
            >
              Save notes
            </button>
            <button className="btn btn--ghost btn--small" onClick={() => setNotes(savedNotes)} disabled={busy}>
              Discard
            </button>
          </div>
        )}
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* Editor (owner)                                                      */
/* ------------------------------------------------------------------ */
const lines = (s: string) =>
  s
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean)

/** "Label https://…" per line → links. A bare address is labelled with its site. */
function parseLinks(s: string): { label: string; url: string }[] {
  return lines(s).map((l) => {
    const m = /(https?:\/\/\S+)\s*$/.exec(l)
    if (!m) return { label: l, url: l }
    return { label: l.slice(0, m.index).replace(/[\s:|–—-]+$/, '').trim(), url: m[1] }
  })
}

function PerkEditor({ perk, defaultCategory, onClose, onSaved }: { perk: Perk | null; defaultCategory?: string; onClose: () => void; onSaved: (p: Perk) => void }) {
  const perks = usePerks()
  const today = useToday()
  const { toast } = useStore()
  const cats = perks.categories.filter((c) => !c.archived || c.id === perk?.categoryId)
  const [f, setF] = useState(() => ({
    title: perk?.title || '',
    categoryId: perk?.categoryId || defaultCategory || '',
    value: perk?.value || '',
    summary: perk?.summary || '',
    eligibility: perk?.eligibility || '',
    companyWide: perk?.companyWide || false,
    locations: perk?.locations.join('\n') || '',
    redeem: perk?.redeem.join('\n') || '',
    restrictions: perk?.restrictions.join('\n') || '',
    blackout: perk?.blackout || '',
    limitCount: perk?.limit ? String(perk.limit.count) : '',
    limitPeriod: (perk?.limit?.period || 'season') as LimitPeriod,
    limitNote: perk?.limitNote || '',
    expires: perk?.expires || '',
    season: perk?.season || '',
    sourceTitle: perk?.source?.title || '',
    sourceUrl: perk?.source?.url || '',
    authorized: perk?.source?.authorized || false,
    links: perk?.links.map((l) => `${l.label} ${l.url}`).join('\n') || '',
    status: (perk?.status || 'unverified') as Status,
  }))
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }))

  const submit = async () => {
    setErr(null)
    let season: string | undefined
    if (f.season.trim()) {
      const s = parseSeason(f.season)
      if (!s) return setErr('Season must look like 2026-27.')
      season = s
    }
    const draft = {
      ...(perk || {}),
      kind: 'perk' as const,
      title: f.title,
      categoryId: f.categoryId,
      value: f.value,
      summary: f.summary,
      eligibility: f.eligibility,
      companyWide: f.companyWide,
      locations: lines(f.locations),
      redeem: lines(f.redeem),
      restrictions: lines(f.restrictions),
      blackout: f.blackout,
      limit: f.limitCount.trim() ? { count: Number(f.limitCount), period: f.limitPeriod } : undefined,
      limitNote: f.limitNote,
      expires: f.expires || undefined,
      season,
      source: f.sourceTitle.trim() || f.sourceUrl.trim() ? { title: f.sourceTitle, url: f.sourceUrl, authorized: f.authorized } : undefined,
      links: parseLinks(f.links),
      status: f.status,
      // Becoming Verified stamps today; staying Verified keeps the date it was last checked.
      verifiedOn: f.status === 'verified' ? (perk?.status === 'verified' ? perk.verifiedOn : today) : perk?.verifiedOn,
    }
    try {
      validatePerk(draft, today)
    } catch (e) {
      return setErr(e instanceof PerkError ? e.message : 'Check the form.')
    }
    setBusy(true)
    try {
      const note = !perk ? 'Created' : f.status !== perk.status ? `${trustOf(perk.status).label} → ${trustOf(f.status).label}` : 'Edited'
      const saved = await api.savePerk<Perk>(draft, { baseUpdatedAt: perk?.updatedAt, note })
      perks.put(saved)
      toast(perk ? 'Saved' : 'Perk added')
      onSaved(saved)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const field = (id: string, label: ReactNode, input: ReactNode, help?: ReactNode) => (
    <div className="fi">
      <label className="fi__label" htmlFor={id}>
        {label}
      </label>
      {input}
      {help && <small className="fi__help">{help}</small>}
    </div>
  )

  return (
    <Sheet
      open
      onClose={onClose}
      modal
      size="full"
      kicker="Employee perks"
      title={perk ? `Edit ${perk.title}` : 'New perk'}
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
              {busy ? 'Saving…' : perk ? 'Save' : 'Add perk'}
            </button>
            <button className="btn btn--ghost" onClick={onClose} disabled={busy}>
              Cancel
            </button>
          </div>
        </div>
      }
    >
      <form
        className="form perk-form"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <p className="tk-fine perk-form__rule">Record only what an official company resource says. Leave anything you haven’t confirmed blank.</p>
        {field('pf-title', 'Perk name', <input id="pf-title" className="input" value={f.title} onChange={(e) => set('title', e.target.value)} maxLength={120} />)}
        {field(
          'pf-cat',
          'Category',
          <select id="pf-cat" className="input" value={f.categoryId} onChange={(e) => set('categoryId', e.target.value)}>
            <option value="">Choose…</option>
            {cats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>,
        )}

        <h3 className="perk-form__group">What you get</h3>
        {field('pf-value', 'Benefit value or discount', <input id="pf-value" className="input" value={f.value} onChange={(e) => set('value', e.target.value)} maxLength={120} />, 'As printed in the source, e.g. a percentage, an amount or “free”.')}
        {field('pf-summary', 'Summary', <textarea id="pf-summary" className="input" rows={2} value={f.summary} onChange={(e) => set('summary', e.target.value)} maxLength={600} />)}
        {field('pf-elig', 'Who’s eligible', <textarea id="pf-elig" className="input" rows={2} value={f.eligibility} onChange={(e) => set('eligibility', e.target.value)} maxLength={800} />)}

        <h3 className="perk-form__group">Where</h3>
        <label className="check">
          <input type="checkbox" checked={f.companyWide} onChange={(e) => set('companyWide', e.target.checked)} />
          <span>
            Company-wide
            <small>Usable at every company location.</small>
          </span>
        </label>
        {field(
          'pf-loc',
          <>
            Participating resorts & locations <span className="fi__req">one per line</span>
          </>,
          <textarea id="pf-loc" className="input" rows={3} value={f.locations} onChange={(e) => set('locations', e.target.value)} />,
          'Use the same spelling each time, so filtering by location finds them together.',
        )}

        <h3 className="perk-form__group">How to redeem</h3>
        {field(
          'pf-redeem',
          <>
            Steps <span className="fi__req">one per line</span>
          </>,
          <textarea id="pf-redeem" className="input" rows={4} value={f.redeem} onChange={(e) => set('redeem', e.target.value)} />,
        )}
        {field(
          'pf-restr',
          <>
            Restrictions & exclusions <span className="fi__req">one per line</span>
          </>,
          <textarea id="pf-restr" className="input" rows={3} value={f.restrictions} onChange={(e) => set('restrictions', e.target.value)} />,
        )}
        {field('pf-blackout', 'Blackout dates', <input id="pf-blackout" className="input" value={f.blackout} onChange={(e) => set('blackout', e.target.value)} maxLength={400} />)}

        <h3 className="perk-form__group">Limits & dates</h3>
        <div className="perk-form__pair">
          {field('pf-limit', 'Usage limit', <input id="pf-limit" className="input" inputMode="numeric" value={f.limitCount} onChange={(e) => set('limitCount', e.target.value.replace(/\D/g, ''))} placeholder="None" />)}
          {field(
            'pf-period',
            'Per',
            <select id="pf-period" className="input" value={f.limitPeriod} onChange={(e) => set('limitPeriod', e.target.value as LimitPeriod)} disabled={!f.limitCount}>
              {LIMIT_PERIODS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>,
          )}
        </div>
        {field('pf-limitnote', 'About the limit', <input id="pf-limitnote" className="input" value={f.limitNote} onChange={(e) => set('limitNote', e.target.value)} maxLength={300} />, 'Anything that isn’t a plain count. A number above lets you track your own uses.')}
        <div className="perk-form__pair">
          {field('pf-exp', 'Expires', <input id="pf-exp" type="date" className="input" value={f.expires} onChange={(e) => set('expires', e.target.value)} />)}
          {field('pf-season', 'Season', <input id="pf-season" className="input" value={f.season} onChange={(e) => set('season', e.target.value)} placeholder={seasonOfDay(today)} />, 'Blank if not tied to a season.')}
        </div>

        <h3 className="perk-form__group">Source & verification</h3>
        {field('pf-src', 'Official source', <input id="pf-src" className="input" value={f.sourceTitle} onChange={(e) => set('sourceTitle', e.target.value)} maxLength={200} placeholder="Document, page or portal, with edition or date" />)}
        {field('pf-srcurl', 'Source link', <input id="pf-srcurl" className="input" inputMode="url" value={f.sourceUrl} onChange={(e) => set('sourceUrl', e.target.value)} placeholder="https://" />)}
        <label className="check">
          <input type="checkbox" checked={f.authorized} onChange={(e) => set('authorized', e.target.checked)} />
          <span>
            This is an official company resource
            <small>Required to mark the perk Verified.</small>
          </span>
        </label>
        {field(
          'pf-links',
          <>
            Other links <span className="fi__req">one per line</span>
          </>,
          <textarea id="pf-links" className="input" rows={2} value={f.links} onChange={(e) => set('links', e.target.value)} placeholder="Label https://…" />,
        )}
        {field(
          'pf-status',
          'Trust',
          <select id="pf-status" className="input" value={f.status} onChange={(e) => set('status', e.target.value as Status)}>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {trustOf(s).label}
              </option>
            ))}
          </select>,
          'Verified means checked today against the official source above. It shows as Re-verify once a new season starts on 1 July.',
        )}
      </form>
    </Sheet>
  )
}

/* ------------------------------------------------------------------ */
/* Categories (owner)                                                  */
/* ------------------------------------------------------------------ */
function CategoriesSheet({ onClose }: { onClose: () => void }) {
  const perks = usePerks()
  const { toast } = useStore()
  const [busy, setBusy] = useState(false)
  const [adding, setAdding] = useState('')
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null)
  const active = perks.categories.filter((c) => !c.archived)
  const archived = perks.categories.filter((c) => c.archived)
  const inUse = (id: string) => perks.perks.filter((p) => p.categoryId === id && !p.archived).length

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }
  const saveCat = async (c: Partial<PerkCategory>, base?: PerkCategory, note?: string) =>
    perks.put(await api.savePerk<PerkCategory>({ ...(base || {}), ...c, kind: 'category' }, { baseUpdatedAt: base?.updatedAt, note }))

  const move = (i: number, d: -1 | 1) =>
    run(async () => {
      const list = [...active]
      const j = i + d
      ;[list[i], list[j]] = [list[j], list[i]]
      // Renumber everything once, so ties from earlier never decide the order.
      for (const [k, c] of list.entries()) if (c.order !== (k + 1) * 10) await saveCat({ order: (k + 1) * 10 }, c, 'Reordered')
    })

  return (
    <Sheet open onClose={onClose} modal size="full" kicker="Employee perks" title="Categories" className="sheet--editor">
      <div className="perk-cats">
        <ul className="perk-cats__list">
          {active.map((c, i) => (
            <li key={c.id} className="perk-cats__row">
              {renaming?.id === c.id ? (
                <form
                  className="perk-cats__rename"
                  onSubmit={(e) => {
                    e.preventDefault()
                    run(async () => {
                      await saveCat({ title: renaming.title }, c, 'Renamed')
                      setRenaming(null)
                    })
                  }}
                >
                  <input className="input" value={renaming.title} onChange={(e) => setRenaming({ id: c.id, title: e.target.value })} maxLength={80} autoFocus aria-label="Category name" />
                  <button className="btn btn--primary btn--small" disabled={busy || !renaming.title.trim()}>
                    Save
                  </button>
                  <button type="button" className="btn btn--ghost btn--small" onClick={() => setRenaming(null)}>
                    Cancel
                  </button>
                </form>
              ) : (
                <>
                  <span className="perk-cats__name">
                    {c.title}
                    <span className="perk-cats__n">{inUse(c.id) ? `${inUse(c.id)} perk${inUse(c.id) === 1 ? '' : 's'}` : 'Empty'}</span>
                  </span>
                  <span className="perk-cats__tools">
                    <button className="iconbtn" disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label={`Move ${c.title} up`}>
                      <Icon name="down" size={16} style={{ transform: 'rotate(180deg)' }} />
                    </button>
                    <button className="iconbtn" disabled={busy || i === active.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${c.title} down`}>
                      <Icon name="down" size={16} />
                    </button>
                    <button className="iconbtn" disabled={busy} onClick={() => setRenaming({ id: c.id, title: c.title })} aria-label={`Rename ${c.title}`}>
                      <Icon name="edit" size={16} />
                    </button>
                    <button
                      className="iconbtn"
                      disabled={busy}
                      onClick={() =>
                        inUse(c.id)
                          ? toast('Move or archive its perks first.', 'info')
                          : run(async () => {
                              await saveCat({ archived: true }, c, 'Archived')
                              toast(`${c.title} archived`)
                            })
                      }
                      aria-label={`Archive ${c.title}`}
                    >
                      <Icon name="inbox" size={16} />
                    </button>
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
        <form
          className="perk-cats__add"
          onSubmit={(e) => {
            e.preventDefault()
            if (!adding.trim()) return
            run(async () => {
              await saveCat({ title: adding, order: (active.length + 1) * 10, archived: false }, undefined, 'Created')
              setAdding('')
            })
          }}
        >
          <input className="input" value={adding} onChange={(e) => setAdding(e.target.value)} placeholder="New category" maxLength={80} aria-label="New category name" />
          <button className="btn btn--primary" disabled={busy || !adding.trim()}>
            <Icon name="plus" size={16} /> Add
          </button>
        </form>
        {archived.length > 0 && (
          <>
            <h3 className="perk-form__group">Archived</h3>
            <ul className="perk-cats__list">
              {archived.map((c) => (
                <li key={c.id} className="perk-cats__row is-archived">
                  <span className="perk-cats__name">{c.title}</span>
                  <button className="btn btn--ghost btn--small" disabled={busy} onClick={() => run(() => saveCat({ archived: false, order: (active.length + 1) * 10 }, c, 'Restored'))}>
                    Restore
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        <p className="tk-fine">A category can be archived once it has no perks in it. Archived categories leave the filters and the editor.</p>
      </div>
    </Sheet>
  )
}
