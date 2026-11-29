import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type {
  ContentPayload,
  Department,
  Entity,
  EntityType,
  Equipment,
  FlowNode,
  GlossaryEntry,
  ImageMeta,
  Note,
  Source,
  Answer,
  Program,
  System,
  Workflow,
} from '../../shared/types'
import { denverDate } from '../../shared/programs'
import { api, ApiError, currentKey, passkeyRegister, passkeySignIn, setKey } from './api'

/* ------------------------------------------------------------------ */
/* Atlas: an indexed, read-only view of all content                   */
/* ------------------------------------------------------------------ */
type ByType = {
  department: Department
  workflow: Workflow
  system: System
  equipment: Equipment
  glossary: GlossaryEntry
  note: Note
  source: Source
  answer: Answer
  program: Program
}

export interface NodeRef {
  workflow: Workflow
  node: FlowNode
}

export interface Atlas {
  all: Entity[]
  byId: Map<string, Entity>
  images: Map<string, ImageMeta>
  imageList: ImageMeta[]
  get<T extends Entity = Entity>(id: string | undefined): T | undefined
  list<K extends EntityType>(type: K): ByType[K][]
  departments: Department[]
  /** Workflows referencing a system — at workflow level or within a step. */
  workflowsForSystem(id: string): { workflow: Workflow; nodes: FlowNode[] }[]
  workflowsForEquipment(id: string): { workflow: Workflow; nodes: FlowNode[] }[]
  workflowsForDepartment(id: string): Workflow[]
  departmentsForWorkflow(w: Workflow): Department[]
  /** Workflows that link (hand off) to this workflow. */
  inboundLinks(id: string): NodeRef[]
  /** Other departments this department hands off to or receives from. */
  departmentConnections(id: string): { department: Department; via: NodeRef[]; direction: 'out' | 'in' }[]
  notesFor(type: EntityType, id: string, nodeId?: string): Note[]
  glossaryFor(field: 'systemIds' | 'workflowIds' | 'departmentIds', id: string): GlossaryEntry[]
  imagesUsedBy(imageId: string): { entity: Entity; node?: FlowNode }[]
}

export function buildAtlas(entities: Entity[], images: ImageMeta[]): Atlas {
  const byId = new Map(entities.map((e) => [e.id, e]))
  const imgMap = new Map(images.map((i) => [i.id, i]))
  const lists = new Map<EntityType, Entity[]>()
  for (const e of entities) {
    if (!lists.has(e.type)) lists.set(e.type, [])
    lists.get(e.type)!.push(e)
  }
  const sortTitle = (a: Entity, b: Entity) => a.title.localeCompare(b.title)
  for (const [t, arr] of lists) {
    if (t === 'department') arr.sort((a, b) => (a as Department).order - (b as Department).order || sortTitle(a, b))
    else if (t === 'workflow') arr.sort((a, b) => ((a as Workflow).code || a.title).localeCompare((b as Workflow).code || b.title))
    else arr.sort(sortTitle)
  }
  const workflows = (lists.get('workflow') || []) as Workflow[]
  const departments = (lists.get('department') || []) as Department[]
  const notes = (lists.get('note') || []) as Note[]
  const glossary = (lists.get('glossary') || []) as GlossaryEntry[]

  const refsFor = (field: 'systemIds' | 'equipmentIds', id: string) =>
    workflows
      .map((w) => ({ workflow: w, nodes: w.nodes.filter((n) => n[field]?.includes(id)) }))
      .filter((x) => x.nodes.length || x.workflow[field]?.includes(id))

  const workflowsForDepartment = (id: string) => {
    const d = byId.get(id) as Department | undefined
    const inSections = new Set(d?.sections.flatMap((s) => s.workflowIds) || [])
    return workflows.filter((w) => w.departmentIds.includes(id) || inSections.has(w.id))
  }

  const inbound = new Map<string, NodeRef[]>()
  for (const w of workflows)
    for (const n of w.nodes)
      if (n.kind === 'link' && n.linkWorkflowId) {
        if (!inbound.has(n.linkWorkflowId)) inbound.set(n.linkWorkflowId, [])
        inbound.get(n.linkWorkflowId)!.push({ workflow: w, node: n })
      }

  const primaryDept = (w: Workflow) => w.departmentIds[0]

  return {
    all: entities,
    byId,
    images: imgMap,
    imageList: images,
    get: <T extends Entity>(id: string | undefined) => (id ? (byId.get(id) as T | undefined) : undefined),
    list: <K extends EntityType>(type: K) => (lists.get(type) || []) as ByType[K][],
    departments,
    workflowsForSystem: (id) => refsFor('systemIds', id),
    workflowsForEquipment: (id) => refsFor('equipmentIds', id),
    workflowsForDepartment,
    departmentsForWorkflow: (w) => w.departmentIds.map((id) => byId.get(id) as Department).filter(Boolean),
    inboundLinks: (id) => inbound.get(id) || [],
    departmentConnections: (deptId) => {
      const out = new Map<string, { department: Department; via: NodeRef[]; direction: 'out' | 'in' }>()
      for (const w of workflows) {
        for (const n of w.nodes) {
          if (n.kind !== 'link' || !n.linkWorkflowId) continue
          const target = byId.get(n.linkWorkflowId) as Workflow | undefined
          if (!target) continue
          const from = primaryDept(w)
          const to = primaryDept(target)
          if (!from || !to || from === to) continue
          if (from === deptId || to === deptId) {
            const otherId = from === deptId ? to : from
            const other = byId.get(otherId) as Department | undefined
            if (!other) continue
            const key = otherId + (from === deptId ? ':out' : ':in')
            if (!out.has(key)) out.set(key, { department: other, via: [], direction: from === deptId ? 'out' : 'in' })
            out.get(key)!.via.push({ workflow: w, node: n })
          }
        }
      }
      return [...out.values()]
    },
    notesFor: (type, id, nodeId) =>
      notes.filter((n) => n.links.some((l) => l.type === type && l.id === id && (nodeId === undefined || l.nodeId === nodeId))),
    glossaryFor: (field, id) => glossary.filter((g) => g[field]?.includes(id)),
    imagesUsedBy: (imageId) => {
      const out: { entity: Entity; node?: FlowNode }[] = []
      for (const e of entities) {
        if (e.imageIds?.includes(imageId)) out.push({ entity: e })
        if (e.type === 'workflow') for (const n of e.nodes) if (n.imageIds?.includes(imageId)) out.push({ entity: e, node: n })
      }
      return out
    },
  }
}

