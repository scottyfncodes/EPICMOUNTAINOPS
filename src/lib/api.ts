import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser'
import type { BindingRecord, BootReference, ListImport, ScreeningRecord, ScreeningSettings } from '../../shared/screening'
import type { Perk, PerkCategory, PerkPersonal, PerkRecord } from '../../shared/perks'
import type { Product, TradePolicy } from '../../shared/toolkit'
import type { ContentPayload, Entity, ImageMeta, VersionRecord } from '../../shared/types'

const KEY_STORAGE = 'ops.editKey'

export type KeyRole = 'edit' | 'read'

export function getStoredKey(): string | null {
  try {
    return localStorage.getItem(KEY_STORAGE)
  } catch {
    return null
  }
}
export function storeKey(key: string | null) {
  try {
    if (key) localStorage.setItem(KEY_STORAGE, key)
    else localStorage.removeItem(KEY_STORAGE)
  } catch {
    /* storage unavailable — key lives for this session only */
  }
}

let sessionKey: string | null = getStoredKey()
export const currentKey = () => sessionKey
export function setKey(key: string | null, remember = true) {
  sessionKey = key
  if (remember) storeKey(key)
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  // x-ops-client marks requests from this app's own scripts (required for session-authorized writes).
  const headers: Record<string, string> = { 'x-ops-client': '1', ...(init.headers as Record<string, string>) }
  if (init.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json'
  if (sessionKey) headers['x-ops-key'] = sessionKey
  let res: Response
  try {
    res = await fetch(path, { ...init, headers })
  } catch {
    throw new ApiError(0, 'You appear to be offline. Changes were not saved.')
  }
  let data: any = null
  try {
    data = await res.json()
  } catch {
    /* non-JSON */
  }
  if (!res.ok) throw new ApiError(res.status, data?.error || `Request failed (${res.status})`)
  return data as T
}

export const api = {
  content: () => request<ContentPayload>('/api/content'),
  /** Checks a key; resolves to the role it grants, or null when it doesn't match. */
  checkKey: (key: string, remember = true) =>
    fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, remember }) }).then(async (r) => {
      const data = (await r.json().catch(() => null)) as { ok?: boolean; role?: KeyRole } | null // always drain the body
      if (r.status === 503) throw new ApiError(503, 'Editing is not configured on this server.')
      return r.ok && data?.ok ? (data.role === 'read' ? 'read' : 'edit') : null
    }),
  save: (entity: Entity, opts: { baseUpdatedAt?: string; note?: string; action?: 'restore' } = {}) =>
    request<{ entity: Entity }>('/api/entities', { method: 'POST', body: JSON.stringify({ entity, ...opts }) }).then((r) => r.entity),
  remove: (id: string) => request<{ ok: true }>(`/api/entities?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
  versions: (id: string) => request<{ versions: VersionRecord[] }>(`/api/versions?id=${encodeURIComponent(id)}`).then((r) => r.versions),
  uploadImage: (payload: { dataUrl: string; width: number; height: number; caption?: string }) =>
    request<{ image: ImageMeta }>('/api/images', { method: 'POST', body: JSON.stringify(payload) }).then((r) => r.image),
  lockSession: () => fetch('/api/auth', { method: 'DELETE' }).then((r) => r.json().catch(() => null)),
  session: () =>
    fetch('/api/auth').then((r) => r.json() as Promise<{ private: boolean; session: boolean; owner: boolean; passkeys: boolean; editingConfigured: boolean }>),
  passkeys: () => request<{ passkeys: PasskeyInfo[] }>('/api/passkey').then((r) => r.passkeys),
  removePasskey: (id: string) => request<{ ok: true }>(`/api/passkey?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
  deleted: () => request<{ entities: (Entity & { deletedAt: string })[] }>('/api/entities?deleted=1').then((r) => r.entities),
  captionImage: (id: string, caption: string) => request('/api/images', { method: 'PATCH', body: JSON.stringify({ id, caption }) }),
  /* JR Trades Toolkit */
  products: () => request<{ products: Product[] }>('/api/products').then((r) => r.products),
  saveProduct: (product: Partial<Product>) => request<{ product: Product }>('/api/products', { method: 'POST', body: JSON.stringify({ product }) }).then((r) => r.product),
  importProducts: (products: Omit<Product, 'id'>[]) =>
    request<{ added: number; updated: number }>('/api/products', { method: 'POST', body: JSON.stringify({ import: products }) }),
  removeProduct: (id: string) => request<{ ok: true }>(`/api/products?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
  policy: () => request<{ policy: PolicyPayload }>('/api/trade-policy').then((r) => r.policy),
  savePolicy: (policy: TradePolicy | null) =>
    request<{ policy: PolicyPayload }>('/api/trade-policy', { method: 'POST', body: JSON.stringify(policy ? { policy } : { reset: true }) }).then((r) => r.policy),
  /* Equipment screening (owner only) */
  screening: () => request<{ bindings: BindingRecord[]; boots: BootReference[]; settings: ScreeningSettings }>('/api/screening'),
  saveScreening: <T extends ScreeningRecord>(record: Partial<T> & { kind: T['kind'] }, opts: { baseUpdatedAt?: string; note?: string } = {}) =>
    request<{ record: T }>('/api/screening', { method: 'POST', body: JSON.stringify({ record, ...opts }) }).then((r) => r.record),
  importBindingList: (imp: ListImport) => request<{ added: number; updated: number }>('/api/screening', { method: 'POST', body: JSON.stringify({ import: imp }) }),
  removeScreening: (id: string) => request<{ ok: true }>(`/api/screening?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
  screeningHistory: (id: string) =>
    request<{ history: { id: number; action: string; note?: string; createdAt: string }[] }>(`/api/screening?history=${encodeURIComponent(id)}`).then((r) => r.history),
  saveScreeningSettings: (settings: ScreeningSettings) =>
    request<{ settings: ScreeningSettings }>('/api/screening', { method: 'POST', body: JSON.stringify({ settings }) }).then((r) => r.settings),
  uploadScreeningPhoto: (photo: { dataUrl: string; width: number; height: number }) =>
    request<{ photo: { id: string } }>('/api/screening', { method: 'POST', body: JSON.stringify({ photo }) }).then((r) => r.photo),
  /* Employee perks (any signed-in reader; writes and the personal layer are the owner's) */
  perks: () => request<{ categories: PerkCategory[]; perks: Perk[]; personal?: PerkPersonal[]; owner: boolean; serverTime: string }>('/api/perks'),
  savePerk: <T extends PerkRecord>(record: Partial<T> & { kind: T['kind'] }, opts: { baseUpdatedAt?: string; note?: string } = {}) =>
    request<{ record: T }>('/api/perks', { method: 'POST', body: JSON.stringify({ record, ...opts }) }).then((r) => r.record),
  savePerkPersonal: (personal: Omit<PerkPersonal, 'updatedAt'>) =>
    request<{ personal: PerkPersonal }>('/api/perks', { method: 'POST', body: JSON.stringify({ personal }) }).then((r) => r.personal),
  perkHistory: (id: string) =>
    request<{ history: { id: number; action: string; note?: string; createdAt: string; status?: string }[] }>(`/api/perks?history=${encodeURIComponent(id)}`).then((r) => r.history),
}

/**
 * Screening photos are owner-only, so an <img src> (which can't carry the
 * edit-key header) isn't enough: fetch with the same headers as every API
 * call and hand back a blob URL. Cached for the page's lifetime.
 */
const photoCache = new Map<string, Promise<string>>()
export function screeningPhotoUrl(id: string): Promise<string> {
  let p = photoCache.get(id)
  if (!p) {
    const headers: Record<string, string> = { 'x-ops-client': '1' }
    if (sessionKey) headers['x-ops-key'] = sessionKey
    p = fetch(`/api/screening?photo=${encodeURIComponent(id)}`, { headers }).then(async (r) => {
      if (!r.ok) throw new ApiError(r.status, r.status === 401 ? 'Owner only' : 'Photo unavailable')
      return URL.createObjectURL(await r.blob())
    })
    p.catch(() => photoCache.delete(id))
    photoCache.set(id, p)
  }
  return p
}
export function forgetScreeningPhotos() {
  for (const p of photoCache.values()) p.then((u) => URL.revokeObjectURL(u)).catch(() => {})
  photoCache.clear()
}

export type PolicyPayload = TradePolicy & { custom: boolean }

export function imageUrl(id: string) {
  // Private mode is handled by an HttpOnly read-session cookie, so the key never appears in URLs.
  return `/api/images?id=${encodeURIComponent(id)}`
}

/* ------------------------------------------------------------------ */
/* Passkeys                                                            */
/* ------------------------------------------------------------------ */
export interface PasskeyInfo {
  id: string
  name: string
  createdAt: string
  lastUsedAt?: string
  current: boolean
}

export const passkeysSupported = () => browserSupportsWebAuthn()

const passkeyCall = <T>(body: Record<string, unknown>) =>
  request<T>('/api/passkey', { method: 'POST', body: JSON.stringify(body) })

/** Turns the browser's WebAuthn errors into something a person can act on. */
function friendly(err: unknown): Error {
  const e = err as Error & { name?: string }
  if (e instanceof ApiError) return e
  if (e?.name === 'NotAllowedError' || e?.name === 'AbortError') return new Error('Sign-in was cancelled or timed out. Try again.')
  if (e?.name === 'InvalidStateError') return new Error('This device already has a passkey for Epic Mountain Ops. Use Sign in instead.')
  return new Error(e?.message || 'Passkey sign-in isn’t available in this browser.')
}

/** A label for the passkey list, e.g. “iPhone · Safari”. Never sent anywhere else. */
export function deviceName(): string {
  const ua = navigator.userAgent
  const device = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'This device'
  const browser = /Edg\//.test(ua) ? 'Edge' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : ''
  return browser ? `${device} · ${browser}` : device
}

export async function passkeySignIn(): Promise<void> {
  const { options } = await passkeyCall<{ options: any }>({ action: 'login-options' })
  let response
  try {
    response = await startAuthentication({ optionsJSON: options })
  } catch (err) {
    throw friendly(err)
  }
  await passkeyCall({ action: 'login', response })
}

/** Registers a passkey on this device — from a one-time setup link, or while signed in. */
export async function passkeyRegister(token?: string): Promise<void> {
  const { options } = await passkeyCall<{ options: any }>({ action: 'register-options', token })
  let response
  try {
    response = await startRegistration({ optionsJSON: options })
  } catch (err) {
    throw friendly(err)
  }
  await passkeyCall({ action: 'register', response, token, name: deviceName() })
}
