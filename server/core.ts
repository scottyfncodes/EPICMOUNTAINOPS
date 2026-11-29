import { neon, type NeonQueryFunction } from '@neondatabase/serverless'
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { SEED_UPDATES, SEED_VERSION, seedEntities } from '../shared/seed.js'
import { DEFAULT_POLICY, productKey, ProductError, validatePolicy, validateProduct, type Product, type TradePolicy } from '../shared/toolkit.js'
import {
  IMPORT_LIMIT as SCREENING_IMPORT_LIMIT,
  bindingKeys,
  isSeason,
  mergeListImport,
  ScreeningError,
  validateBinding,
  validateBoot,
  validateSettings,
  validateSource,
  type BindingRecord,
  type BootReference,
  type ImportRow,
  type ScreeningRecord,
  type ScreeningSettings,
} from '../shared/screening.js'
import {
  CATEGORY_ID_RE,
  DEFAULT_CATEGORIES,
  PERK_ID_RE,
  PerkError,
  validateCategory,
  validatePerk,
  validatePersonal,
  type Perk,
  type PerkCategory,
  type PerkPersonal,
  type PerkRecord,
} from '../shared/perks.js'
import type { Entity, ImageMeta, VersionRecord } from '../shared/types.js'
import { ID_RE, validateEntityShape, ValidationError, verificationProblem } from '../shared/validate.js'

/* ------------------------------------------------------------------ */
/* HTTP helpers (plain Node req/res — works on Vercel and in Vite dev) */
/* ------------------------------------------------------------------ */
export type Req = IncomingMessage & { body?: unknown; query?: Record<string, string | string[]> }
export type Res = ServerResponse

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

export function send(res: Res, status: number, body: unknown, headers: Record<string, string | string[]> = {}) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive')
  // API responses are never stored by the browser or any shared cache.
  if (!headers['Cache-Control']) res.setHeader('Cache-Control', 'private, no-store, max-age=0')
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v)
  res.end(JSON.stringify(body))
}

export function query(req: Req, key: string): string | undefined {
  const url = new URL(req.url || '/', 'http://local')
  return url.searchParams.get(key) ?? undefined
}

const MAX_BODY = 4_200_000

export async function readJson<T = any>(req: Req): Promise<T> {
  if (req.body !== undefined && req.body !== null && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body as T
  if (typeof req.body === 'string') return JSON.parse(req.body) as T
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > MAX_BODY) throw new HttpError(413, 'Request too large')
    chunks.push(chunk as Buffer)
  }
  const raw = Buffer.concat(chunks).toString('utf8')
  if (!raw) return {} as T
  try {
    return JSON.parse(raw) as T
  } catch {
    throw new HttpError(400, 'Invalid JSON')
  }
}

export function handler(methods: Record<string, (req: Req, res: Res) => Promise<void>>) {
  return async (req: Req, res: Res) => {
    const fn = methods[req.method || 'GET']
    if (!fn) return send(res, 405, { error: 'Method not allowed' })
    try {
      await fn(req, res)
    } catch (err) {
      const status = err instanceof HttpError ? err.status : err instanceof ValidationError || err instanceof ProductError || err instanceof ScreeningError || err instanceof PerkError ? 400 : 500
      if (status >= 500) console.error('[api]', err)
      send(res, status, { error: status >= 500 ? 'Server error — your change was not saved.' : (err as Error).message })
    }
  }
}

/* ------------------------------------------------------------------ */
/* Auth: two credentials, checked on the server for every request      */
/*  - OPS_EDIT_KEY: read + write. Sent as the x-ops-key header on every  */
/*    mutation; a cookie never authorizes a write.                      */
/*  - OPS_READ_KEY: optional, read only (private mode).                 */
/* Keys only ever travel in a header or a POST body, never in a URL.    */
/* ------------------------------------------------------------------ */
export type Role = 'edit' | 'read'

const hash = (s: string) => createHash('sha256').update(s).digest()
const same = (a: string, b: string) => timingSafeEqual(hash(a), hash(b))
const editKey = () => process.env.OPS_EDIT_KEY || ''
/** The read key is ignored if it is unset, too short, or identical to the edit key. */
const readKey = () => {
  const k = process.env.OPS_READ_KEY || ''
  return k.length >= 12 && k !== editKey() ? k : ''
}

export function keyMatches(given: string | undefined | null): boolean {
  const expected = editKey()
  if (!expected || !given) return false
  return same(given, expected)
}

/** Which role a presented key grants. Edit is checked first. */
export function roleForKey(given: string | undefined | null): Role | null {
  if (!given) return null
  if (keyMatches(given)) return 'edit'
  const r = readKey()
  return r && same(given, r) ? 'read' : null
}

const headerKey = (req: Req) => {
  const v = req.headers['x-ops-key']
  return Array.isArray(v) ? v[0] : v
}

/**
 * Every mutation calls this. A write is authorized by either
 *  - the edit key in the x-ops-key header, or
 *  - the owner's signed-in session (passkey), sent from this app itself:
 *    the session cookie is SameSite=Strict, and the request must carry the
 *    app's x-ops-client header (which no cross-site form or link can send)
 *    and, when the browser sends one, an Origin matching this site.
 * The read-session cookie never authorizes a write.
 */
export async function requireEditor(req: Req) {
  if (keyMatches(headerKey(req))) return
  if (fromThisApp(req) && (await ownerSession(req))) return
  if (!editKey() && !(await hasPasskeys())) throw new HttpError(503, 'Editing is not configured on this server.')
  throw new HttpError(401, 'Sign in to make changes.')
}

/** True when the request comes from this app's own scripts, not another site. */
export function fromThisApp(req: Req): boolean {
  if (req.headers['x-ops-client'] !== '1') return false
  const origin = req.headers.origin
  if (!origin) return true
  const host = req.headers['x-forwarded-host'] || req.headers.host
  try {
    return new URL(String(origin)).host === String(host)
  } catch {
    return false
  }
}

/** Editor for display purposes (GET): the edit key, or the owner's session. */
export async function isEditor(req: Req): Promise<boolean> {
  return keyMatches(headerKey(req)) || Boolean(await ownerSession(req))
}

/* Read session.
 * Images can't send headers, so a successful unlock sets an HttpOnly cookie
 * holding an HMAC derived from the key that was used (never the key itself).
 * Rotating either key invalidates the sessions it opened. The cookie only
 * ever grants reading. */
export const READ_COOKIE = 'ops_read'

function tokenFor(key: string): string {
  return createHmac('sha256', key).update('ops-read-session-v1').digest('base64url')
}

