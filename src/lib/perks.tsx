import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { type Perk, type PerkCategory, type PerkPersonal, type PerkRecord } from '../../shared/perks'
import { api, ApiError } from './api'
import { deviceIsTrusted, useStore } from './store'

/**
 * Employee perks: the categories and perk records any signed-in reader may
 * see, and the owner's private layer (favorites, notes, usage).
 *
 * Loaded the first time a perks screen opens, not with the atlas. Same device
 * rule as the toolkit: a copy is kept in persistent storage only on a
 * remembered or passkey-signed-in device, and sign-out removes it.
 */
const KEY = 'ops.perks.v1'

export type PerksState = 'idle' | 'loading' | 'ready' | 'locked' | 'error'

interface Data {
  categories: PerkCategory[]
  perks: Perk[]
  personal: Record<string, PerkPersonal>
  /** The server said these credentials are the owner's. */
  owner: boolean
}
const EMPTY: Data = { categories: [], perks: [], personal: {}, owner: false }

const readCopy = (): Data | null => {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as Data) : null
  } catch {
    return null
  }
}
const writeCopy = (d: Data) => {
  try {
    if (deviceIsTrusted()) localStorage.setItem(KEY, JSON.stringify(d))
  } catch {
    /* storage full or blocked */
  }
}

interface PerksValue extends Data {
  state: PerksState
  error?: string
  /** Asks for the data (once); perks screens call this when they open. */
  want(): void
  load(): Promise<void>
  put(r: PerkRecord): void
  putPersonal(p: PerkPersonal): void
  category(id: string): PerkCategory | undefined
  perk(id: string): Perk | undefined
  personalFor(id: string): PerkPersonal
}

const Ctx = createContext<PerksValue | null>(null)

export function PerksProvider({ children }: { children: ReactNode }) {
  const { canEdit, lockCount, keyPrompt } = useStore()
  const [data, setData] = useState<Data>(() => (deviceIsTrusted() ? readCopy() || EMPTY : EMPTY))
  const [state, setState] = useState<PerksState>('idle')
  const [error, setError] = useState<string>()
  const [wanted, setWanted] = useState(false)
  const dataRef = useRef(data)
  dataRef.current = data

  const keep = useCallback((next: Data) => {
    setData(next)
    writeCopy(next)
  }, [])

  const load = useCallback(async () => {
    setState((s) => (s === 'ready' ? s : 'loading'))
    try {
      const r = await api.perks()
      const personal = Object.fromEntries((r.personal || []).map((p) => [p.perkId, p]))
      keep({ categories: r.categories, perks: r.perks, personal, owner: r.owner })
      setState('ready')
      setError(undefined)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setData(EMPTY)
        setState('locked')
        return
      }
      setError((err as Error).message)
      // Offline with a saved copy: keep using it.
      setState(dataRef.current.categories.length ? 'ready' : 'error')
    }
  }, [keep])

  // Load when first wanted, and again whenever who is signed in may have changed
  // (owner signed in, a read key entered in the sign-in dialog).
  useEffect(() => {
    if (wanted && !keyPrompt) load()
  }, [wanted, canEdit, keyPrompt, load])

  // Sign-out drops what is held in memory as well (the store clears the device copy).
  useEffect(() => {
    if (!lockCount) return
    setData(EMPTY)
    setState('idle')
    setWanted(false)
  }, [lockCount])

  const byId = useMemo(() => new Map<string, PerkRecord>([...data.categories, ...data.perks].map((r) => [r.id, r])), [data])

  const value: PerksValue = {
    ...data,
    state,
    error,
    want: () => setWanted(true),
    load,
    put: (r) => {
      const cur = dataRef.current
      if (r.kind === 'perk') {
        const perks = cur.perks.some((p) => p.id === r.id) ? cur.perks.map((p) => (p.id === r.id ? r : p)) : [...cur.perks, r]
        keep({ ...cur, perks })
      } else {
        const categories = (cur.categories.some((c) => c.id === r.id) ? cur.categories.map((c) => (c.id === r.id ? r : c)) : [...cur.categories, r]).sort(
          (a, b) => a.order - b.order || a.title.localeCompare(b.title),
        )
        keep({ ...cur, categories })
      }
    },
    putPersonal: (p) => {
      const cur = dataRef.current
      keep({ ...cur, personal: { ...cur.personal, [p.perkId]: p } })
    },
    category: (id) => {
      const r = byId.get(id)
      return r?.kind === 'category' ? r : undefined
    },
    perk: (id) => {
      const r = byId.get(id)
      return r?.kind === 'perk' ? r : undefined
    },
    personalFor: (id) => data.personal[id] || { perkId: id, favorite: false, uses: [] },
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function usePerks() {
  const v = useContext(Ctx)
  if (!v) throw new Error('usePerks outside PerksProvider')
  return v
}