/* ------------------------------------------------------------------ */
/* Store                                                              */
/* ------------------------------------------------------------------ */
type LoadState = 'loading' | 'ready' | 'error' | 'locked'

interface Toast {
  id: number
  kind: 'ok' | 'error' | 'info'
  text: string
}

interface StoreValue {
  /** Today's date in Colorado (YYYY-MM-DD), from the server's clock — not the phone's. */
  today: string
  state: LoadState
  /** Increments on every sign-out on this device. */
  lockCount: number
  error?: string
  offline: boolean
  atlas: Atlas
  canEdit: boolean
  unlock(key: string, remember: boolean): Promise<boolean>
  /** Sign out on this device: ends every session and removes the offline copy. */
  lock(): Promise<void>
  /** Signed in with the owner's passkey (not a typed key). */
  owner: boolean
  /** Whether this site has a passkey set up yet (known once the sign-in screen asks). */
  passkeysReady: boolean | null
  /** A one-time setup link token from the URL, while it hasn't been used. */
  enrollToken: string | null
  signIn(): Promise<void>
  /** Set up sign-in from the setup link, or from a pasted setup code (or whole link). */
  enroll(code?: string): Promise<void>
  save<T extends Entity>(entity: T, opts?: { note?: string; action?: 'restore'; quiet?: boolean }): Promise<T>
  remove(id: string): Promise<void>
  addImage(meta: ImageMeta): void
  refresh(): Promise<void>
  toast(text: string, kind?: Toast['kind']): void
  toasts: Toast[]
  dismissToast(id: number): void
  keyPrompt: boolean
  isPrivate: boolean
  requestEdit(): void
  closeKeyPrompt(): void
}

const StoreContext = createContext<StoreValue | null>(null)
const CACHE_KEY = 'ops.cache.v1'
/** Set when someone unlocked a private atlas with "Remember on this device". */
const TRUSTED_KEY = 'ops.trusted'
const RECENT_STORAGE = 'ops.recent.v1'

/**
 * Offline copy of the content. A public atlas always keeps one. A private
 * atlas keeps one only on a device that was unlocked with "Remember on this
 * device"; otherwise nothing protected is written to persistent storage.
 */
const isTrusted = () => {
  try {
    return localStorage.getItem(TRUSTED_KEY) === '1'
  } catch {
    return false
  }
}
function setTrusted(on: boolean) {
  try {
    if (on) localStorage.setItem(TRUSTED_KEY, '1')
    else localStorage.removeItem(TRUSTED_KEY)
  } catch {
    /* ignore */
  }
}
function readCache(): ContentPayload | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    const p = raw ? (JSON.parse(raw) as ContentPayload) : null
    // A private copy on a device that is no longer trusted is never shown.
    if (p?.private && !isTrusted()) {
      clearDeviceCopy()
      return null
    }
    return p
  } catch {
    return null
  }
}
function writeCache(p: ContentPayload) {
  try {
    if (p.private && !isTrusted()) return
    localStorage.setItem(CACHE_KEY, JSON.stringify(p))
  } catch {
    /* quota or private mode — the server is the source of truth anyway */
  }
}
/** May this device keep protected data in persistent storage? (Remembered or passkey-signed-in.) */
export const deviceIsTrusted = isTrusted