/** The read-session token derived from the edit key. */
export function readToken(): string | null {
  return editKey() ? tokenFor(editKey()) : null
}

function sessionTokens(): string[] {
  return [editKey(), readKey()].filter(Boolean).map(tokenFor)
}

function cookie(req: Req, name: string): string | undefined {
  const raw = req.headers.cookie
  if (!raw) return undefined
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=')
    if (k === name) return decodeURIComponent(v.join('='))
  }
  return undefined
}

export function hasReadSession(req: Req): boolean {
  const given = cookie(req, READ_COOKIE)
  if (!given) return false
  let found = false
  for (const t of sessionTokens()) if (same(given, t)) found = true
  return found
}

/**
 * The read-session cookie for a role. `persist: false` makes it a browser-session
 * cookie (gone when the browser closes) for "don't remember this device".
 */
export function readCookieHeader(clear = false, role: Role = 'edit', persist = true): string {
  const secure = process.env.VERCEL ? '; Secure' : ''
  if (clear) return `${READ_COOKIE}=; Path=/api; HttpOnly; SameSite=Strict; Max-Age=0${secure}`
  const key = role === 'read' ? readKey() : editKey()
  return `${READ_COOKIE}=${tokenFor(key)}; Path=/api; HttpOnly; SameSite=Strict${persist ? '; Max-Age=15552000' : ''}${secure}`
}

/**
 * Private mode fails closed: every Vercel deployment (production and preview)
 * is private unless OPS_PRIVATE=0 is set deliberately. Local development is
 * open unless OPS_PRIVATE=1.
 */
export function isPrivate(): boolean {
  const flag = process.env.OPS_PRIVATE
  if (flag === '1') return true
  if (flag === '0') return false
  const env = process.env.VERCEL_ENV
  return env === 'production' || env === 'preview'
}

/** Private mode: every read needs a valid key (either role), a read session, or the owner's session. */
export async function requireReader(req: Req) {
  if (!isPrivate()) return
  if (roleForKey(headerKey(req))) return
  if (hasReadSession(req)) return
  if (await ownerSession(req)) return
  throw new HttpError(401, 'This atlas is private. Sign in to open it.')
}

/* ------------------------------------------------------------------ */
/* Owner session (passkey sign-in)                                     */
/* A signed, HttpOnly cookie that keeps the owner signed in for up to   */
/* 400 days (the browser maximum), refreshed on every visit. It is      */
/* signed with a secret the app generates and keeps in its own database */
/* — never in an environment variable, never seen by anyone — so it     */
/* survives deployments, and preview and production never share one.   */
/* It is valid only while the passkey that opened it is still          */
/* registered: removing a passkey signs that device out everywhere.     */
/* ------------------------------------------------------------------ */
export const OWNER_COOKIE = 'ops_owner'
export const OWNER_MAX_AGE = 400 * 86400

export interface OwnerSession {
  /** Passkey credential id that opened the session. */
  cid: string
  /** Issued at (seconds). */
  iat: number
}

export interface StoredPasskey {
  id: string
  publicKey: string
  counter: number
  transports?: string[]
  name: string
  createdAt: string
  lastUsedAt?: string
}

const b64u = (b: Buffer | string) => Buffer.from(b).toString('base64url')

async function signToken(payload: object): Promise<string> {
  const body = b64u(JSON.stringify(payload))
  const sig = createHmac('sha256', await sessionSecret()).update(body).digest('base64url')
  return `${body}.${sig}`
}

async function readToken_<T>(token: string | undefined): Promise<T | null> {
  if (!token) return null
  const [body, sig] = token.split('.')
  if (!body || !sig) return null
  const expected = createHmac('sha256', await sessionSecret()).update(body).digest('base64url')
  if (!same(sig, expected)) return null
  try {
    return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T
  } catch {
    return null
  }
}

/** A signed value for short-lived ceremony state (e.g. a WebAuthn challenge). */
export const signValue = signToken
export const verifyValue = readToken_

export async function ownerSession(req: Req): Promise<OwnerSession | null> {
  const raw = cookie(req, OWNER_COOKIE)
  if (!raw) return null
  const s = await readToken_<OwnerSession & { v: number }>(raw)
  if (!s || s.v !== 1 || typeof s.cid !== 'string' || typeof s.iat !== 'number') return null
  if (Date.now() / 1000 - s.iat > OWNER_MAX_AGE) return null
  // The cache may predate a passkey added on another server instance: only trust it when it says yes.
  let known = (await listPasskeys()).some((k) => k.id === s.cid)
  if (!known) known = (await listPasskeys(true)).some((k) => k.id === s.cid)
  return known ? { cid: s.cid, iat: s.iat } : null
}

export async function ownerCookieHeader(cid: string | null): Promise<string> {
  const secure = process.env.VERCEL ? '; Secure' : ''
  if (!cid) return `${OWNER_COOKIE}=; Path=/api; HttpOnly; SameSite=Strict; Max-Age=0${secure}`
  const token = await signToken({ v: 1, cid, iat: Math.floor(Date.now() / 1000) })
  return `${OWNER_COOKIE}=${token}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${OWNER_MAX_AGE}${secure}`
}

/* Passkeys are kept in app_meta (no schema change). A short per-instance
   cache keeps session checks off the database on every request. Each
   serverless function has its own cache, so a miss is always re-checked
   against the database; a removed passkey stops working everywhere within
   30 seconds. */
let passkeyCache: { at: number; list: StoredPasskey[] } | null = null

export async function listPasskeys(fresh = false): Promise<StoredPasskey[]> {
  if (!fresh && passkeyCache && Date.now() - passkeyCache.at < 30_000) return passkeyCache.list
  const list = ((await metaGet<StoredPasskey[]>('passkeys')) || []).filter((k) => k && typeof k.id === 'string')
  passkeyCache = { at: Date.now(), list }
  return list
}

export async function savePasskeys(list: StoredPasskey[]): Promise<void> {
  await metaSet('passkeys', list)
  passkeyCache = { at: Date.now(), list }
}

export async function hasPasskeys(): Promise<boolean> {
  try {
    return (await listPasskeys()).length > 0 || (await listPasskeys(true)).length > 0
  } catch {
    return false
  }
}

/* ------------------------------------------------------------------ */
/* Database                                                           */
/* ------------------------------------------------------------------ */
let _sql: NeonQueryFunction<false, false> | null = null
function db() {
  // Local development may inject an in-process Postgres (see server/dev-sql.ts).
  const injected = (globalThis as any).__opsDevSql
  if (injected) return injected as NeonQueryFunction<false, false>
  if (!_sql) {
    const url = process.env.DATABASE_URL
    if (!url) throw new HttpError(503, 'Storage is not configured (DATABASE_URL missing).')
    _sql = neon(url)
  }
  return _sql
}

