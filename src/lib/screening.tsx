import MiniSearch from 'minisearch'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  emptyScreening,
  reviveScreening,
  seasonFor,
  type BindingRecord,
  type BootReference,
  type Screening,
  type ScreeningRecord,
  type ScreeningSettings,
} from '../../shared/screening'
import { api, ApiError, forgetScreeningPhotos } from './api'
import { deviceIsTrusted, useStore } from './store'

/**
 * Equipment screening state: the owner's reference (bindings and boot
 * references), the reference season, and the screening in progress.
 *
 * Same device rule as the rest of the toolkit: the reference is kept in
 * persistent storage only on a remembered or passkey-signed-in device; the
 * screening in progress falls back to this tab. Sign-out removes both.
 */
const REF_KEY = 'ops.screening.v1'
const SCREEN_KEY = 'ops.screen.v1'

export type RefState = 'idle' | 'loading' | 'ready' | 'owner-only' | 'error'

interface Reference {
  bindings: BindingRecord[]
  boots: BootReference[]
  settings: ScreeningSettings
}
const EMPTY: Reference = { bindings: [], boots: [], settings: {} }

const readJson = <T,>(k: string): T | null => {
  try {
    const raw = localStorage.getItem(k) ?? sessionStorage.getItem(k)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}
const writeJson = (k: string, v: unknown, persistent: boolean) => {
  try {
    const json = JSON.stringify(v)
    if (persistent) {
      localStorage.setItem(k, json)
      sessionStorage.removeItem(k)
    } else {
      sessionStorage.setItem(k, json)
      localStorage.removeItem(k)
    }
  } catch {
    /* storage full or blocked */
  }
}

interface ScreeningValue extends Reference {
  state: RefState
  error?: string
  /** The reference season: the owner's setting, else the automatic one (rolls over 1 July). */
  season: string
  automaticSeason: string
  load(force?: boolean): Promise<void>
  /** Replaces (or adds) one record locally after a save. */
  put(r: ScreeningRecord): void
  drop(id: string): void
  setSettings(s: ScreeningSettings): void
  searchBindings(q: string, limit?: number): BindingRecord[]
  binding(id: string): BindingRecord | undefined
  screening: Screening
  setScreening(fn: (s: Screening) => Screening): void
  resetScreening(): void
}

const Ctx = createContext<ScreeningValue | null>(null)

/** "SPX12 GW" → spx · 12 · gw, so model numbers match however they are typed. */
export const splitTokens = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/([a-z])(\d)/g, '$1 $2')
    .replace(/(\d)([a-z])/g, '$1 $2')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)

export function ScreeningProvider({ children }: { children: ReactNode }) {
  const { canEdit, state: atlasState, lockCount, isPrivate } = useStore()
  const [ref, setRef] = useState<Reference>(() => (deviceIsTrusted() ? readJson<Reference>(REF_KEY) || EMPTY : EMPTY))
  const [state, setState] = useState<RefState>('idle')
  const [error, setError] = useState<string>()
  const [screening, setScreeningState] = useState<Screening>(() => reviveScreening(readJson(SCREEN_KEY)) || emptyScreening())
  const loading = useRef<Promise<void> | null>(null)
  const refRef = useRef(ref)
  refRef.current = ref

  const keep = useCallback((next: Reference) => {
    setRef(next)
    if (deviceIsTrusted()) writeJson(REF_KEY, next, true)
  }, [])

  const load = useCallback(
    async (force = false) => {
      if (!canEdit) {
        setState('owner-only')
        return
      }
      if (loading.current && !force) return loading.current
      setState((s) => (s === 'ready' ? s : 'loading'))
      loading.current = api
        .screening()
        .then((r) => {
          keep({ bindings: r.bindings, boots: r.boots, settings: r.settings || {} })
          setState('ready')
          setError(undefined)
        })
        .catch((err) => {
          if (err instanceof ApiError && err.status === 401) setState('owner-only')
          else {
            setError((err as Error).message)
            // Offline with a saved copy: keep using it.
            const has = refRef.current.bindings.length || refRef.current.boots.length
            setState((s) => (has ? 'ready' : s === 'ready' ? s : 'error'))
          }
        })
        .finally(() => {
          loading.current = null
        })
      return loading.current
    },
    [canEdit, keep],
  )

  useEffect(() => {
    if (atlasState === 'ready') load()
  }, [atlasState, canEdit, load])

  // Sign-out drops what is held in memory as well.
  useEffect(() => {
    if (!lockCount) return
    setRef(EMPTY)
    setState('idle')
    setScreeningState(emptyScreening())
    forgetScreeningPhotos()
  }, [lockCount])

  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    writeJson(SCREEN_KEY, screening, deviceIsTrusted() || !isPrivate)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screening])

  const index = useMemo(() => {
    const ms = new MiniSearch<BindingRecord>({
      fields: ['manufacturer', 'model', 'aliases', 'markings', 'name'],
      storeFields: ['id'],
      extractField: (doc, field) => {
        if (field === 'aliases') return doc.aliases.join(' ')
        if (field === 'name') return `${doc.manufacturer} ${doc.model}`
        return ((doc as any)[field] as string) ?? ''
      },
      // Model numbers ("SPX 12", "Z10") matter: split on letters/digits as well as spaces.
      tokenize: splitTokens,
      searchOptions: { prefix: true, fuzzy: (t) => (t.length > 3 ? 0.2 : false), combineWith: 'AND', boost: { model: 3, aliases: 2, manufacturer: 1.5 } },
    })
    ms.addAll(ref.bindings)
    return ms
  }, [ref.bindings])

  const byId = useMemo(() => new Map(ref.bindings.map((b) => [b.id, b])), [ref.bindings])
  const automaticSeason = seasonFor()
  const season = ref.settings.season || automaticSeason

  const value: ScreeningValue = {
    ...ref,
    state,
    error,
    season,
    automaticSeason,
    load,
    put: (r) => {
      const cur = refRef.current
      if (r.kind === 'binding') keep({ ...cur, bindings: cur.bindings.some((b) => b.id === r.id) ? cur.bindings.map((b) => (b.id === r.id ? r : b)) : [...cur.bindings, r] })
      else keep({ ...cur, boots: cur.boots.some((b) => b.id === r.id) ? cur.boots.map((b) => (b.id === r.id ? r : b)) : [...cur.boots, r] })
    },
    drop: (id) => {
      const cur = refRef.current
      keep({ ...cur, bindings: cur.bindings.filter((b) => b.id !== id), boots: cur.boots.filter((b) => b.id !== id) })
    },
    setSettings: (settings) => keep({ ...refRef.current, settings }),
    searchBindings: (q, limit = 60) => {
      const t = q.trim()
      if (!t) return [...ref.bindings].sort((a, b) => `${a.manufacturer} ${a.model}`.localeCompare(`${b.manufacturer} ${b.model}`)).slice(0, limit)
      return index
        .search(t, { tokenize: splitTokens })
        .slice(0, limit)
        .map((h) => byId.get(h.id as string)!)
        .filter(Boolean)
    },
    binding: (id) => byId.get(id),
    screening,
    setScreening: setScreeningState,
    resetScreening: () => setScreeningState(emptyScreening()),
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useScreening() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useScreening outside ScreeningProvider')
  return v
}