/** Toolkit copies on this device: the quote in progress, the catalog, the policy, the screening reference, the screening in progress and employee perks. */
export const TOOLKIT_KEYS = ['ops.quote.v1', 'ops.catalog.v1', 'ops.policy.v1', 'ops.screening.v1', 'ops.screen.v1', 'ops.perks.v1']

/** Removes everything this device holds about a private atlas (and any toolkit copy). */
function clearDeviceCopy() {
  try {
    localStorage.removeItem(CACHE_KEY)
    localStorage.removeItem(RECENT_STORAGE)
    localStorage.removeItem(TRUSTED_KEY)
    for (const k of TOOLKIT_KEYS) {
      localStorage.removeItem(k)
      sessionStorage.removeItem(k)
    }
  } catch {
    /* ignore */
  }
}

/** Reads a one-time setup token from the URL fragment and removes it from the address bar and history. */
function takeEnrollToken(): string | null {
  const m = /^#enroll=([A-Za-z0-9_-]{16,200})$/.exec(window.location.hash)
  if (!m) return null
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
  return m[1]
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const cached = useRef(readCache())
  const [entities, setEntities] = useState<Entity[]>(cached.current?.entities || [])
  const [images, setImages] = useState<ImageMeta[]>(cached.current?.images || [])
  const [state, setState] = useState<LoadState>(cached.current ? 'ready' : 'loading')
  const [error, setError] = useState<string>()
  const [offline, setOffline] = useState(false)
  const [canEdit, setCanEdit] = useState(false)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [keyPrompt, setKeyPrompt] = useState(false)
  const [isPrivate, setIsPrivate] = useState(Boolean(cached.current?.private))
  const [owner, setOwner] = useState(false)
  const [passkeysReady, setPasskeysReady] = useState<boolean | null>(null)
  /** Bumped on every sign-out, so in-memory toolkit state is dropped too. */
  const [lockCount, setLockCount] = useState(0)
  /** Server clock minus device clock, so a wrong phone clock can't start or end a promotion. */
  const [clockOffset, setClockOffset] = useState(0)
  // A setup link carries its one-time token in the URL fragment (never sent to the server or logged).
  // Read it once and remove it from the address bar and history straight away.
  const [enrollToken, setEnrollToken] = useState<string | null>(takeEnrollToken)
  // The link may also open in a tab where the app is already running (only the fragment changes).
  useEffect(() => {
    const onHash = () => {
      const t = takeEnrollToken()
      if (t) setEnrollToken(t)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const toastId = useRef(0)

  const toast = useCallback((text: string, kind: Toast['kind'] = 'ok') => {
    const id = ++toastId.current
    setToasts((t) => [...t.slice(-2), { id, kind, text }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 7000 : 3200)
  }, [])

  const load = useCallback(async () => {
    try {
      const payload = await api.content()
      setEntities(payload.entities)
      setImages(payload.images)
      const server = Date.parse(payload.serverTime)
      if (Number.isFinite(server)) setClockOffset(server - Date.now())
      setCanEdit(payload.editable)
      setOwner(Boolean(payload.owner))
      setIsPrivate(Boolean(payload.private))
      setState('ready')
      setOffline(false)
      writeCache(payload)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        // Private atlas without a session: drop any cached copy rather than show it.
        clearDeviceCopy()
        setEntities([])
        setImages([])
        setIsPrivate(true)
        setState('locked')
        return
      }
      if (cached.current) {
        setOffline(true)
        setState('ready')
      } else {
        setError((err as Error).message)
        setState('error')
      }
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const atlas = useMemo(() => buildAtlas(entities, images), [entities, images])

  const persistCache = useCallback(
    (nextEntities: Entity[], nextImages: ImageMeta[]) => {
      writeCache({ entities: nextEntities, images: nextImages, serverTime: new Date().toISOString(), editable: false, private: isPrivate })
    },
    [isPrivate],
  )

  const save = useCallback(
    async <T extends Entity>(entity: T, opts: { note?: string; action?: 'restore'; quiet?: boolean } = {}) => {
      const prev = atlas.get(entity.id)
      try {
        const saved = (await api.save(entity, { baseUpdatedAt: prev?.updatedAt, note: opts.note, action: opts.action })) as T
        setEntities((list) => {
          const next = prev ? list.map((e) => (e.id === saved.id ? saved : e)) : [...list, saved]
          persistCache(next, images)
          return next
        })
        if (!opts.quiet) toast('Saved')
        return saved
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          setCanEdit(false)
          setKeyPrompt(true)
        }
        toast((err as Error).message, 'error')
        throw err
      }
    },
    [atlas, images, persistCache, toast],
  )

  const remove = useCallback(
    async (id: string) => {
      try {
        await api.remove(id)
        setEntities((list) => {
          const next = list.filter((e) => e.id !== id)
          persistCache(next, images)
          return next
        })
        toast('Deleted — recoverable from version history')
      } catch (err) {
        toast((err as Error).message, 'error')
        throw err
      }
    },
    [images, persistCache, toast],
  )

  const unlock = useCallback(
    async (key: string, remember: boolean) => {
      const role = await api.checkKey(key, remember)
      if (!role) return false
      setTrusted(remember)
      if (role === 'edit') {
        setKey(key, remember)
        setCanEdit(true)
      } else {
        // A read key is never kept: the HttpOnly read session is all a reader needs.
        setKey(null)
        setCanEdit(false)
      }
      setKeyPrompt(false)
      if (state === 'locked') await load()
      toast(role === 'edit' ? 'Editing unlocked' : 'Opened for reading on this device')
      return true
    },
    [load, state, toast],
  )

  // On the sign-in screen, learn whether a passkey exists yet (wording only).
  useEffect(() => {
    if (state !== 'locked') return
    api
      .session()
      .then((s) => setPasskeysReady(s.passkeys))
      .catch(() => setPasskeysReady(null))
  }, [state])

  const signIn = useCallback(async () => {
    await passkeySignIn()
    setTrusted(true)
    await load()
    toast('Signed in')
  }, [load, toast])

  const enroll = useCallback(async (code?: string) => {
    const pasted = code ? (/enroll=([A-Za-z0-9_-]{16,200})/.exec(code)?.[1] ?? code.trim()) : undefined
    await passkeyRegister(pasted || enrollToken || undefined)
    setEnrollToken(null)
    setTrusted(true)
    await load()
    toast('Signed in — this device will stay signed in')
  }, [enrollToken, load, toast])

  const value: StoreValue = {
    state,
    lockCount,
    owner,
    passkeysReady,
    enrollToken,
    signIn,
    enroll,
    error,
    offline,
    atlas,
    canEdit,
    unlock,
    lock: async () => {
      setKey(null)
      setCanEdit(false)
      setOwner(false)
      // Wait for the server to drop the session cookies, so nothing after this can still be signed in.
      await api.lockSession().catch(() => {})
      try {
        for (const k of TOOLKIT_KEYS) {
          localStorage.removeItem(k)
          sessionStorage.removeItem(k)
        }
      } catch {
        /* ignore */
      }
      setLockCount((n) => n + 1)
      if (isPrivate) {
        // A private atlas must not stay readable on a locked device.
        clearDeviceCopy()
        setEntities([])
        setImages([])
        setState('locked')
      }
      toast('Signed out on this device', 'info')
    },
    isPrivate,
    today: denverDate(new Date(Date.now() + clockOffset)),
    save,
    remove,
    addImage: (meta) => setImages((list) => (list.some((i) => i.id === meta.id) ? list : [meta, ...list])),
    refresh: load,
    toast,
    toasts,
    dismissToast: (id) => setToasts((t) => t.filter((x) => x.id !== id)),
    keyPrompt,
    requestEdit: () => {
      if (canEdit) return
      setKeyPrompt(true)
    },
    closeKeyPrompt: () => setKeyPrompt(false),
  }

  // Revalidate key silently on start when one is stored.
  useEffect(() => {
    if (currentKey() && !canEdit && state === 'ready' && !offline) {
      api
        .checkKey(currentKey()!, true)
        .then((role) => {
          if (role === 'edit') setCanEdit(true)
          else if (!role) setKey(null) // stored key was rotated or revoked
        })
        .catch(() => {})
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state])

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore() {
  const v = useContext(StoreContext)
  if (!v) throw new Error('useStore outside provider')
  return v
}

export const useAtlas = () => useStore().atlas
export const useToday = () => useStore().today

/* ------------------------------------------------------------------ */
/* Recently viewed (per device convenience only)                      */
/* ------------------------------------------------------------------ */
const RECENT_KEY = RECENT_STORAGE
export interface RecentItem {
  type: EntityType
  id: string
  nodeId?: string
  at: string
}
export function readRecent(): RecentItem[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]')
  } catch {
    return []
  }
}
export function pushRecent(item: Omit<RecentItem, 'at'>) {
  try {
    const list = readRecent().filter((r) => !(r.type === item.type && r.id === item.id))
    list.unshift({ ...item, at: new Date().toISOString() })
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 12)))
  } catch {
    /* ignore */
  }
}