const MIGRATIONS = [
  `CREATE TABLE IF NOT EXISTS entities (
     id text PRIMARY KEY,
     type text NOT NULL,
     data jsonb NOT NULL,
     created_at timestamptz NOT NULL DEFAULT now(),
     updated_at timestamptz NOT NULL DEFAULT now(),
     deleted_at timestamptz
   )`,
  `CREATE INDEX IF NOT EXISTS entities_type_idx ON entities(type)`,
  `CREATE TABLE IF NOT EXISTS entity_versions (
     id bigserial PRIMARY KEY,
     entity_id text NOT NULL,
     action text NOT NULL,
     note text,
     data jsonb NOT NULL,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE INDEX IF NOT EXISTS entity_versions_entity_idx ON entity_versions(entity_id, id DESC)`,
  `CREATE TABLE IF NOT EXISTS images (
     id text PRIMARY KEY,
     mime text NOT NULL,
     data text NOT NULL,
     width int,
     height int,
     bytes int,
     caption text,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS app_meta (key text PRIMARY KEY, value jsonb NOT NULL)`,
  // JR Trades Toolkit: the owner's product catalog. Kept out of `entities` so
  // prices never ride along with the atlas content a reader can load.
  `CREATE TABLE IF NOT EXISTS products (
     id text PRIMARY KEY,
     match_key text NOT NULL UNIQUE,
     data jsonb NOT NULL,
     created_at timestamptz NOT NULL DEFAULT now(),
     updated_at timestamptz NOT NULL DEFAULT now()
   )`,
  // JR Trades equipment screening: binding indemnification records and boot
  // condition references. Non-public reference material, so — like products —
  // never part of `entities` or anything a reader can load.
  `CREATE TABLE IF NOT EXISTS screening (
     id text PRIMARY KEY,
     kind text NOT NULL,
     data jsonb NOT NULL,
     created_at timestamptz NOT NULL DEFAULT now(),
     updated_at timestamptz NOT NULL DEFAULT now(),
     deleted_at timestamptz
   )`,
  `CREATE TABLE IF NOT EXISTS screening_versions (
     id bigserial PRIMARY KEY,
     record_id text NOT NULL,
     action text NOT NULL,
     note text,
     data jsonb NOT NULL,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE INDEX IF NOT EXISTS screening_versions_record_idx ON screening_versions(record_id, id DESC)`,
  // Screening photos share the images table but are scoped away from the atlas library.
  `ALTER TABLE images ADD COLUMN IF NOT EXISTS scope text`,
  // Employee perks: employee-only information, so — like the toolkit — never
  // part of `entities` or anything the atlas content endpoint returns.
  `CREATE TABLE IF NOT EXISTS perks (
     id text PRIMARY KEY,
     kind text NOT NULL,
     data jsonb NOT NULL,
     created_at timestamptz NOT NULL DEFAULT now(),
     updated_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS perk_versions (
     id bigserial PRIMARY KEY,
     record_id text NOT NULL,
     action text NOT NULL,
     note text,
     data jsonb NOT NULL,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE INDEX IF NOT EXISTS perk_versions_record_idx ON perk_versions(record_id, id DESC)`,
  // The owner's favorites, private notes and usage log: a table of its own,
  // read and written only with the owner's credentials.
  `CREATE TABLE IF NOT EXISTS perk_personal (
     perk_id text PRIMARY KEY,
     data jsonb NOT NULL,
     updated_at timestamptz NOT NULL DEFAULT now()
   )`,
]

let ready: Promise<void> | null = null

export function ensureReady(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      const sql = db()
      for (const m of MIGRATIONS) await sql.query(m)
      const rows = await sql.query(`SELECT value FROM app_meta WHERE key = 'seed_version'`)
      if (rows.length === 0) {
        const queries = seedEntities.flatMap((e) => [
          sql.query(
            `INSERT INTO entities (id, type, data, created_at, updated_at) VALUES ($1, $2, $3, $4, $4) ON CONFLICT (id) DO NOTHING`,
            [e.id, e.type, JSON.stringify(e), e.createdAt],
          ),
          sql.query(`INSERT INTO entity_versions (entity_id, action, note, data) VALUES ($1, 'seed', 'Illustrative starter content', $2)`, [
            e.id,
            JSON.stringify(e),
          ]),
        ])
        queries.push(
          sql.query(`INSERT INTO app_meta (key, value) VALUES ('seed_version', $1) ON CONFLICT (key) DO NOTHING`, [JSON.stringify(SEED_VERSION)]),
        )
        await sql.transaction(queries)
      } else if (Number((rows[0] as any).value) < SEED_VERSION) {
        await applySeedUpdates(Number((rows[0] as any).value))
      }
    })().catch((err) => {
      ready = null
      throw err
    })
  }
  return ready
}

/* ------------------------------------------------------------------ */
/* app_meta: small key/value settings kept next to the content          */
/* ------------------------------------------------------------------ */
export async function metaGet<T>(key: string): Promise<T | undefined> {
  await ensureReady()
  const rows = await db().query(`SELECT value FROM app_meta WHERE key = $1`, [key])
  return rows.length ? ((rows[0] as any).value as T) : undefined
}

export async function metaSet(key: string, value: unknown): Promise<void> {
  await ensureReady()
  await db().query(`INSERT INTO app_meta (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [key, JSON.stringify(value)])
}

export async function metaDelete(key: string): Promise<void> {
  await ensureReady()
  await db().query(`DELETE FROM app_meta WHERE key = $1`, [key])
}

/**
 * The secret that signs owner sessions: generated by the app the first time
 * it is needed, stored only in this database. Concurrent first calls agree on
 * one value (insert-if-absent, then read back).
 */
let secretPromise: Promise<Buffer> | null = null
export function sessionSecret(): Promise<Buffer> {
  if (!secretPromise) {
    secretPromise = (async () => {
      await ensureReady()
      const sql = db()
      await sql.query(`INSERT INTO app_meta (key, value) VALUES ('session_secret', to_jsonb($1::text)) ON CONFLICT (key) DO NOTHING`, [
        randomBytes(32).toString('base64url'),
      ])
      const rows = await sql.query(`SELECT value #>> '{}' AS v FROM app_meta WHERE key = 'session_secret'`)
      const v = (rows[0] as any)?.v as string | undefined
      if (!v || v.length < 32) throw new Error('Session secret unavailable')
      return Buffer.from(v, 'base64url')
    })().catch((err) => {
      secretPromise = null
      throw err
    })
  }
  return secretPromise
}

