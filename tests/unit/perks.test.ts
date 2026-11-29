/**
 * Employee perks: trust and seasonal re-verification, usage limits, search,
 * validation — and access: employee-only even when the atlas is public, the
 * personal layer (favorites, notes, usage) the owner's alone.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import contentApi from '../../api/content'
import perksApi from '../../api/perks'
import { ensureReady, readCookieHeader, resetAuthCaches, type Req, type Res } from '../../server/core'
import { createDevSql } from '../../server/dev-sql'
import {
  availableAt,
  DEFAULT_CATEGORIES,
  perkScore,
  perkTrust,
  samePeriod,
  seasonOfDay,
  usageSummary,
  validatePerk,
  validatePersonal,
  type Perk,
} from '../../shared/perks'

const perk = (p: Partial<Perk> = {}): Perk => ({
  id: 'prk-test0001',
  kind: 'perk',
  title: 'Example perk',
  categoryId: 'pcat-retail',
  companyWide: false,
  locations: [],
  redeem: [],
  restrictions: [],
  links: [],
  status: 'unverified',
  archived: false,
  ...p,
})
const official = { title: 'Benefits guide', authorized: true }

describe('seasons and periods', () => {
  it('a season starts on 1 July', () => {
    expect(seasonOfDay('2026-06-30')).toBe('2025-26')
    expect(seasonOfDay('2026-07-01')).toBe('2026-27')
    expect(seasonOfDay('2027-01-15')).toBe('2026-27')
  })
  it('weeks start on Monday; seasons and months group as expected', () => {
    expect(samePeriod('week', '2026-11-30', '2026-12-06')).toBe(true) // Mon → Sun
    expect(samePeriod('week', '2026-11-29', '2026-11-30')).toBe(false) // Sun → Mon
    expect(samePeriod('season', '2026-12-01', '2027-04-01')).toBe(true)
    expect(samePeriod('season', '2026-06-30', '2026-07-01')).toBe(false)
    expect(samePeriod('month', '2026-11-01', '2026-11-30')).toBe(true)
  })
})

describe('trust', () => {
  const today = '2026-11-29'
  it('verified this season against an official source is Verified', () => {
    expect(perkTrust(perk({ status: 'verified', verifiedOn: '2026-08-01', source: official }), today).state).toBe('verified')
  })
  it('verified in an earlier season needs re-verifying', () => {
    const t = perkTrust(perk({ status: 'verified', verifiedOn: '2026-06-30', source: official }), today)
    expect(t.state).toBe('reverify')
    expect(t.label).toContain('2026-27')
  })
  it('verified without an authorized source is never shown as Verified', () => {
    expect(perkTrust(perk({ status: 'verified', verifiedOn: '2026-11-01', source: { title: 'A coworker', authorized: false } }), today).state).toBe('unverified')
  })
  it('expired, past-season and not-current perks are outdated, whatever their status', () => {
    expect(perkTrust(perk({ status: 'verified', verifiedOn: '2026-11-01', source: official, expires: '2026-11-28' }), today).state).toBe('outdated')
    expect(perkTrust(perk({ status: 'verified', verifiedOn: '2026-11-01', source: official, season: '2025-26' }), today).state).toBe('outdated')
    expect(perkTrust(perk({ status: 'outdated' }), today).state).toBe('outdated')
  })
  it('flags a perk expiring within 30 days', () => {
    expect(perkTrust(perk({ expires: '2026-12-09' }), today).expiringIn).toBe(10)
    expect(perkTrust(perk({ expires: '2027-03-01' }), today).expiringIn).toBeUndefined()
  })
})

describe('usage', () => {
  it('counts only uses in the current limit period', () => {
    const p = perk({ limit: { count: 3, period: 'season' } })
    const uses = [
      { id: 'u-aaaa', on: '2026-11-01' },
      { id: 'u-bbbb', on: '2026-07-01' },
      { id: 'u-cccc', on: '2026-06-30' }, // last season
    ]
    expect(usageSummary(p, uses, '2026-11-29')).toMatchObject({ used: 2, limit: 3, remaining: 1, over: false })
  })
  it('never reports a negative remainder', () => {
    const p = perk({ limit: { count: 1, period: 'day' } })
    const s = usageSummary(p, [{ id: 'u-aaaa', on: '2026-11-29' }, { id: 'u-bbbb', on: '2026-11-29' }], '2026-11-29')
    expect(s.remaining).toBe(0)
    expect(s.over).toBe(true)
  })
})

describe('where and search', () => {
  it('a company-wide perk applies at every location; a resort filter matches names case-insensitively', () => {
    expect(availableAt(perk({ companyWide: true }), 'Some Resort')).toBe(true)
    expect(availableAt(perk({ locations: ['Some Resort'] }), 'some resort')).toBe(true)
    expect(availableAt(perk({ locations: ['Some Resort'] }), 'company')).toBe(false)
    expect(availableAt(perk({ locations: ['Other'] }), 'Some Resort')).toBe(false)
  })
  it('every word must match; the name ranks above the rest', () => {
    const a = perk({ title: 'Parking permit', redeem: ['Show your badge'] })
    const b = perk({ title: 'Badge replacement' })
    expect(perkScore(a, 'Transportation & Parking', 'parking badge')).toBeGreaterThan(0)
    expect(perkScore(a, '', 'parking lodging')).toBe(0)
    expect(perkScore(b, '', 'badge')).toBeGreaterThan(perkScore(a, '', 'badge'))
  })
})

describe('validation', () => {
  const today = '2026-11-29'
  it('Verified needs an authorized source, and stamps the date', () => {
    expect(() => validatePerk({ title: 'X', categoryId: 'pcat-retail', status: 'verified' }, today)).toThrow(/official source/)
    expect(() => validatePerk({ title: 'X', categoryId: 'pcat-retail', status: 'verified', source: { title: 'Note', authorized: false } }, today)).toThrow(/official source/)
    expect(validatePerk({ title: 'X', categoryId: 'pcat-retail', status: 'verified', source: official }, today).verifiedOn).toBe(today)
  })
  it('refuses links that could run script', () => {
    expect(() => validatePerk({ title: 'X', categoryId: 'pcat-retail', links: [{ label: 'x', url: 'javascript:alert(1)' }] }, today)).toThrow(/https/)
    expect(() => validatePerk({ title: 'X', categoryId: 'pcat-retail', source: { title: 'S', url: 'data:text/html,hi', authorized: true } }, today)).toThrow(/https/)
  })
  it('de-duplicates locations and checks the season and limit', () => {
    const v = validatePerk({ title: 'X', categoryId: 'pcat-retail', locations: ['A  Resort', 'a resort', 'B'], season: '2026-27', limit: { count: 2, period: 'season' } }, today)
    expect(v.locations).toEqual(['A Resort', 'B'])
    expect(() => validatePerk({ title: 'X', categoryId: 'pcat-retail', season: '2026-28' }, today)).toThrow(/Season/)
    expect(() => validatePerk({ title: 'X', categoryId: 'pcat-retail', limit: { count: 0, period: 'day' } }, today)).toThrow(/limit/)
  })
  it('a use cannot be logged in the future', () => {
    expect(() => validatePersonal({ perkId: 'prk-test0001', uses: [{ id: 'u-aaaa', on: '2026-12-05' }] }, today)).toThrow(/future/)
  })
})

/* ------------------------------------------------------------------ */
/* Access, through the real handler                                    */
/* ------------------------------------------------------------------ */
const EDIT = 'edit-key-for-perk-tests-0001'
const READ = 'read-key-for-perk-tests-0002'
const saved = { ...process.env }

