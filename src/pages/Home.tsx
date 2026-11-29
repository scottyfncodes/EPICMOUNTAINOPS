import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ChoiceList, type Choice } from '../components/Choices'
import { Icon } from '../components/Icon'
import { ResultList } from '../components/Results'
import { Emblem, emblemFor } from '../components/ui'
import { hrefFor } from '../lib/meta'
import { buildIndex, runSearch } from '../lib/search'
import { useAtlas } from '../lib/store'
import { HappeningNow } from './Programs'

const SHOWN = 6
/** Departments without drawn emblems get a plain icon that says what they do. */
const CODE_ICON: Record<string, string> = { SVC: 'wrench', BKE: 'bike' }

/**
 * Home: one question, one search box, where you work, and a quiet way into
 * the learning material. Nothing to read before you can act.
 */
export function Home() {
  const atlas = useAtlas()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState(params.get('q') || '')
  const input = useRef<HTMLInputElement>(null)
  const index = useMemo(() => buildIndex(atlas), [atlas])
  const hits = useMemo(() => runSearch(index, q), [index, q])
  const typing = q.trim().length > 0

  // Keep the query in the URL so Back returns to the same results.
  useEffect(() => {
    const t = setTimeout(() => setParams(q ? { q } : {}, { replace: true }), 300)
    return () => clearTimeout(t)
  }, [q, setParams])

  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const a of atlas.list('answer')) for (const d of a.departmentIds) m.set(d, (m.get(d) || 0) + 1)
    return m
  }, [atlas])

  const departments: Choice[] = atlas.departments.map((d) => {
    const n = counts.get(d.id) || 0
    return {
      key: d.id,
      to: hrefFor(d),
      title: d.title,
      detail: n ? `${n} common question${n === 1 ? '' : 's'}` : d.tagline,
      lead: emblemFor(d) ? <Emblem dept={d} size={30} /> : <Icon name={CODE_ICON[d.code] || 'peaks'} />,
    }
  })

  const explore: Choice[] = [
    { key: 'programs', to: '/programs', title: 'Programs & seasons', detail: 'What’s running, what’s next, and past seasons', lead: <Icon name="calendar" /> },
    { key: 'questions', to: '/answers', title: 'All questions', detail: 'Every standard answer, by department', lead: <Icon name="question" /> },
    { key: 'workflows', to: '/workflows', title: 'Workflow maps', detail: 'Each procedure as a map or a step-by-step guide', lead: <Icon name="flow" /> },
    { key: 'systems', to: '/systems', title: 'Systems & equipment', detail: 'What each system is for, and where it’s used', lead: <Icon name="system" /> },
    { key: 'glossary', to: '/glossary', title: 'Glossary', detail: 'Acronyms and shop language', lead: <Icon name="book" /> },
  ]

  return (
    <div className="page page--home">
      <section className="ask" aria-labelledby="ask-title">
        <h1 id="ask-title" className="ask__title">
          What do you need?
        </h1>
        <form
          className="searchbar searchbar--home"
          role="search"
          onSubmit={(e) => {
            e.preventDefault()
            if (typing) navigate(`/search?q=${encodeURIComponent(q.trim())}`)
          }}
        >
          <Icon name="search" size={20} />
          <input
            ref={input}
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Try “out of stock”"
            aria-label="Search answers, steps and terms"
            autoComplete="off"
            enterKeyHint="search"
          />
          {typing && (
            <button
              type="button"
              className="iconbtn iconbtn--lg"
              onClick={() => {
                setQ('')
                input.current?.focus()
              }}
              aria-label="Clear search"
            >
              <Icon name="close" size={18} />
            </button>
          )}
        </form>
      </section>

      {typing ? (
        <section className="homesec" aria-label="Results">
          {hits.length > 0 ? (
            <>
              <ResultList hits={hits.slice(0, SHOWN)} label="Top results" />
              {hits.length > SHOWN && (
                <Link className="textlink homesec__more" to={`/search?q=${encodeURIComponent(q.trim())}`}>
                  See all {hits.length} results <Icon name="chevron" size={14} />
                </Link>
              )}
            </>
          ) : (
            <div className="nohits">
              <p>
                Nothing matches <b>“{q.trim()}”</b>. Try a shorter word, or pick your department.
              </p>
              <ChoiceList items={departments} label="Departments" />
              <p className="muted">Still stuck? Ask a lead or the manager on shift.</p>
            </div>
          )}
        </section>
      ) : (
        <>
          <HappeningNow />
          <section className="homesec" aria-labelledby="h-perks">
            <h2 id="h-perks" className="homehead">
              For you
            </h2>
            <ChoiceList
              items={[{ key: 'perks', to: '/perks', title: 'Employee perks', detail: 'What you get, where to use it, how to redeem', lead: <Icon name="gift" /> }]}
              label="For you"
            />
          </section>
          <section className="homesec" aria-labelledby="h-depts">
            <h2 id="h-depts" className="homehead">
              Departments
            </h2>
            <ChoiceList items={departments} label="Departments" />
          </section>
          <section className="homesec" aria-labelledby="h-explore">
            <h2 id="h-explore" className="homehead">
              Explore &amp; learn
            </h2>
            <ChoiceList items={explore} label="Explore and learn" className="picklist--quiet" />
          </section>
        </>
      )}
    </div>
  )
}