/** Test hook: forget cached secret and passkeys (a fresh database). */
export function resetAuthCaches() {
  secretPromise = null
  passkeyCache = null
}

/**
 * Bring an existing database's starter content up to the current seed version
 * without ever overwriting someone's work:
 *  - new items are inserted;
 *  - existing items are replaced only while untouched (no `rev`, which every
 *    save through the API sets) and not deleted.
 * One transaction; an advisory lock plus a version check inside every
 * statement makes concurrent cold starts apply it exactly once.
 */
export async function applySeedUpdates(from: number): Promise<void> {
  const sql = db()
  const byId = new Map(seedEntities.map((e) => [e.id, e]))
  const pending = `(SELECT (value #>> '{}')::int FROM app_meta WHERE key = 'seed_version') < $5::int`
  const queries = [sql.query(`SELECT pg_advisory_xact_lock(7041977)`)]
  for (let v = from + 1; v <= SEED_VERSION; v++) {
    const step = SEED_UPDATES[v]
    if (!step) continue
    for (const id of step.ids) {
      const e = byId.get(id)
      if (!e) continue
      queries.push(
        sql.query(
          `WITH up AS (
             INSERT INTO entities (id, type, data, created_at, updated_at)
             SELECT $1::text, $2::text, $3::jsonb, $4::timestamptz, $4::timestamptz WHERE ${pending}
             ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at
               WHERE entities.deleted_at IS NULL AND entities.data->>'rev' IS NULL AND entities.type = EXCLUDED.type
             RETURNING id, data
           )
           INSERT INTO entity_versions (entity_id, action, note, data) SELECT id, 'seed', $6::text, data FROM up`,
          [e.id, e.type, JSON.stringify(e), e.updatedAt, v, step.note],
        ),
      )
    }
  }
  queries.push(
    sql.query(`UPDATE app_meta SET value = $1 WHERE key = 'seed_version' AND (value #>> '{}')::int < $2`, [JSON.stringify(SEED_VERSION), SEED_VERSION]),
  )
  await sql.transaction(queries)
}

/* ------------------------------------------------------------------ */
/* Entities                                                           */
/* ------------------------------------------------------------------ */

export async function listEntities(): Promise<Entity[]> {
  await ensureReady()
  const rows = await db().query(`SELECT data FROM entities WHERE deleted_at IS NULL ORDER BY type, id`)
  return rows.map((r: any) => r.data as Entity)
}

export async function listImages(): Promise<ImageMeta[]> {
  await ensureReady()
  const rows = await db().query(`SELECT id, mime, width, height, bytes, caption, created_at FROM images WHERE scope IS NULL ORDER BY created_at DESC`)
  return rows.map((r: any) => ({
    id: r.id,
    mime: r.mime,
    width: r.width ?? undefined,
    height: r.height ?? undefined,
    bytes: r.bytes ?? undefined,
    caption: r.caption ?? undefined,
    createdAt: new Date(r.created_at).toISOString(),
  }))
}


export async function saveEntity(raw: unknown, opts: { baseUpdatedAt?: string; note?: string; action?: 'restore' }): Promise<Entity> {
  await ensureReady()
  const entity = validateEntityShape(raw)
  const sql = db()
  // Verified needs an authorized source — for the item itself and for each verified program term.
  const toCheck: { label?: string; v: Pick<Entity, 'type' | 'status' | 'source' | 'sourceIds'> }[] = []
  if (entity.status === 'verified' && entity.type !== 'source' && !entity.source?.trim()) toCheck.push({ v: entity })
  if (entity.type === 'program')
    for (const t of entity.terms) if (t.status === 'verified' && !t.source?.trim()) toCheck.push({ label: t.label, v: { type: 'program', status: 'verified', sourceIds: t.sourceIds } })
  if (toCheck.length) {
    const ids = [...new Set(toCheck.flatMap((c) => c.v.sourceIds || []))]
    const rows = ids.length ? await sql.query(`SELECT id, data FROM entities WHERE id = ANY($1) AND type = 'source' AND deleted_at IS NULL`, [ids]) : []
    const byId = new Map(rows.map((r: any) => [r.id, r.data]))
    for (const c of toCheck) {
      const problem = verificationProblem(c.v, (id) => byId.get(id))
      if (problem) throw new ValidationError(c.label ? `“${c.label}”: ${problem}` : problem)
    }
  }
  const existing = await sql.query(`SELECT data, deleted_at FROM entities WHERE id = $1`, [entity.id])
  const now = new Date().toISOString()
  const prev = existing[0] as { data: Entity; deleted_at: string | null } | undefined

  if (prev && !prev.deleted_at && opts.baseUpdatedAt && prev.data.updatedAt !== opts.baseUpdatedAt) {
    throw new HttpError(409, 'This item was changed somewhere else since you opened it. Reload to see the latest version.')
  }
  if (prev && prev.data.type !== entity.type) throw new HttpError(400, 'Entity type cannot change')

  const next: Entity = {
    ...entity,
    createdAt: prev?.data.createdAt ?? entity.createdAt ?? now,
    updatedAt: now,
    // Revision number shown in the document-control block (seed content is rev 1).
    rev: prev ? (prev.data.rev ?? 1) + 1 : 1,
  }
  // Verification can only be set deliberately; stamp the date when it is.
  if (next.status === 'verified' && (!prev || prev.data.status !== 'verified')) next.lastVerifiedAt = now

  const action = opts.action ?? (prev && !prev.deleted_at ? 'update' : 'create')
  await sql.transaction([
    sql.query(
      `INSERT INTO entities (id, type, data, created_at, updated_at, deleted_at) VALUES ($1, $2, $3, $4, $5, NULL)
       ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at, deleted_at = NULL`,
      [next.id, next.type, JSON.stringify(next), next.createdAt, now],
    ),
    sql.query(`INSERT INTO entity_versions (entity_id, action, note, data) VALUES ($1, $2, $3, $4)`, [
      next.id,
      action,
      opts.note?.slice(0, 500) ?? null,
      JSON.stringify(next),
    ]),
  ])
  return next
}

export async function deleteEntity(id: string): Promise<void> {
  await ensureReady()
  if (!ID_RE.test(id)) throw new HttpError(400, 'Invalid id')
  const sql = db()
  const rows = await sql.query(`SELECT data FROM entities WHERE id = $1 AND deleted_at IS NULL`, [id])
  if (!rows.length) throw new HttpError(404, 'Not found')
  await sql.transaction([
    sql.query(`UPDATE entities SET deleted_at = now() WHERE id = $1`, [id]),
    sql.query(`INSERT INTO entity_versions (entity_id, action, data) VALUES ($1, 'delete', $2)`, [id, JSON.stringify((rows[0] as any).data)]),
  ])
}