beforeAll(async () => {
  ;(globalThis as any).__opsDevSql = await createDevSql('memory://')
  resetAuthCaches()
  await ensureReady()
})
beforeEach(() => {
  process.env.OPS_EDIT_KEY = EDIT
  process.env.OPS_READ_KEY = READ
  process.env.OPS_PRIVATE = '0' // even a public atlas keeps perks employee-only
  delete process.env.VERCEL_ENV
  delete process.env.VERCEL
})
afterEach(() => {
  process.env = { ...saved }
})

const req = (init: { method?: string; url?: string; key?: string; cookie?: string; body?: unknown } = {}): Req =>
  ({
    method: init.method || 'GET',
    url: init.url || '/api/perks',
    headers: { host: 'emo.test', 'x-ops-client': '1', ...(init.key ? { 'x-ops-key': init.key } : {}), ...(init.cookie ? { cookie: init.cookie } : {}) },
    body: init.body,
  }) as unknown as Req

async function call(fn: (req: Req, res: Res) => Promise<void>, init: Parameters<typeof req>[0] = {}) {
  let body = ''
  const headers: Record<string, string> = {}
  const r = { statusCode: 200, setHeader: (k: string, v: string) => (headers[k.toLowerCase()] = String(v)), end: (b?: string) => (body = b || '') }
  await fn(req(init), r as unknown as Res)
  return { status: r.statusCode, headers, json: JSON.parse(body || 'null') }
}

