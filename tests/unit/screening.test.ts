/**
 * JR Trades equipment screening: the signal never says more than the verified
 * reference does, a missing record is never a rejection, imports never mark
 * anything by omission, the checklist only allows outcomes the answers support,
 * and the reference and its photos are the owner's alone.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  assessScreening,
  bindingSignal,
  commonRejects,
  emptyScreening,
  mergeListImport,
  parseBindingList,
  parseSeason,
  reviveScreening,
  seasonFor,
  validateBinding,
  validateBoot,
  type BindingRecord,
  type BindingSeason,
  type BootReference,
  type Screening,
} from '../../shared/screening'
import { ensureReady, listImages, readCookieHeader, readImage, resetAuthCaches, type Req, type Res } from '../../server/core'
import { createDevSql } from '../../server/dev-sql'
import screeningApi from '../../api/screening'
import imagesApi from '../../api/images'
import contentApi from '../../api/content'

const S = '2026-27'
const AUTH = { title: 'Maker 2026-27 indemnified list', authorized: true }
const POLICY = { title: 'JR Trades program policy', authorized: true }
const season = (e: Partial<BindingSeason>): BindingSeason => ({ season: S, indemnification: 'unknown', eligibility: 'unknown', ...e })
const binding = (id: string, seasons: BindingSeason[], extra: Partial<BindingRecord> = {}): BindingRecord => ({
  id,
  kind: 'binding',
  manufacturer: 'Maker',
  model: id,
  aliases: [],
  photos: [],
  commonReject: false,
  seasons,
  ...extra,
})

describe('seasons', () => {
  it('roll over on 1 July', () => {
    expect(seasonFor(new Date(2026, 10, 28))).toBe('2026-27')
    expect(seasonFor(new Date(2027, 5, 30))).toBe('2026-27')
    expect(seasonFor(new Date(2027, 6, 1))).toBe('2027-28')
    expect(seasonFor(new Date(2099, 7, 1))).toBe('2099-00')
  })
  it('parse the ways people write them', () => {
    for (const s of ['2026-27', '2026-2027', '2026/27', '26-27', '2026–27']) expect(parseSeason(s), s).toBe('2026-27')
    for (const s of ['2026-28', '2026', 'abc', '26']) expect(parseSeason(s), s).toBeNull()
  })
})

describe('the signal', () => {
  it('GREEN only when confirmed indemnified this season — and still says inspect', () => {
    const s = bindingSignal(binding('a', [season({ indemnification: 'indemnified', source: AUTH, verifiedOn: '2026-11-01' })]), S)
    expect(s.signal).toBe('green')
    expect(s.detail).toMatch(/Continue the required equipment inspection/)
    expect(s.detail).toMatch(/does not mean a binding is safe/)
  })

  it('RED for confirmed non-indemnified, or ineligible under a confirmed policy', () => {
    expect(bindingSignal(binding('a', [season({ indemnification: 'not-indemnified', source: AUTH, verifiedOn: '2026-11-01' })]), S).signal).toBe('red')
    const inel = bindingSignal(binding('a', [season({ indemnification: 'indemnified', eligibility: 'ineligible', rejectionReason: 'Excluded model', source: AUTH, policySource: POLICY, verifiedOn: '2026-11-01' })]), S)
    expect(inel).toMatchObject({ signal: 'red', detail: 'Excluded model' })
  })

  it('AMBER for anything not confirmed: no source, unauthorized source, no date, unknown, review, unverified policy', () => {
    const amber = [
      season({ indemnification: 'not-indemnified' }), // no source
      season({ indemnification: 'not-indemnified', source: { ...AUTH, authorized: false }, verifiedOn: '2026-11-01' }),
      season({ indemnification: 'not-indemnified', source: AUTH }), // no verified date
      season({ indemnification: 'indemnified', source: { ...AUTH, authorized: false }, verifiedOn: '2026-11-01' }),
      season({ indemnification: 'unknown', source: AUTH, verifiedOn: '2026-11-01' }),
      season({ indemnification: 'indemnified', eligibility: 'review', source: AUTH, verifiedOn: '2026-11-01' }),
      season({ indemnification: 'indemnified', eligibility: 'ineligible', rejectionReason: 'x', source: AUTH, verifiedOn: '2026-11-01' }), // policy not confirmed
    ]
    for (const e of amber) expect(bindingSignal(binding('a', [e]), S).signal, JSON.stringify(e)).toBe('amber')
  })

  it('a record from an earlier season is flagged outdated, never carried forward', () => {
    const s = bindingSignal(binding('a', [season({ season: '2024-25', indemnification: 'indemnified', source: AUTH, verifiedOn: '2024-11-01' })]), S)
    expect(s).toMatchObject({ signal: 'amber', headline: 'Outdated record' })
    expect(s.outdated?.season).toBe('2024-25')
    // A past RED does not stay red either.
    expect(bindingSignal(binding('a', [season({ season: '2025-26', indemnification: 'not-indemnified', source: AUTH, verifiedOn: '2025-11-01' })]), S).signal).toBe('amber')
  })

  it('common rejects show only bindings marked and confirmed RED this season', () => {
    const red = season({ indemnification: 'not-indemnified', source: AUTH, verifiedOn: '2026-11-01' })
    const list = [binding('a', [red], { commonReject: true }), binding('b', [red]), binding('c', [season({ indemnification: 'not-indemnified' })], { commonReject: true })]
    expect(commonRejects(list, S).map((b) => b.id)).toEqual(['a'])
  })
})

describe('validation', () => {
  const today = '2026-11-28'
  it('keeps indemnification and eligibility separate and requires a reason to reject', () => {
    expect(() => validateBinding({ manufacturer: 'M', model: 'X', seasons: [{ season: S, indemnification: 'indemnified', eligibility: 'ineligible' }] }, today)).toThrow(/rejection reason/)
    expect(() => validateBinding({ manufacturer: 'M', model: 'X', seasons: [{ season: S, indemnification: 'yes', eligibility: 'eligible' }] }, today)).toThrow()
    expect(() => validateBinding({ manufacturer: 'M', model: 'X', seasons: [season({}), season({})] }, today)).toThrow(/twice/)
    expect(() => validateBinding({ manufacturer: 'M', model: 'X', seasons: [season({ verifiedOn: '2027-01-01' })] }, today)).toThrow(/future/)
  })
  it('rejects non-https source links and bad photo ids', () => {
    expect(() => validateBinding({ manufacturer: 'M', model: 'X', seasons: [season({ source: { title: 't', url: 'javascript:alert(1)' } as any })] }, today)).toThrow(/https/)
    expect(() => validateBoot({ topic: 'toe-lug', condition: 'acceptable', title: 't', photos: [{ id: '../x' }] }, today)).toThrow(/photo/)
  })
})

describe('manufacturer list import', () => {
  it('reads a CSV with aliases and status, or one model per line', () => {
    const csv = parseBindingList('manufacturer,model,aliases,status\nMaker,Alpha 10,A10;Alpha Ten,indemnified\nMaker,Beta,,not indemnified\n,NoMaker,,\n', { listStatus: 'indemnified' })
    expect(csv.mode).toBe('csv')
    expect(csv.rows[0].row).toEqual({ manufacturer: 'Maker', model: 'Alpha 10', aliases: ['A10', 'Alpha Ten'], indemnification: 'indemnified' })
    expect(csv.rows[1].row?.indemnification).toBe('not-indemnified')
    expect(csv.rows[2].error).toMatch(/manufacturer/)
    const lines = parseBindingList('• Alpha 10\n\n- Gamma 4\n', { manufacturer: 'Maker', listStatus: 'indemnified' })
    expect(lines.rows.map((r) => r.row?.model)).toEqual(['Alpha 10', 'Gamma 4'])
  })

  it('updates only the imported season, matches aliases, and never touches unlisted bindings', () => {
    const existing = [
      binding('bnd-aaaaaaaa', [season({ season: '2025-26', indemnification: 'indemnified' }), season({ eligibility: 'ineligible', rejectionReason: 'Policy', policySource: POLICY })], { model: 'Alpha 10', aliases: ['A10'], notes: 'keep' }),
      binding('bnd-bbbbbbbb', [season({ indemnification: 'indemnified' })], { model: 'Unlisted' }),
    ]
    const out = mergeListImport(existing, {
      season: S,
      listStatus: 'indemnified',
      source: AUTH,
      verifiedOn: '2026-11-20',
      rows: [
        { manufacturer: 'maker', model: 'a10', aliases: [], indemnification: 'indemnified' },
        { manufacturer: 'Maker', model: 'New One', aliases: [], indemnification: 'indemnified' },
        { manufacturer: 'Maker', model: 'new-one', aliases: ['N1'], indemnification: 'indemnified' },
      ],
    })
    expect(out.added).toBe(1)
    expect(out.updated).toBe(1)
    expect(out.changed).toHaveLength(2)
    const alpha = out.changed.find((b) => b.id === 'bnd-aaaaaaaa')!
    const cur = alpha.seasons.find((s) => s.season === S)!
    expect(cur).toMatchObject({ indemnification: 'indemnified', eligibility: 'ineligible', rejectionReason: 'Policy', verifiedOn: '2026-11-20' })
    expect(alpha.seasons.find((s) => s.season === '2025-26')).toBeTruthy()
    expect(alpha.notes).toBe('keep')
    expect(out.changed.some((b) => b.id === 'bnd-bbbbbbbb')).toBe(false)
    expect(out.changed.find((b) => !b.id)!.aliases).toContain('N1')
    expect(existing[0].seasons.find((s) => s.season === S)!.verifiedOn).toBeUndefined() // inputs untouched
  })
})

describe('the screening checklist', () => {
  const green = binding('g', [season({ indemnification: 'indemnified', source: AUTH, verifiedOn: '2026-11-01' })])
  const red = binding('r', [season({ indemnification: 'not-indemnified', source: AUTH, verifiedOn: '2026-11-01' })])
  const amber = binding('a', [season({ indemnification: 'indemnified' })])
  const verifiedReject: BootReference = { id: 'bcr-aaaaaaaa', kind: 'boot', topic: 'toe-lug', condition: 'unacceptable', title: 't', photos: [], source: AUTH, verifiedOn: '2026-11-01' }
  const allOk = (b: Screening['binding']): Screening => ({ ...emptyScreening(), binding: b, checks: Object.fromEntries(['toe-lug', 'heel-lug', 'sole-deformation', 'sole-components', 'shell', 'sole-standard', 'other'].map((t) => [t, 'ok'])) })
  const run = (s: Screening, boots: BootReference[] = []) => assessScreening(s, [green, red, amber], boots, S)

  it('Continue only when the binding is green (or absent) and every check is answered clear', () => {
    expect(run(allOk({ kind: 'record', id: 'g', label: '' })).allowed).toEqual({ continue: true, hold: true, ineligible: false })
    expect(run(allOk({ kind: 'none' })).suggested).toBe('continue')
    expect(run({ ...emptyScreening(), binding: { kind: 'record', id: 'g', label: '' } }).allowed.continue).toBe(false)
  })

  it('a binding that isn’t found is a hold, never a rejection', () => {
    const a = run(allOk({ kind: 'not-found', query: 'xyz' }))
    expect(a.allowed).toEqual({ continue: false, hold: true, ineligible: false })
    expect(a.suggested).toBe('hold')
  })

  it('Ineligible needs a verified basis', () => {
    expect(run(allOk({ kind: 'record', id: 'r', label: '' }))).toMatchObject({ suggested: 'ineligible', allowed: { ineligible: true, continue: false } })
    expect(run(allOk({ kind: 'record', id: 'a', label: '' })).allowed.ineligible).toBe(false)
    const fail = { ...allOk({ kind: 'none' }), checks: { ...allOk({ kind: 'none' }).checks, 'toe-lug': 'fail' as const } }
    expect(run(fail).allowed.ineligible).toBe(false) // no verified criterion
    expect(run(fail, [{ ...verifiedReject, source: { ...AUTH, authorized: false } }]).allowed.ineligible).toBe(false)
    expect(run(fail, [verifiedReject]).allowed.ineligible).toBe(true)
  })

  it('revives only well-formed screenings from device storage', () => {
    expect(reviveScreening({ v: 1, id: 'x', startedAt: 'now', checks: { 'toe-lug': 'ok', bogus: 'ok', shell: 'maybe' }, outcome: { value: 'approve' } })).toEqual({
      v: 1,
      id: 'x',
      startedAt: 'now',
      binding: undefined,
      checks: { 'toe-lug': 'ok' },
      outcome: undefined,
    })
    expect(reviveScreening({ v: 2 })).toBeNull()
  })
})

/* ------------------------------------------------------------------ */
/* Server                                                             */
/* ------------------------------------------------------------------ */
const EDIT = 'edit-key-for-screening-tests-01'
const READ = 'read-key-for-screening-tests-02'
const saved = { ...process.env }

