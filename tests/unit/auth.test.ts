/**
 * Access control: two credentials (edit, read), private mode that fails
 * closed on Vercel, and server-side authorization of every mutation.
 * Every mutation is checked before it touches the database, so these run
 * without one.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hasReadSession, isPrivate, readCookieHeader, requireEditor, requireReader, roleForKey, type Req, type Res } from '../../server/core'
import authApi from '../../api/auth'
import contentApi from '../../api/content'
import entitiesApi from '../../api/entities'
import imagesApi from '../../api/images'
import versionsApi from '../../api/versions'

const EDIT = 'edit-key-for-unit-tests-0001'
const READ = 'read-key-for-unit-tests-0002'
const saved = { ...process.env }

beforeEach(() => {
  process.env.OPS_EDIT_KEY = EDIT
  process.env.OPS_READ_KEY = READ
  delete process.env.OPS_PRIVATE
  delete process.env.VERCEL_ENV
  delete process.env.VERCEL
})
afterEach(() => {
  process.env = { ...saved }
})

const req = (init: { method?: string; url?: string; key?: string; cookie?: string; body?: unknown } = {}): Req =>
  ({
    method: init.method || 'GET',
    url: init.url || '/',
    headers: { ...(init.key ? { 'x-ops-key': init.key } : {}), ...(init.cookie ? { cookie: init.cookie } : {}) },
    body: init.body,
  }) as unknown as Req

/** Minimal response recorder for calling the real handlers. */
function res() {
  const headers: Record<string, string> = {}
  let body = ''
  const r = {
    statusCode: 200,
    setHeader: (k: string, v: string) => (headers[k.toLowerCase()] = String(v)),
    end: (b?: string) => (body = b || ''),
  }
  return { r: r as unknown as Res, get status() { return r.statusCode }, headers, json: () => JSON.parse(body || 'null') }
}

const cookieFor = (role: 'edit' | 'read') => readCookieHeader(false, role).split(';')[0]

describe('credentials', () => {
  it('the edit key grants edit, the read key grants read, anything else nothing', () => {
    expect(roleForKey(EDIT)).toBe('edit')
    expect(roleForKey(READ)).toBe('read')
    expect(roleForKey('nope')).toBeNull()
    expect(roleForKey('')).toBeNull()
    expect(roleForKey(undefined)).toBeNull()
  })

  it('ignores a read key that is too short or identical to the edit key', () => {
    process.env.OPS_READ_KEY = 'short'
    expect(roleForKey('short')).toBeNull()
    process.env.OPS_READ_KEY = EDIT
    expect(roleForKey(EDIT)).toBe('edit')
  })

  it('a read session cookie never contains a key', () => {
    for (const role of ['edit', 'read'] as const) {
      const c = readCookieHeader(false, role)
      expect(c).not.toContain(EDIT)
      expect(c).not.toContain(READ)
      expect(c).toMatch(/HttpOnly/)
      expect(c).toMatch(/SameSite=Strict/)
    }
  })

  it('"don’t remember" gives a browser-session cookie, "remember" a persistent one', () => {
    expect(readCookieHeader(false, 'read', false)).not.toMatch(/Max-Age/)
    expect(readCookieHeader(false, 'read', true)).toMatch(/Max-Age=\d+/)
  })

  it('rotating a key revokes the sessions it opened', () => {
    const readCookie = cookieFor('read')
    expect(hasReadSession(req({ cookie: readCookie }))).toBe(true)
    process.env.OPS_READ_KEY = 'a-brand-new-read-key-0003'
    expect(hasReadSession(req({ cookie: readCookie }))).toBe(false)
  })
})