describe('access', () => {
  let id = ''

  it('nobody signed in gets nothing, even with the atlas public', async () => {
    const r = await call(perksApi)
    expect(r.status).toBe(401)
    expect(JSON.stringify(r.json)).not.toContain('pcat-')
    expect(r.headers['cache-control']).toMatch(/no-store/)
  })

  it('starts with the default categories and no perks', async () => {
    const r = await call(perksApi, { key: EDIT })
    expect(r.status).toBe(200)
    expect(r.json.categories.map((c: any) => c.title)).toEqual(DEFAULT_CATEGORIES.map((c) => c.title))
    expect(r.json.perks).toEqual([])
  })

  it('the owner creates a perk; a reader can read it but not write', async () => {
    const created = await call(perksApi, { method: 'POST', key: EDIT, body: { record: { kind: 'perk', title: 'Test perk', categoryId: 'pcat-retail', companyWide: true } } })
    expect(created.status).toBe(200)
    id = created.json.record.id
    expect(id).toMatch(/^prk-/)

    const asReader = await call(perksApi, { key: READ })
    expect(asReader.status).toBe(200)
    expect(asReader.json.perks.map((p: any) => p.id)).toEqual([id])
    expect(asReader.json.owner).toBe(false)

    const readCookie = readCookieHeader(false, 'read').split(';')[0]
    expect((await call(perksApi, { cookie: readCookie })).status).toBe(200)
    expect((await call(perksApi, { method: 'POST', key: READ, body: { record: { kind: 'perk', title: 'Nope', categoryId: 'pcat-retail' } } })).status).toBe(401)
    expect((await call(perksApi, { method: 'POST', cookie: readCookie, body: { personal: { perkId: id, favorite: true } } })).status).toBe(401)
  })

  it('favorites, notes and usage are returned to the owner only', async () => {
    const p = await call(perksApi, { method: 'POST', key: EDIT, body: { personal: { perkId: id, favorite: true, notes: 'my private note', uses: [{ id: 'u-aaaa', on: '2026-11-01' }] } } })
    expect(p.status).toBe(200)
    const owner = await call(perksApi, { key: EDIT })
    expect(owner.json.personal).toEqual([expect.objectContaining({ perkId: id, favorite: true, notes: 'my private note' })])
    const reader = await call(perksApi, { key: READ })
    expect(reader.json.personal).toBeUndefined()
    expect(JSON.stringify(reader.json)).not.toContain('my private note')
    expect((await call(perksApi, { key: READ, url: `/api/perks?history=${id}` })).status).toBe(401)
  })

  it('perks never ride along with the atlas content', async () => {
    const c = await call(contentApi, { key: READ, url: '/api/content' })
    expect(c.status).toBe(200)
    expect(JSON.stringify(c.json)).not.toContain('Test perk')
  })

  it('archived perks leave the reader’s list; the owner keeps them, with history', async () => {
    const cur = (await call(perksApi, { key: EDIT })).json.perks.find((p: any) => p.id === id)
    const a = await call(perksApi, { method: 'POST', key: EDIT, body: { record: { ...cur, archived: true }, baseUpdatedAt: cur.updatedAt, note: 'Archived' } })
    expect(a.json.record.archivedAt).toBeTruthy()
    expect((await call(perksApi, { key: READ })).json.perks).toEqual([])
    expect((await call(perksApi, { key: EDIT })).json.perks.map((p: any) => p.id)).toEqual([id])
    const h = await call(perksApi, { key: EDIT, url: `/api/perks?history=${id}` })
    expect(h.json.history.map((x: any) => x.action)).toEqual(['archive', 'create'])
  })

  it('refuses a stale save instead of overwriting', async () => {
    const cur = (await call(perksApi, { key: EDIT })).json.perks.find((p: any) => p.id === id)
    const r = await call(perksApi, { method: 'POST', key: EDIT, body: { record: { ...cur, title: 'Late' }, baseUpdatedAt: '2000-01-01T00:00:00.000Z' } })
    expect(r.status).toBe(409)
  })

  it('a renamed or archived default category is never brought back', async () => {
    const cats = (await call(perksApi, { key: EDIT })).json.categories
    const lodging = cats.find((c: any) => c.id === 'pcat-lodging')
    await call(perksApi, { method: 'POST', key: EDIT, body: { record: { ...lodging, archived: true }, baseUpdatedAt: lodging.updatedAt } })
    resetAuthCaches()
    const again = (await call(perksApi, { key: EDIT })).json.categories
    expect(again.find((c: any) => c.id === 'pcat-lodging').archived).toBe(true)
    expect(again).toHaveLength(DEFAULT_CATEGORIES.length)
  })

  it('a perk must point at a real category', async () => {
    const r = await call(perksApi, { method: 'POST', key: EDIT, body: { record: { kind: 'perk', title: 'X', categoryId: 'pcat-nowhere' } } })
    expect(r.status).toBe(400)
  })
})