/** Soft-deleted items, newest first — so deletes can be undone from the Review screen. */
export async function listDeleted(): Promise<(Entity & { deletedAt: string })[]> {
  await ensureReady()
  const rows = await db().query(`SELECT data, deleted_at FROM entities WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC LIMIT 200`)
  return rows.map((r: any) => ({ ...(r.data as Entity), deletedAt: new Date(r.deleted_at).toISOString() }))
}

export async function listVersions(id: string): Promise<VersionRecord[]> {
  await ensureReady()
  const rows = await db().query(
    `SELECT id, entity_id, action, note, data, created_at FROM entity_versions WHERE entity_id = $1 ORDER BY id DESC LIMIT 100`,
    [id],
  )
  return rows.map((r: any) => ({
    id: Number(r.id),
    entityId: r.entity_id,
    action: r.action,
    note: r.note ?? undefined,
    data: r.data,
    createdAt: new Date(r.created_at).toISOString(),
  }))
}

/* ------------------------------------------------------------------ */
/* Images (stored in Postgres; small personal-scale library)          */
/* ------------------------------------------------------------------ */
const MIME_OK = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

export async function saveImage(input: { dataUrl?: string; width?: number; height?: number; caption?: string }): Promise<ImageMeta> {
  await ensureReady()
  const m = /^data:([a-z/+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(input.dataUrl || '')
  if (!m) throw new HttpError(400, 'Expected a base64 image data URL')
  const mime = m[1]
  if (!MIME_OK.includes(mime)) throw new HttpError(415, 'Unsupported image type')
  const bytes = Math.floor((m[2].length * 3) / 4)
  if (bytes > 3_000_000) throw new HttpError(413, 'Image is too large after compression')
  const id = 'img-' + createHash('sha256').update(m[2]).digest('hex').slice(0, 20)
  const caption = typeof input.caption === 'string' ? input.caption.slice(0, 500) : null
  const width = Number.isFinite(input.width) ? Math.round(input.width!) : null
  const height = Number.isFinite(input.height) ? Math.round(input.height!) : null
  const rows = await db().query(
    `INSERT INTO images (id, mime, data, width, height, bytes, caption) VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (id) DO UPDATE SET caption = COALESCE(EXCLUDED.caption, images.caption)
     RETURNING created_at, caption`,
    [id, mime, m[2], width, height, bytes, caption],
  )
  return {
    id,
    mime,
    width: width ?? undefined,
    height: height ?? undefined,
    bytes,
    caption: (rows[0] as any).caption ?? undefined,
    createdAt: new Date((rows[0] as any).created_at).toISOString(),
  }
}

export async function updateImageCaption(id: string, caption: string): Promise<void> {
  await ensureReady()
  await db().query(`UPDATE images SET caption = $2 WHERE id = $1`, [id, caption.slice(0, 500)])
}

export async function readImage(id: string): Promise<{ mime: string; data: Buffer } | null> {
  await ensureReady()
  if (!/^img-[a-f0-9]{20}$/.test(id)) return null
  // Screening photos are never served here (see readScreeningPhoto).
  const rows = await db().query(`SELECT mime, data FROM images WHERE id = $1 AND scope IS NULL`, [id])
  if (!rows.length) return null
  return { mime: (rows[0] as any).mime, data: Buffer.from((rows[0] as any).data, 'base64') }
}

/* ------------------------------------------------------------------ */
/* JR Trades Toolkit: product catalog + trade-in policy                */
/* ------------------------------------------------------------------ */

/**
 * The catalog holds non-public prices, so it is stricter than the atlas:
 * only the owner (passkey session or edit key) can read it, whether or not
 * the atlas itself is private — a read key, if one is ever shared, never
 * opens it.
 */
export async function requireCatalogReader(req: Req) {
  if (await isEditor(req)) return
  throw new HttpError(401, 'The product catalog is available to the owner only. Sign in to use it.')
}

/** The server's "today" for date checks, a little ahead of UTC so no time zone's today is refused as "future". */
const catalogToday = () => new Date(Date.now() + 14 * 3600_000).toISOString().slice(0, 10)

const productId = () => 'prd-' + randomBytes(9).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, '').padEnd(8, '0').slice(0, 12)

export async function listProducts(): Promise<Product[]> {
  await ensureReady()
  const rows = await db().query(`SELECT data FROM products ORDER BY lower(data->>'brand'), lower(data->>'model'), data->>'condition', data->>'size'`)
  return rows.map((r: any) => r.data as Product)
}

export async function saveProduct(raw: unknown): Promise<Product> {
  await ensureReady()
  const v = validateProduct(raw, catalogToday())
  const sql = db()
  const key = productKey(v)
  const clash = await sql.query(`SELECT id FROM products WHERE match_key = $1`, [key])
  const id = v.id || productId()
  if (clash.length && (clash[0] as any).id !== id) throw new HttpError(409, 'Another product already has this SKU (or brand and model), condition and size.')
  const prev = v.id ? await sql.query(`SELECT data FROM products WHERE id = $1`, [id]) : []
  if (v.id && !prev.length) throw new HttpError(404, 'That product no longer exists. Reload the catalog.')
  const now = new Date().toISOString()
  const product: Product = { ...v, id, createdAt: (prev[0] as any)?.data?.createdAt ?? now, updatedAt: now }
  await sql.query(
    `INSERT INTO products (id, match_key, data, updated_at) VALUES ($1, $2, $3, now())
     ON CONFLICT (id) DO UPDATE SET match_key = EXCLUDED.match_key, data = EXCLUDED.data, updated_at = now()`,
    [id, key, JSON.stringify(product)],
  )
  return product
}

export const IMPORT_LIMIT = 2000

/**
 * Bulk import (from CSV): every row is validated first, then all are written
 * in one transaction. A row matching an existing product (same SKU, or same
 * brand and model, with the same condition and size) updates it.
 */
export async function importProducts(raw: unknown): Promise<{ added: number; updated: number }> {
  await ensureReady()
  if (!Array.isArray(raw) || !raw.length) throw new HttpError(400, 'Nothing to import.')
  if (raw.length > IMPORT_LIMIT) throw new HttpError(413, `Import at most ${IMPORT_LIMIT} products at a time.`)
  const today = catalogToday()
  const byKey = new Map<string, ReturnType<typeof validateProduct>>()
  raw.forEach((r, i) => {
    try {
      const v = validateProduct(r, today)
      byKey.set(productKey(v), v) // a later duplicate row wins
    } catch (e) {
      throw new HttpError(400, `Row ${i + 1}: ${(e as Error).message}`)
    }
  })
  const sql = db()
  const keys = [...byKey.keys()]
  const existing = await sql.query(`SELECT id, match_key, data FROM products WHERE match_key = ANY($1)`, [keys])
  const found = new Map(existing.map((r: any) => [r.match_key as string, r]))
  const now = new Date().toISOString()
  const queries = keys.map((key) => {
    const v = byKey.get(key)!
    const prev = found.get(key) as any
    const product: Product = { ...v, id: prev?.id ?? productId(), createdAt: prev?.data?.createdAt ?? now, updatedAt: now }
    return sql.query(
      `INSERT INTO products (id, match_key, data, updated_at) VALUES ($1, $2, $3, now())
       ON CONFLICT (match_key) DO UPDATE SET data = jsonb_set(EXCLUDED.data, '{id}', to_jsonb(products.id)) || jsonb_build_object('createdAt', products.data->'createdAt'), updated_at = now()`,
      [product.id, key, JSON.stringify(product)],
    )
  })
  await sql.transaction(queries)
  return { added: keys.length - found.size, updated: found.size }
}

export async function deleteProduct(id: string): Promise<void> {
  await ensureReady()
  if (!/^prd-[a-z0-9]{6,32}$/.test(id)) throw new HttpError(400, 'Invalid id')
  const rows = await db().query(`DELETE FROM products WHERE id = $1 RETURNING id`, [id])
  if (!rows.length) throw new HttpError(404, 'Not found')
}

/** The trade-in policy: the owner's saved version, else the known default. */
export async function getPolicy(): Promise<TradePolicy & { custom: boolean }> {
  const saved = await metaGet<TradePolicy>('trade_policy')
  if (!saved) return { ...DEFAULT_POLICY, custom: false }
  try {
    return { ...validatePolicy(saved), updatedAt: saved.updatedAt, custom: true }
  } catch {
    return { ...DEFAULT_POLICY, custom: false }
  }
}

export async function savePolicy(raw: unknown): Promise<TradePolicy & { custom: boolean }> {
  const policy = { ...validatePolicy(raw), updatedAt: new Date().toISOString() }
  await metaSet('trade_policy', policy)
  return { ...policy, custom: true }
}

export async function resetPolicy(): Promise<TradePolicy & { custom: boolean }> {
  await metaDelete('trade_policy')
  return { ...DEFAULT_POLICY, custom: false }
}

/* ------------------------------------------------------------------ */
/* JR Trades Toolkit: equipment screening                              */
/* Owner only (requireCatalogReader / requireEditor): indemnification  */
/* lists and shop references are non-public documentation.             */
/* ------------------------------------------------------------------ */
const screeningId = (prefix: 'bnd' | 'bcr') => `${prefix}-` + randomBytes(9).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, '').padEnd(8, '0').slice(0, 12)