describe('private mode fails closed', () => {
  it('is private on any Vercel deployment unless explicitly opted out', () => {
    process.env.VERCEL_ENV = 'production'
    expect(isPrivate()).toBe(true)
    process.env.VERCEL_ENV = 'preview'
    expect(isPrivate()).toBe(true)
    process.env.OPS_PRIVATE = '0'
    expect(isPrivate()).toBe(false)
  })

  it('is open in local development unless OPS_PRIVATE=1', () => {
    expect(isPrivate()).toBe(false)
    process.env.OPS_PRIVATE = '1'
    expect(isPrivate()).toBe(true)
  })

  it('reads need a key of either role or a read session', () => {
    process.env.OPS_PRIVATE = '1'
    expect(() => requireReader(req())).toThrow(/private/)
    expect(() => requireReader(req({ key: 'wrong' }))).toThrow(/private/)
    expect(() => requireReader(req({ cookie: 'ops_read=forged' }))).toThrow(/private/)
    expect(() => requireReader(req({ key: READ }))).not.toThrow()
    expect(() => requireReader(req({ key: EDIT }))).not.toThrow()
    expect(() => requireReader(req({ cookie: cookieFor('read') }))).not.toThrow()
  })
})

describe('every read endpoint refuses anonymous access in private mode', () => {
  const cases: [string, (q: Req, s: Res) => Promise<void>, string][] = [
    ['content', contentApi, '/api/content'],
    ['versions', versionsApi, '/api/versions?id=wf-ski-intake'],
    ['deleted items', entitiesApi, '/api/entities?deleted=1'],
    ['images', imagesApi, '/api/images?id=abc'],
  ]
  for (const [name, h, url] of cases)
    it(name, async () => {
      process.env.OPS_PRIVATE = '1'
      const out = res()
      await h(req({ url }), out.r)
      expect(out.status).toBe(401)
      expect(out.headers['cache-control']).toMatch(/no-store/)
    })
})

describe('every mutation requires the edit key in a header', () => {
  const mutations: [string, (q: Req, s: Res) => Promise<void>, string, string][] = [
    ['save entity', entitiesApi, 'POST', '/api/entities'],
    ['delete entity', entitiesApi, 'DELETE', '/api/entities?id=wf-ski-intake'],
    ['upload image', imagesApi, 'POST', '/api/images'],
    ['caption image', imagesApi, 'PATCH', '/api/images'],
  ]
  const callers: [string, Partial<Parameters<typeof req>[0]>][] = [
    ['anonymous', {}],
    ['read key', { key: READ }],
    ['read session', { cookie: cookieFor('read') }],
    ['edit session cookie without the key', { cookie: cookieFor('edit') }],
  ]
  for (const [what, h, method, url] of mutations)
    for (const [who, auth] of callers)
      it(`${what}: refused for ${who}`, async () => {
        process.env.OPS_PRIVATE = '1'
        const out = res()
        await h(req({ method, url, body: {}, ...auth }), out.r)
        expect(out.status).toBe(401)
      })

  it('the edit key passes the check', () => {
    expect(() => requireEditor(req({ key: EDIT }))).not.toThrow()
    expect(() => requireEditor(req({ key: READ }))).toThrow(/Edit key/)
  })

  it('unsupported methods are refused', async () => {
    for (const method of ['PUT', 'PATCH', 'HEAD', 'OPTIONS']) {
      const out = res()
      await versionsApi(req({ method, url: '/api/versions?id=x', key: EDIT }), out.r)
      expect(out.status, method).toBe(405)
    }
  })
})

describe('unlocking', () => {
  it('reports the role a key grants and sets a read session', async () => {
    for (const [key, role] of [
      [EDIT, 'edit'],
      [READ, 'read'],
    ] as const) {
      const out = res()
      await authApi(req({ method: 'POST', body: { key } }), out.r)
      expect(out.status).toBe(200)
      expect(out.json()).toEqual({ ok: true, role })
      expect(out.headers['set-cookie']).toMatch(/^ops_read=/)
    }
  })

  it('a wrong key gets nothing', async () => {
    const out = res()
    await authApi(req({ method: 'POST', body: { key: 'guess' } }), out.r)
    expect(out.status).toBe(401)
    expect(out.headers['set-cookie']).toBeUndefined()
  })

  it('locking clears the session and the browser cache', async () => {
    const out = res()
    await authApi(req({ method: 'DELETE' }), out.r)
    expect(out.headers['set-cookie']).toMatch(/Max-Age=0/)
    expect(out.headers['clear-site-data']).toBe('"cache"')
  })

  it('API responses are never indexable', async () => {
    const out = res()
    await authApi(req(), out.r)
    expect(out.headers['x-robots-tag']).toMatch(/noindex/)
  })
})