beforeAll(async () => {
  ;(globalThis as any).__opsDevSql = await createDevSql('memory://')
  resetAuthCaches()
  await ensureReady()
})
beforeEach(() => {
  process.env.OPS_EDIT_KEY = EDIT
  process.env.OPS_READ_KEY = READ
  delete process.env.OPS_PRIVATE
  delete process.env.VERCEL_ENV
})
afterEach(() => {
  process.env = { ...saved }
})

const req = (init: { method?: string; url?: string; key?: string; cookie?: string; body?: unknown } = {}): Req =>
  ({
    method: init.method || 'GET',
    url: init.url || '/',
    headers: { host: 'emo.test', ...(init.key ? { 'x-ops-key': init.key } : {}), ...(init.cookie ? { cookie: init.cookie } : {}) },
    body: init.body,
  }) as unknown as Req
function res() {
  const headers: Record<string, string> = {}
  let body: any = ''
  const r = { statusCode: 200, setHeader: (k: string, v: string) => (headers[k.toLowerCase()] = String(v)), end: (b?: any) => (body = b ?? '') }
  return { r: r as unknown as Res, get status() { return r.statusCode }, headers, json: () => JSON.parse(body || 'null'), get raw() { return body } }
}
const call = async (h: (q: Req, s: Res) => Promise<void>, init: Parameters<typeof req>[0]) => {
  const out = res()
  await h(req(init), out.r)
  return out
}
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

