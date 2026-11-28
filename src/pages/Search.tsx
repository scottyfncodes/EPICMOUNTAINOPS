import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { ResultList } from '../components/Results'
import { buildIndex, KIND_LABEL, runSearch, type ResultKind } from '../lib/search'
import { useAtlas, useStore } from '../lib/store'

const ORDER: ResultKind[] = ['answer', 'program', 'glossary', 'workflow', 'step', 'system', 'equipment', 'department', 'section', 'note', 'source']

export function SearchPage() {
  const atlas = useAtlas()
  const { canEdit } = useStore()
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState(params.get('q') || '')
  const [kind, setKind] = useState<ResultKind | 'all'>('all')
  const [active, setActive] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()
  const index = useMemo(() => buildIndex(atlas), [atlas])
  const hits = useMemo(() => runSearch(index, q), [index, q])
  const shown = kind === 'all' ? hits : hits.filter((h) => h.kind === kind)
  const counts = useMemo(() => hits.reduce<Record<string, number>>((a, h) => ((a[h.kind] = (a[h.kind] || 0) + 1), a), {}), [hits])

  useEffect(() => {
    input.current?.focus()
  }, [])
  useEffect(() => {
    const t = setTimeout(() => setParams(q ? { q } : {}, { replace: true }), 250)
    setActive(0)
    return () => clearTimeout(t)
  }, [q, setParams])

  const suggestions = atlas.list('glossary').slice(0, 6)

  return (
    <div className="page page--search">
      <h1 className="sr-only">Search the atlas</h1>
      <form
        className="searchbar"
        role="search"
        onSubmit={(e) => {
          e.preventDefault()
          if (shown[active]) navigate(shown[active].href)
        }}
      >
        <Icon name="search" size={20} />
        <input
          ref={input}
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search answers, steps and terms"
          aria-label="Search everything"
          autoComplete="off"
          enterKeyHint="search"
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setActive((a) => Math.min(shown.length - 1, a + 1))
            }
            if (e.key === 'ArrowUp') {
              e.preventDefault()
              setActive((a) => Math.max(0, a - 1))
            }
          }}
        />
        {q && (
          <button type="button" className="iconbtn" onClick={() => setQ('')} aria-label="Clear search">
            <Icon name="close" size={18} />
          </button>
        )}
      </form>

      {q && hits.length > 0 && (
        <div className="pills pills--scroll" role="group" aria-label="Filter results by type">
          <button className={`pill ${kind === 'all' ? 'is-on' : ''}`} aria-pressed={kind === 'all'} onClick={() => setKind('all')}>
            All <span>{hits.length}</span>
          </button>
          {ORDER.filter((k) => counts[k]).map((k) => (
            <button key={k} className={`pill ${kind === k ? 'is-on' : ''}`} aria-pressed={kind === k} onClick={() => setKind(k)}>
              {KIND_LABEL[k]} <span>{counts[k]}</span>
            </button>
          ))}
        </div>
      )}

      {!q && (
        <div className="search-empty">
          <p className="muted">Search covers answers, departments, workflows, every individual step, systems, equipment, glossary terms and notes. Partial words and acronyms work.</p>
          <div className="kicker">Try a term</div>
          <div className="chips">
            {suggestions.map((g) => (
              <button key={g.id} className="chip chip--glossary" onClick={() => setQ(g.title)}>
                {g.title}
              </button>
            ))}
          </div>
        </div>
      )}

      {q && shown.length === 0 && (
        <div className="search-empty">
          <p>
            No results for <b>“{q}”</b>.
          </p>
          <p className="muted">Try a shorter word, or browse by department. Still stuck? Ask a lead or the manager on shift.</p>
          <div className="row gap-s wrap">
            <Link className="btn btn--ghost" to="/">
              <Icon name="home" size={16} /> Departments
            </Link>
            <Link className="btn btn--ghost" to="/answers">
              <Icon name="question" size={16} /> All questions
            </Link>
            {canEdit && (
              <Link className="btn btn--ghost" to="/add/glossary">
                <Icon name="plus" size={16} /> Add glossary entry
              </Link>
            )}
          </div>
        </div>
      )}

      <ResultList hits={shown} active={active} />
    </div>
  )
}
