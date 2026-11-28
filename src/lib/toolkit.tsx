import MiniSearch from 'minisearch'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  DEFAULT_POLICY,
  emptyQuote,
  newId,
  productName,
  reviveQuote,
  type Product,
  type Quote,
  type QuoteLine,
  type QuotePackage,
  type TradeIn,
  type TradePolicy,
} from '../../shared/toolkit'
import { api, ApiError, type PolicyPayload } from './api'
import { deviceIsTrusted, useStore } from './store'

/**
 * JR Trades Toolkit state: the quote in progress (on this device only), the
 * trade-in policy and the owner's product catalog.
 *
 * Storage follows the atlas's rule: protected data is written to persistent
 * storage only on a remembered or passkey-signed-in device. The quote falls
 * back to sessionStorage (this tab) so a reload mid-conversation keeps it.
 * Sign-out removes all of it.
 */
const QUOTE_KEY = 'ops.quote.v1'
const CATALOG_KEY = 'ops.catalog.v1'
const POLICY_KEY = 'ops.policy.v1'

const read = <T,>(key: string, store: 'local' | 'session' | 'either' = 'either'): T | null => {
  try {
    const raw = (store !== 'session' ? localStorage.getItem(key) : null) ?? (store !== 'local' ? sessionStorage.getItem(key) : null)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}
const write = (key: string, value: unknown, persistent: boolean) => {
  try {
    const json = JSON.stringify(value)
    if (persistent) {
      localStorage.setItem(key, json)
      sessionStorage.removeItem(key)
    } else {
      sessionStorage.setItem(key, json)
      localStorage.removeItem(key)
    }
  } catch {
    /* storage full or blocked — the quote still works in memory */
  }
}

export type CatalogState = 'idle' | 'loading' | 'ready' | 'owner-only' | 'error'

interface ToolkitValue {
  quote: Quote
  /** Index of the option being edited. */
  active: number
  setActive(i: number): void
  policy: PolicyPayload
  setPolicy(p: PolicyPayload): void
  addLine(line: Omit<QuoteLine, 'id'>, pkg?: number): void
  updateLine(id: string, patch: Partial<QuoteLine>): void
  removeLine(id: string): void
  addTrade(t: Omit<TradeIn, 'id'>): void
  updateTrade(id: string, t: TradeIn): void
  removeTrade(id: string): void
  /** Adds a second option, starting as a copy of the first so only the differences need changing. */
  addOption(): void
  removeOption(i: number): void
  renameOption(i: number, name: string): void
  reset(): void
  catalog: Product[]
  catalogState: CatalogState
  catalogError?: string
  loadCatalog(force?: boolean): Promise<void>
  setCatalog(fn: (list: Product[]) => Product[]): void
  searchCatalog(q: string, limit?: number): Product[]
}

const Ctx = createContext<ToolkitValue | null>(null)

export function ToolkitProvider({ children }: { children: ReactNode }) {
  const { canEdit, state, lockCount, isPrivate } = useStore()
  const persistent = () => deviceIsTrusted() || !isPrivate
  const [quote, setQuote] = useState<Quote>(() => reviveQuote(read(QUOTE_KEY)) || emptyQuote())
  const [active, setActive] = useState(0)
  const [policy, setPolicyState] = useState<PolicyPayload>(() => read<PolicyPayload>(POLICY_KEY, 'local') || { ...DEFAULT_POLICY, custom: false })
  const [catalog, setCatalogState] = useState<Product[]>(() => (deviceIsTrusted() ? read<Product[]>(CATALOG_KEY, 'local') || [] : []))
  const [catalogState, setCatalogStatus] = useState<CatalogState>('idle')
  const [catalogError, setCatalogError] = useState<string>()
  const loading = useRef<Promise<void> | null>(null)

  // Persist the quote on every change.
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    write(QUOTE_KEY, quote, persistent())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quote])

  // Signing out drops everything held in memory as well.
  useEffect(() => {
    if (!lockCount) return
    setQuote(emptyQuote())
    setActive(0)
    setCatalogState([])
    setCatalogStatus('idle')
    setPolicyState({ ...DEFAULT_POLICY, custom: false })
  }, [lockCount])

  // The policy is needed to calculate; fetch it once the atlas is open.
  useEffect(() => {
    if (state !== 'ready') return
    api
      .policy()
      .then((p) => {
        setPolicyState(p)
        if (deviceIsTrusted()) write(POLICY_KEY, p, true)
      })
      .catch(() => {
        /* offline: keep the last copy, else the known default */
      })
  }, [state, lockCount])

  const setPolicy = useCallback((p: PolicyPayload) => {
    setPolicyState(p)
    if (deviceIsTrusted()) write(POLICY_KEY, p, true)
  }, [])

  const setCatalog = useCallback((fn: (list: Product[]) => Product[]) => {
    setCatalogState((list) => {
      const next = fn(list)
      if (deviceIsTrusted()) write(CATALOG_KEY, next, true)
      return next
    })
  }, [])

  const loadCatalog = useCallback(
    async (force = false) => {
      if (!canEdit) {
        setCatalogStatus('owner-only')
        return
      }
      if (loading.current && !force) return loading.current
      setCatalogStatus((s) => (s === 'ready' ? s : 'loading'))
      loading.current = api
        .products()
        .then((list) => {
          setCatalogState(list)
          if (deviceIsTrusted()) write(CATALOG_KEY, list, true)
          setCatalogStatus('ready')
          setCatalogError(undefined)
        })
        .catch((err) => {
          if (err instanceof ApiError && err.status === 401) setCatalogStatus('owner-only')
          else {
            setCatalogError((err as Error).message)
            // Offline with a saved copy: keep using it.
            setCatalogStatus((s) => (catalogRef.current.length ? 'ready' : s === 'ready' ? s : 'error'))
          }
        })
        .finally(() => {
          loading.current = null
        })
      return loading.current
    },
    [canEdit],
  )
  const catalogRef = useRef(catalog)
  catalogRef.current = catalog

  // Load the catalog as soon as the owner is signed in, so search is instant when it's needed.
  useEffect(() => {
    if (state === 'ready') loadCatalog()
  }, [state, canEdit, loadCatalog])

  const index = useMemo(() => {
    const ms = new MiniSearch<Product>({
      fields: ['brand', 'model', 'name', 'category', 'sku', 'size', 'cond'],
      storeFields: ['id'],
      extractField: (doc, field) => {
        if (field === 'name') return productName(doc)
        if (field === 'cond') return doc.condition === 'used' ? 'used' : 'new'
        return (doc as any)[field] ?? ''
      },
      searchOptions: { prefix: true, fuzzy: (term) => (term.length > 3 ? 0.2 : false), combineWith: 'AND', boost: { model: 2, brand: 1.5, sku: 2 } },
    })
    ms.addAll(catalog)
    return ms
  }, [catalog])

  const byId = useMemo(() => new Map(catalog.map((p) => [p.id, p])), [catalog])
  const searchCatalog = useCallback(
    (q: string, limit = 50) => {
      const t = q.trim()
      if (!t) return catalog.slice(0, limit)
      return index
        .search(t)
        .slice(0, limit)
        .map((h) => byId.get(h.id as string)!)
        .filter(Boolean)
    },
    [index, byId, catalog],
  )

  const mutatePkg = (i: number, fn: (p: QuotePackage) => QuotePackage) =>
    setQuote((q) => ({ ...q, packages: q.packages.map((p, j) => (j === i ? fn(p) : p)) }))

  const value: ToolkitValue = {
    quote,
    active: Math.min(active, quote.packages.length - 1),
    setActive,
    policy,
    setPolicy,
    addLine: (line, pkg) => mutatePkg(pkg ?? Math.min(active, quote.packages.length - 1), (p) => ({ ...p, lines: [...p.lines, { ...line, id: newId('ln') }] })),
    updateLine: (id, patch) => setQuote((q) => ({ ...q, packages: q.packages.map((p) => ({ ...p, lines: p.lines.map((l) => (l.id === id ? { ...l, ...patch, id } : l)) })) })),
    removeLine: (id) => setQuote((q) => ({ ...q, packages: q.packages.map((p) => ({ ...p, lines: p.lines.filter((l) => l.id !== id) })) })),
    addTrade: (t) => setQuote((q) => ({ ...q, tradeIns: [...q.tradeIns, { ...t, id: newId('tr') }] })),
    updateTrade: (id, t) => setQuote((q) => ({ ...q, tradeIns: q.tradeIns.map((x) => (x.id === id ? { ...t, id } : x)) })),
    removeTrade: (id) => setQuote((q) => ({ ...q, tradeIns: q.tradeIns.filter((x) => x.id !== id) })),
    addOption: () => {
      setQuote((q) => {
        if (q.packages.length >= 2) return q
        const a = q.packages[0]
        const renamedA = a.name === 'Option A' ? { ...a, name: 'Budget' } : a
        return { ...q, packages: [renamedA, { id: newId('pkg'), name: 'Upgrade', lines: a.lines.map((l) => ({ ...l, id: newId('ln') })) }] }
      })
      setActive(1)
    },
    removeOption: (i) => {
      setQuote((q) => (q.packages.length < 2 ? q : { ...q, packages: q.packages.filter((_, j) => j !== i) }))
      setActive(0)
    },
    renameOption: (i, name) => mutatePkg(i, (p) => ({ ...p, name: name.slice(0, 30) })),
    reset: () => {
      setQuote(emptyQuote())
      setActive(0)
    },
    catalog,
    catalogState,
    catalogError,
    loadCatalog,
    setCatalog,
    searchCatalog,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useToolkit() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useToolkit outside ToolkitProvider')
  return v
}

/** A catalog product as a quote line, carrying its verified date for the stale-price check. */
export function lineFromProduct(p: Product): Omit<QuoteLine, 'id'> {
  return {
    name: productName(p) || p.category,
    category: p.category,
    condition: p.condition,
    size: p.size,
    priceCents: p.priceCents,
    productId: p.id,
    sku: p.sku,
    verifiedOn: p.lastVerified,
  }
}

export type { TradePolicy }