describe('screening access', () => {
  it('is refused to anyone but the owner — even when the atlas is public', async () => {
    for (const priv of ['1', '0']) {
      process.env.OPS_PRIVATE = priv
      for (const who of [{}, { key: READ }, { cookie: readCookieHeader(false, 'read').split(';')[0] }, { key: 'wrong' }]) {
        for (const url of ['/api/screening', '/api/screening?photo=img-0123456789abcdef0123', '/api/screening?history=bnd-abcdefgh']) {
          const out = await call(screeningApi, { url, ...who })
          expect(out.status, `${priv} ${url} ${JSON.stringify(who)}`).toBe(401)
        }
      }
    }
  })

  it('every write needs the owner', async () => {
    for (const body of [{ record: { kind: 'binding' } }, { import: {} }, { photo: { dataUrl: PNG } }, { settings: {} }]) {
      expect((await call(screeningApi, { method: 'POST', url: '/api/screening', key: READ, body })).status).toBe(401)
      expect((await call(screeningApi, { method: 'POST', url: '/api/screening', body })).status).toBe(401)
    }
    expect((await call(screeningApi, { method: 'DELETE', url: '/api/screening?id=bnd-abcdefgh', key: READ })).status).toBe(401)
  })

  it('photos stay out of the atlas library and /api/images, and are served only to the owner', async () => {
    const up = await call(screeningApi, { method: 'POST', url: '/api/screening', key: EDIT, body: { photo: { dataUrl: PNG, width: 1, height: 1 } } })
    expect(up.status).toBe(200)
    const id = up.json().photo.id
    expect((await listImages()).some((i) => i.id === id)).toBe(false)
    expect(await readImage(id)).toBeNull()
    expect((await call(imagesApi, { url: `/api/images?id=${id}`, key: READ })).status).toBe(404)
    const content = await call(contentApi, { url: '/api/content', key: READ })
    expect(JSON.stringify(content.json())).not.toContain(id)
    const own = await call(screeningApi, { url: `/api/screening?photo=${id}`, key: EDIT })
    expect(own.status).toBe(200)
    expect(own.headers['content-type']).toBe('image/png')
    expect(own.headers['cache-control']).toMatch(/^private/)
  })

  it('the owner saves, imports, and deletes — with history and conflict detection', async () => {
    const add = await call(screeningApi, {
      method: 'POST',
      url: '/api/screening',
      key: EDIT,
      body: { record: { kind: 'binding', manufacturer: 'Maker', model: 'Alpha 10', aliases: ['A10'], seasons: [season({ indemnification: 'indemnified' })] } },
    })
    expect(add.status).toBe(200)
    const b = add.json().record as BindingRecord
    expect(b.id).toMatch(/^bnd-[a-z0-9]{6,}$/)

    const clash = await call(screeningApi, { method: 'POST', url: '/api/screening', key: EDIT, body: { record: { kind: 'binding', manufacturer: 'maker', model: 'A10', seasons: [] } } })
    expect(clash.status).toBe(409)

    const stale = await call(screeningApi, { method: 'POST', url: '/api/screening', key: EDIT, body: { record: { ...b, notes: 'x' }, baseUpdatedAt: '2000-01-01T00:00:00.000Z' } })
    expect(stale.status).toBe(409)

    const imp = await call(screeningApi, {
      method: 'POST',
      url: '/api/screening',
      key: EDIT,
      body: { import: { season: S, listStatus: 'indemnified', source: AUTH, verifiedOn: '2026-11-20', rows: [{ manufacturer: 'Maker', model: 'A10', aliases: [], indemnification: 'indemnified' }, { manufacturer: 'Maker', model: 'Zeta', aliases: [], indemnification: 'indemnified' }] } },
    })
    expect(imp.json()).toEqual({ added: 1, updated: 1 })
    const list = (await call(screeningApi, { url: '/api/screening', key: EDIT })).json()
    expect(list.bindings).toHaveLength(2)
    const alpha = list.bindings.find((x: BindingRecord) => x.id === b.id)
    expect(bindingSignal(alpha, S).signal).toBe('green')

    const hist = (await call(screeningApi, { url: `/api/screening?history=${b.id}`, key: EDIT })).json().history
    expect(hist.map((h: any) => h.action)).toEqual(['import', 'create'])

    const badImport = await call(screeningApi, { method: 'POST', url: '/api/screening', key: EDIT, body: { import: { season: S, listStatus: 'indemnified', verifiedOn: '2026-11-20', rows: [{ manufacturer: 'M', model: 'x', indemnification: 'indemnified' }] } } })
    expect(badImport.status).toBe(400) // no source

    expect((await call(screeningApi, { method: 'DELETE', url: `/api/screening?id=${b.id}`, key: EDIT })).status).toBe(200)
    expect((await call(screeningApi, { url: '/api/screening', key: EDIT })).json().bindings).toHaveLength(1)
  })

  it('stores the reference season setting', async () => {
    const r = await call(screeningApi, { method: 'POST', url: '/api/screening', key: EDIT, body: { settings: { season: '2027-28' } } })
    expect(r.json().settings).toEqual({ season: '2027-28' })
    expect((await call(screeningApi, { method: 'POST', url: '/api/screening', key: EDIT, body: { settings: { season: '2027' } } })).status).toBe(400)
  })
})