export async function listScreening(): Promise<{ bindings: BindingRecord[]; boots: BootReference[] }> {
  await ensureReady()
  const rows = await db().query(`SELECT data FROM screening WHERE deleted_at IS NULL ORDER BY kind, lower(data->>'manufacturer'), lower(data->>'model'), data->>'title'`)
  const all = rows.map((r: any) => r.data as ScreeningRecord)
  return { bindings: all.filter((r): r is BindingRecord => r.kind === 'binding'), boots: all.filter((r): r is BootReference => r.kind === 'boot') }
}

/** Saves one binding or boot reference, with optimistic concurrency and a version record. */
export async function saveScreeningRecord(raw: unknown, opts: { baseUpdatedAt?: string; note?: string } = {}): Promise<ScreeningRecord> {
  await ensureReady()
  const kind = (raw as any)?.kind
  if (kind !== 'binding' && kind !== 'boot') throw new HttpError(400, 'Expected a binding or a boot reference')
  const v = kind === 'binding' ? validateBinding(raw, catalogToday()) : validateBoot(raw, catalogToday())
  const sql = db()
  const prevRows = v.id ? await sql.query(`SELECT data FROM screening WHERE id = $1 AND deleted_at IS NULL`, [v.id]) : []
  if (v.id && !prevRows.length) throw new HttpError(404, 'That record no longer exists. Reload the reference.')
  const prev = (prevRows[0] as any)?.data as ScreeningRecord | undefined
  if (prev && opts.baseUpdatedAt && prev.updatedAt !== opts.baseUpdatedAt)
    throw new HttpError(409, 'This record was changed somewhere else since you opened it. Reload to see the latest version.')
  if (v.kind === 'binding') {
    // One record per binding: its model and aliases may not belong to another binding of the same manufacturer.
    const mine = new Set(bindingKeys(v))
    const others = await sql.query(`SELECT data FROM screening WHERE kind = 'binding' AND deleted_at IS NULL AND id <> $1 AND lower(data->>'manufacturer') = lower($2)`, [v.id ?? '', v.manufacturer])
    const clash = others.map((r: any) => r.data as BindingRecord).find((o) => bindingKeys(o).some((k) => mine.has(k)))
    if (clash) throw new HttpError(409, `${clash.manufacturer} ${clash.model} already uses this model name or alias.`)
  }
  const now = new Date().toISOString()
  const id = v.id ?? screeningId(v.kind === 'binding' ? 'bnd' : 'bcr')
  const record = { ...v, id, createdAt: prev?.createdAt ?? now, updatedAt: now, rev: (prev?.rev ?? 0) + 1 } as ScreeningRecord
  await sql.transaction([
    sql.query(
      `INSERT INTO screening (id, kind, data, created_at, updated_at) VALUES ($1, $2, $3, $4, $4)
       ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
      [id, record.kind, JSON.stringify(record), now],
    ),
    sql.query(`INSERT INTO screening_versions (record_id, action, note, data) VALUES ($1, $2, $3, $4)`, [id, prev ? 'update' : 'create', opts.note?.slice(0, 500) ?? null, JSON.stringify(record)]),
  ])
  return record
}

/**
 * Bulk import of one manufacturer list for one season, from one source. All
 * rows are validated, merged with the existing bindings (see mergeListImport)
 * and written in one transaction with a version record for each change.
 */
export async function importBindingList(raw: unknown): Promise<{ added: number; updated: number }> {
  await ensureReady()
  const r = (raw || {}) as Record<string, any>
  if (!isSeason(r.season)) throw new HttpError(400, 'Season must look like 2026-27')
  if (r.listStatus !== 'indemnified' && r.listStatus !== 'not-indemnified') throw new HttpError(400, 'Say whether the list is of indemnified or non-indemnified models')
  const source = validateSource(r.source)
  if (!source) throw new HttpError(400, 'Name the list this import comes from')
  const today = catalogToday()
  const verifiedOn = typeof r.verifiedOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.verifiedOn) && r.verifiedOn <= today ? r.verifiedOn : null
  if (!verifiedOn) throw new HttpError(400, 'Give the date the list was checked (not in the future)')
  if (!Array.isArray(r.rows) || !r.rows.length) throw new HttpError(400, 'Nothing to import.')
  if (r.rows.length > SCREENING_IMPORT_LIMIT) throw new HttpError(413, `Import at most ${SCREENING_IMPORT_LIMIT} rows at a time.`)
  const rows: ImportRow[] = r.rows.map((x: any, i: number) => {
    const b = validateBinding({ manufacturer: x?.manufacturer, model: x?.model, aliases: x?.aliases }, today)
    if (!['indemnified', 'not-indemnified', 'unknown'].includes(x?.indemnification)) throw new HttpError(400, `Row ${i + 1}: unknown status`)
    return { manufacturer: b.manufacturer, model: b.model, aliases: b.aliases, indemnification: x.indemnification }
  })
  const { bindings } = await listScreening()
  const merged = mergeListImport(bindings, { season: r.season, listStatus: r.listStatus, source, verifiedOn, rows })
  const sql = db()
  const now = new Date().toISOString()
  const note = `Imported ${source.title} (${r.season})`.slice(0, 500)
  const queries = merged.changed.flatMap((b) => {
    const v = validateBinding(b, today)
    const prev = bindings.find((x) => x.id === b.id)
    const id = prev?.id ?? screeningId('bnd')
    const record: BindingRecord = { ...v, id, createdAt: prev?.createdAt ?? now, updatedAt: now, rev: (prev?.rev ?? 0) + 1 }
    return [
      sql.query(
        `INSERT INTO screening (id, kind, data, created_at, updated_at) VALUES ($1, 'binding', $2, $3, $3)
         ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
        [id, JSON.stringify(record), now],
      ),
      sql.query(`INSERT INTO screening_versions (record_id, action, note, data) VALUES ($1, $2, $3, $4)`, [id, prev ? 'import' : 'create', note, JSON.stringify(record)]),
    ]
  })
  await sql.transaction(queries)
  return { added: merged.added, updated: merged.updated }
}

/** Soft delete: the record leaves the reference; its history stays. */
export async function deleteScreeningRecord(id: string): Promise<void> {
  await ensureReady()
  if (!/^(bnd|bcr)-[a-z0-9]{6,32}$/.test(id)) throw new HttpError(400, 'Invalid id')
  const sql = db()
  const rows = await sql.query(`SELECT data FROM screening WHERE id = $1 AND deleted_at IS NULL`, [id])
  if (!rows.length) throw new HttpError(404, 'Not found')
  await sql.transaction([
    sql.query(`UPDATE screening SET deleted_at = now() WHERE id = $1`, [id]),
    sql.query(`INSERT INTO screening_versions (record_id, action, data) VALUES ($1, 'delete', $2)`, [id, JSON.stringify((rows[0] as any).data)]),
  ])
}

export async function screeningHistory(id: string): Promise<{ id: number; action: string; note?: string; createdAt: string }[]> {
  await ensureReady()
  const rows = await db().query(`SELECT id, action, note, created_at FROM screening_versions WHERE record_id = $1 ORDER BY id DESC LIMIT 50`, [id])
  return rows.map((r: any) => ({ id: Number(r.id), action: r.action, note: r.note ?? undefined, createdAt: new Date(r.created_at).toISOString() }))
}

export async function getScreeningSettings(): Promise<ScreeningSettings> {
  try {
    return validateSettings(await metaGet('screening_settings'))
  } catch {
    return {}
  }
}

export async function saveScreeningSettings(raw: unknown): Promise<ScreeningSettings> {
  const s = validateSettings(raw)
  await metaSet('screening_settings', s)
  return s
}

/**
 * Screening photos: stored with the other images but scoped, with ids
 * derived separately, so they never appear in (or collide with) the atlas
 * library and are only served to the owner.
 */
export async function saveScreeningPhoto(input: { dataUrl?: string; width?: number; height?: number }): Promise<{ id: string; width?: number; height?: number }> {
  await ensureReady()
  const m = /^data:([a-z/+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(input.dataUrl || '')
  if (!m) throw new HttpError(400, 'Expected a base64 image data URL')
  if (!MIME_OK.includes(m[1])) throw new HttpError(415, 'Unsupported image type')
  const bytes = Math.floor((m[2].length * 3) / 4)
  if (bytes > 3_000_000) throw new HttpError(413, 'Image is too large after compression')
  const id = 'img-' + createHash('sha256').update('screening:').update(m[2]).digest('hex').slice(0, 20)
  const width = Number.isFinite(input.width) ? Math.round(input.width!) : null
  const height = Number.isFinite(input.height) ? Math.round(input.height!) : null
  await db().query(
    `INSERT INTO images (id, mime, data, width, height, bytes, scope) VALUES ($1, $2, $3, $4, $5, $6, 'screening') ON CONFLICT (id) DO NOTHING`,
    [id, m[1], m[2], width, height, bytes],
  )
  return { id, width: width ?? undefined, height: height ?? undefined }
}

export async function readScreeningPhoto(id: string): Promise<{ mime: string; data: Buffer } | null> {
  await ensureReady()
  if (!/^img-[a-f0-9]{20}$/.test(id)) return null
  const rows = await db().query(`SELECT mime, data FROM images WHERE id = $1 AND scope = 'screening'`, [id])
  if (!rows.length) return null
  return { mime: (rows[0] as any).mime, data: Buffer.from((rows[0] as any).data, 'base64') }
}

/* ------------------------------------------------------------------ */
/* Employee perks                                                      */
/* Employee-only: reading always needs a credential (any role, or the   */
/* owner's session) — even if the atlas itself is ever made public.     */
/* Writing, history and the personal layer (favorites, private notes,   */
/* usage) are the owner's alone.                                        */
/* ------------------------------------------------------------------ */
export async function requirePerksReader(req: Req) {
  if (roleForKey(headerKey(req))) return
  if (hasReadSession(req)) return
  if (await ownerSession(req)) return
  throw new HttpError(401, 'Employee perks are private. Sign in to open them.')
}

const perkId = () => 'prk-' + randomBytes(9).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, '').padEnd(8, '0').slice(0, 12)
const categoryId = () => 'pcat-' + randomBytes(9).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, '').padEnd(8, '0').slice(0, 10)

/** Today's America/Denver date: perks follow the same calendar as programs. */
const perksToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Denver', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())

function perkHttp<T>(fn: () => T): T {
  try {
    return fn()
  } catch (e) {
    if (e instanceof PerkError) throw new HttpError(400, e.message)
    throw e
  }
}

/**
 * The starting categories are added once. After that they are the owner's to
 * rename, reorder or archive — a later cold start never brings one back.
 */
let perksSeeded: Promise<void> | null = null
function ensurePerkCategories(): Promise<void> {
  if (!perksSeeded) {
    perksSeeded = (async () => {
      await ensureReady()
      const sql = db()
      const done = await sql.query(`SELECT 1 FROM app_meta WHERE key = 'perk_categories_seeded'`)
      if (done.length) return
      const now = new Date().toISOString()
      await sql.transaction([
        ...DEFAULT_CATEGORIES.map((c, i) => {
          const rec: PerkCategory = { id: c.id, kind: 'category', title: c.title, order: (i + 1) * 10, archived: false, createdAt: now, updatedAt: now, rev: 1 }
          return sql.query(`INSERT INTO perks (id, kind, data) VALUES ($1, 'category', $2) ON CONFLICT (id) DO NOTHING`, [c.id, JSON.stringify(rec)])
        }),
        sql.query(`INSERT INTO app_meta (key, value) VALUES ('perk_categories_seeded', 'true') ON CONFLICT (key) DO NOTHING`),
      ])
    })().catch((err) => {
      perksSeeded = null
      throw err
    })
  }
  return perksSeeded
}

/** Categories and perks. Archived perks are the owner's working set only. */
export async function listPerks(opts: { includeArchived: boolean }): Promise<{ categories: PerkCategory[]; perks: Perk[] }> {
  await ensurePerkCategories()
  const rows = await db().query(`SELECT data FROM perks ORDER BY kind, lower(data->>'title')`)
  const all = rows.map((r: any) => r.data as PerkRecord)
  const categories = all.filter((r): r is PerkCategory => r.kind === 'category').sort((a, b) => a.order - b.order || a.title.localeCompare(b.title))
  const perks = all.filter((r): r is Perk => r.kind === 'perk' && (opts.includeArchived || !r.archived))
  return { categories, perks }
}

/** Saves a perk or a category, with optimistic concurrency and a version record. */
export async function savePerkRecord(raw: unknown, opts: { baseUpdatedAt?: string; note?: string } = {}): Promise<PerkRecord> {
  await ensurePerkCategories()
  const kind = (raw as any)?.kind
  if (kind !== 'perk' && kind !== 'category') throw new HttpError(400, 'Expected a perk or a category')
  const today = perksToday()
  const v = perkHttp(() => (kind === 'perk' ? validatePerk(raw, today) : validateCategory(raw)))
  const sql = db()
  const prevRows = v.id ? await sql.query(`SELECT data FROM perks WHERE id = $1 AND kind = $2`, [v.id, kind]) : []
  if (v.id && !prevRows.length && kind === 'perk') throw new HttpError(404, 'That perk no longer exists. Reload the list.')
  if (v.id && !prevRows.length && kind === 'category') throw new HttpError(404, 'That category no longer exists. Reload the list.')
  const prev = (prevRows[0] as any)?.data as PerkRecord | undefined
  if (prev && opts.baseUpdatedAt && prev.updatedAt !== opts.baseUpdatedAt)
    throw new HttpError(409, 'This was changed somewhere else since you opened it. Reload to see the latest version.')
  if (v.kind === 'perk') {
    const cat = await sql.query(`SELECT 1 FROM perks WHERE id = $1 AND kind = 'category'`, [v.categoryId])
    if (!cat.length) throw new HttpError(400, 'That category doesn’t exist. Reload the list.')
  }
  const now = new Date().toISOString()
  const id = v.id ?? (v.kind === 'perk' ? perkId() : categoryId())
  const record = { ...v, id, createdAt: prev?.createdAt ?? now, updatedAt: now, rev: (prev?.rev ?? 0) + 1 } as PerkRecord
  if (record.kind === 'perk') {
    const was = prev as Perk | undefined
    record.archivedAt = record.archived ? (was?.archived ? was.archivedAt : now) : undefined
  }
  const action = !prev ? 'create' : record.kind === 'perk' && record.archived !== (prev as Perk).archived ? (record.archived ? 'archive' : 'restore') : 'update'
  await sql.transaction([
    sql.query(
      `INSERT INTO perks (id, kind, data, created_at, updated_at) VALUES ($1, $2, $3, $4, $4)
       ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at`,
      [id, record.kind, JSON.stringify(record), now],
    ),
    sql.query(`INSERT INTO perk_versions (record_id, action, note, data) VALUES ($1, $2, $3, $4)`, [id, action, opts.note?.slice(0, 500) ?? null, JSON.stringify(record)]),
  ])
  return record
}

export async function perkHistory(id: string): Promise<{ id: number; action: string; note?: string; createdAt: string; status?: string }[]> {
  await ensureReady()
  if (!PERK_ID_RE.test(id) && !CATEGORY_ID_RE.test(id)) throw new HttpError(400, 'Invalid id')
  const rows = await db().query(`SELECT id, action, note, created_at, data->>'status' AS status FROM perk_versions WHERE record_id = $1 ORDER BY id DESC LIMIT 50`, [id])
  return rows.map((r: any) => ({ id: Number(r.id), action: r.action, note: r.note ?? undefined, createdAt: new Date(r.created_at).toISOString(), status: r.status ?? undefined }))
}

/** The owner's personal layer, for every perk that has one. */
export async function listPerkPersonal(): Promise<PerkPersonal[]> {
  await ensureReady()
  const rows = await db().query(`SELECT data FROM perk_personal`)
  return rows.map((r: any) => r.data as PerkPersonal)
}

/** Replaces the owner's favorite, notes and usage log for one perk. An empty one is removed. */
export async function savePerkPersonal(raw: unknown): Promise<PerkPersonal> {
  await ensureReady()
  const v = perkHttp(() => validatePersonal(raw, perksToday()))
  const sql = db()
  const exists = await sql.query(`SELECT 1 FROM perks WHERE id = $1 AND kind = 'perk'`, [v.perkId])
  if (!exists.length) throw new HttpError(404, 'That perk no longer exists. Reload the list.')
  const record: PerkPersonal = { ...v, updatedAt: new Date().toISOString() }
  if (!record.favorite && !record.notes && !record.uses.length) await sql.query(`DELETE FROM perk_personal WHERE perk_id = $1`, [v.perkId])
  else
    await sql.query(
      `INSERT INTO perk_personal (perk_id, data, updated_at) VALUES ($1, $2, now()) ON CONFLICT (perk_id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
      [v.perkId, JSON.stringify(record)],
    )
  return record
}
