/**
 * JR Trades Toolkit: quote arithmetic, the trade-in policy (and what it must
 * never assume), CSV import, and access to the catalog.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_POLICY,
  defaultLineName,
  emptyQuote,
  lineFlags,
  money,
  packageTotals,
  parseCsv,
  parseMoney,
  productKey,
  productsFromCsv,
  productsToCsv,
  reviveQuote,
  tradeCredit,
  validatePolicy,
  validateProduct,
  type QuotePackage,
  type TradeIn,
} from '../../shared/toolkit'
import { ensureReady, getPolicy, importProducts, listProducts, readCookieHeader, resetAuthCaches, type Req, type Res } from '../../server/core'
import { createDevSql } from '../../server/dev-sql'
import productsApi from '../../api/products'
import policyApi from '../../api/trade-policy'

const P = DEFAULT_POLICY
const line = (name: string, priceCents: number, extra = {}) => ({ id: name, name, category: 'Skis', condition: 'new' as const, priceCents, ...extra })
const trade = (t: Partial<TradeIn>): TradeIn => ({ id: 't', category: 'Skis', origin: 'new-from-us', ...t })

describe('money', () => {
  it('parses what people type into a price box', () => {
    expect(parseMoney('195')).toBe(19500)
    expect(parseMoney('$195.00')).toBe(19500)
    expect(parseMoney('1,234.5')).toBe(123450)
    expect(parseMoney('.5')).toBe(50)
    expect(parseMoney('49.99')).toBe(4999)
    for (const bad of ['', ' ', '.', 'abc', '-5', '1.234', '12a', '1e5', '999999999']) expect(parseMoney(bad), bad).toBeNull()
  })

  it('formats with a true minus sign for credits', () => {
    expect(money(16500)).toBe('$165.00')
    expect(money(-3000)).toBe('−$30.00')
    expect(money(123456789)).toBe('$1,234,567.89')
  })
})

describe('the example quote', () => {
  // Used ski boots $50 + Salomon QST skis $195; boot trade-in −$30, ski trade-in −$50.
  const pkg: QuotePackage = { id: 'a', name: 'A', lines: [line('Used ski boots', 5000, { condition: 'used' }), line('Salomon QST skis', 19500)] }
  const trades = [trade({ id: 'b', category: 'Ski boots', age: 'y1-2', originalCents: 6000 }), trade({ id: 's', age: 'y1-2', originalCents: 10000 })]

  it('calculates the subtotal, credits and estimated total', () => {
    expect(trades.map((t) => tradeCredit(t, P).cents)).toEqual([3000, 5000])
    expect(packageTotals(pkg, trades, P)).toMatchObject({ subtotal: 24500, credits: 8000, total: 16500, unresolved: 0, creditsExceed: false })
  })

  it('gives the same totals from verified (manual) credits', () => {
    const manual = [trade({ id: 'b', origin: 'unsure', manualCents: 3000 }), trade({ id: 's', origin: 'unsure', manualCents: 5000 })]
    expect(packageTotals(pkg, manual, P).total).toBe(16500)
  })
})

describe('trade-in policy', () => {
  it('years 1–2: 50% of the original price; year 3: 40%', () => {
    expect(tradeCredit(trade({ age: 'y1-2', originalCents: 19999 }), P)).toMatchObject({ cents: 10000, kind: 'policy' })
    expect(tradeCredit(trade({ age: 'y3', originalCents: 20000 }), P)).toMatchObject({ cents: 8000, kind: 'policy', basis: '40% of $200.00 · Year 3' })
  })

  it('used purchases from us earn the same tiers (public Junior Trade page), unless the owner turns that off', () => {
    expect(tradeCredit(trade({ origin: 'used-from-us', age: 'y1-2', originalCents: 16499 }), P)).toMatchObject({ cents: 8250, kind: 'policy' })
    const off = { ...P, includesUsed: false }
    expect(tradeCredit(trade({ origin: 'used-from-us', age: 'y1-2', originalCents: 16499 }), off)).toMatchObject({ cents: null, kind: 'unresolved' })
    // A policy saved before the field existed follows the public page.
    const { includesUsed: _, ...legacy } = P
    expect(tradeCredit(trade({ origin: 'used-from-us', age: 'y3', originalCents: 10000 }), legacy)).toMatchObject({ cents: 4000 })
    expect(validatePolicy({ tiers: P.tiers }).includesUsed).toBe(true)
    expect(validatePolicy({ tiers: P.tiers, includesUsed: false }).includesUsed).toBe(false)
  })

  it('never assumes eligibility for other-store, older or unknown equipment', () => {
    for (const t of [
      trade({ origin: 'elsewhere', age: 'y1-2', originalCents: 10000 }),
      trade({ origin: 'unsure', age: 'y1-2', originalCents: 10000 }),
      trade({ age: 'older', originalCents: 10000 }),
      trade({ age: 'unsure', originalCents: 10000 }),
      trade({ age: 'y1-2' }), // no original price
      trade({ age: 'y1-2', originalCents: 0 }),
    ]) {
      const r = tradeCredit(t, P)
      expect(r.cents, JSON.stringify(t)).toBeNull()
      expect(r.kind).toBe('unresolved')
      expect(r.flags[0].level).toBe('warn')
    }
  })

  it('unresolved credits are left out of the total and counted', () => {
    const pkg: QuotePackage = { id: 'a', name: 'A', lines: [line('Skis', 20000)] }
    expect(packageTotals(pkg, [trade({ origin: 'elsewhere', originalCents: 10000 })], P)).toMatchObject({ credits: 0, total: 20000, unresolved: 1 })
  })

  it('flags unusual verified credits', () => {
    const over = tradeCredit(trade({ origin: 'unsure', originalCents: 10000, manualCents: 6000 }), P)
    expect(over.kind).toBe('manual')
    expect(over.flags.some((f) => f.level === 'warn' && /best rate/.test(f.text))).toBe(true)
    const aboveOriginal = tradeCredit(trade({ originalCents: 10000, manualCents: 12000 }), P)
    expect(aboveOriginal.flags.some((f) => /more than the original price/.test(f.text))).toBe(true)
    const noOriginal = tradeCredit(trade({ origin: 'elsewhere', manualCents: 4000 }), P)
    expect(noOriginal.flags).toEqual([{ level: 'info', text: expect.stringMatching(/No original price/) }])
    const differs = tradeCredit(trade({ age: 'y1-2', originalCents: 10000, manualCents: 4000 }), P)
    expect(differs.flags.some((f) => /Policy would give \$50\.00/.test(f.text))).toBe(true)
    expect(tradeCredit(trade({ origin: 'unsure', originalCents: 10000, manualCents: 5000 }), P).flags).toEqual([])
  })

  it('credits beyond the equipment total are flagged, not turned into a negative total', () => {
    const pkg: QuotePackage = { id: 'a', name: 'A', lines: [line('Used poles', 1000)] }
    const t = packageTotals(pkg, [trade({ age: 'y1-2', originalCents: 10000 })], P)
    expect(t).toMatchObject({ subtotal: 1000, credits: 5000, appliedCredits: 1000, total: 0, creditsExceed: true })
  })

  it('stays configurable', () => {
    const custom = validatePolicy({ tiers: [{ label: 'Year 1', percent: 60 }, { label: 'Years 2–3', percent: 45 }, { label: 'Year 4', percent: 25.5 }] })
    expect(custom.tiers.map((t) => t.id)).toEqual(['t1', 't2', 't3'])
    expect(tradeCredit(trade({ age: 't3', originalCents: 10000 }), custom).cents).toBe(2550)
    expect(() => validatePolicy({ tiers: [] })).toThrow(/between 1 and 6/)
    expect(() => validatePolicy({ tiers: [{ label: 'x', percent: 120 }] })).toThrow(/between 0 and 100/)
    expect(() => validatePolicy({ tiers: [{ label: '', percent: 10 }] })).toThrow(/label/)
    // Reserved age values can't collide with a tier id.
    expect(validatePolicy({ tiers: [{ id: 'older', label: 'a', percent: 1 }] }).tiers[0].id).not.toBe('older')
  })
})

describe('quote lines', () => {
  it('names a hand-entered line from its category and condition', () => {
    expect(defaultLineName('Ski boots', 'used')).toBe('Used ski boots')
    expect(defaultLineName('Other', 'new')).toBe('New equipment')
  })
  it('flags a missing price and a stale catalog price', () => {
    expect(lineFlags(line('x', 0), '2026-11-28')[0].text).toMatch(/No price/)
    expect(lineFlags(line('x', 100, { verifiedOn: '2026-10-01' }), '2026-11-28')[0].text).toMatch(/58 days ago/)
    expect(lineFlags(line('x', 100, { verifiedOn: '2026-11-20' }), '2026-11-28')).toEqual([])
  })
  it('restores a saved quote and drops anything malformed', () => {
    const q = emptyQuote()
    q.packages[0].lines.push(line('ok', 100), { ...line('bad', -5) })
    q.tradeIns.push(trade({ manualCents: 1.5 }))
    const back = reviveQuote(JSON.parse(JSON.stringify(q)))!
    expect(back.packages[0].lines.map((l) => l.name)).toEqual(['ok'])
    expect(back.tradeIns).toEqual([])
    expect(reviveQuote({ v: 2 })).toBeNull()
    expect(reviveQuote('nope')).toBeNull()
  })
})

describe('catalog CSV', () => {
  const today = '2026-11-28'
  it('parses quotes, doubled quotes, CRLF and a BOM', () => {
    expect(parseCsv('﻿a,"b, c","say ""hi"""\r\n1,2,3\n\n')).toEqual([
      ['a', 'b, c', 'say "hi"'],
      ['1', '2', '3'],
    ])
  })

  it('reads common spreadsheet headers and reports bad rows without dropping good ones', () => {
    const csv = [
      'Brand,Model,Category,Item #,New/Used,Size,Price,Last Verified',
      'Salomon,QST Jr,Skis,S123,New,130,$249.99,11/02/2026',
      'Rossignol,Comp J,Ski boots,,used,22.5,60,',
      'K2,,Skis,,new,,abc,',
      'Atomic,Redster,Skis,,refurb,,100,',
      'Head,Joy,Skis,,new,,100,2027-01-01',
    ].join('\n')
    const { rows, missing } = productsFromCsv(csv, today)
    expect(missing).toEqual([])
    expect(rows[0].product).toMatchObject({ brand: 'Salomon', sku: 'S123', condition: 'new', size: '130', priceCents: 24999, lastVerified: '2026-11-02' })
    expect(rows[1].product).toMatchObject({ condition: 'used', priceCents: 6000, lastVerified: today })
    expect(rows[2].error).toMatch(/isn’t an amount/)
    expect(rows[3].error).toMatch(/new or used/)
    expect(rows[4].error).toMatch(/future/)
  })

  it('says which columns are missing', () => {
    expect(productsFromCsv('brand,model\nA,B', today).missing).toEqual(['category', 'condition', 'price'])
  })

  it('round-trips an export', () => {
    const p = { id: 'prd-abcdef12', brand: 'Völkl', model: 'Flair, "Jr"', category: 'Skis', condition: 'new' as const, priceCents: 19500, lastVerified: today }
    const back = productsFromCsv(productsToCsv([p]), today).rows[0].product
    expect(back).toMatchObject({ brand: 'Völkl', model: 'Flair, "Jr"', priceCents: 19500 })
  })

  it('matches re-imports by SKU, or by brand and model, with condition and size', () => {
    const a = { brand: 'Salomon', model: 'QST', condition: 'new' as const, size: '130' }
    expect(productKey({ ...a, sku: 'X1' })).toBe(productKey({ ...a, brand: 'other', sku: 'x1' }))
    expect(productKey(a)).toBe(productKey({ ...a, brand: ' salomon ', model: 'QST' }))
    expect(productKey(a)).not.toBe(productKey({ ...a, condition: 'used' }))
    expect(productKey(a)).not.toBe(productKey({ ...a, size: '140' }))
  })

  it('validates a product', () => {
    expect(() => validateProduct({ category: 'Skis', condition: 'new', priceCents: 1 }, today)).toThrow(/brand or a model/)
    expect(() => validateProduct({ brand: 'a', condition: 'new', priceCents: 1 }, today)).toThrow(/category/)
    expect(() => validateProduct({ brand: 'a', category: 'Skis', condition: 'new', priceCents: 1.5 }, today)).toThrow(/Price/)
    expect(() => validateProduct({ brand: 'a', category: 'Skis', condition: 'new', priceCents: 1, lastVerified: '2026-02-30' }, today)).toThrow(/date/)
  })
})

/* ------------------------------------------------------------------ */
/* Server: the catalog is owner-only; the policy is readable           */
/* ------------------------------------------------------------------ */
const EDIT = 'edit-key-for-toolkit-tests-01'
const READ = 'read-key-for-toolkit-tests-02'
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
  let body = ''
  const r = { statusCode: 200, setHeader: (k: string, v: string) => (headers[k.toLowerCase()] = String(v)), end: (b?: string) => (body = b || '') }
  return { r: r as unknown as Res, get status() { return r.statusCode }, headers, json: () => JSON.parse(body || 'null') }
}
const call = async (h: (q: Req, s: Res) => Promise<void>, init: Parameters<typeof req>[0]) => {
  const out = res()
  await h(req(init), out.r)
  return out
}

describe('catalog access', () => {
  it('is refused to anyone but the owner — even when the atlas itself is public', async () => {
    for (const priv of ['1', '0']) {
      process.env.OPS_PRIVATE = priv
      for (const who of [{}, { key: READ }, { cookie: readCookieHeader(false, 'read').split(';')[0] }, { key: 'wrong' }]) {
        const out = await call(productsApi, { url: '/api/products', ...who })
        expect(out.status, `${priv} ${JSON.stringify(who)}`).toBe(401)
        expect(out.headers['cache-control']).toMatch(/no-store/)
      }
    }
  })

  it('every write needs the owner', async () => {
    for (const [method, url, body] of [
      ['POST', '/api/products', { product: {} }],
      ['POST', '/api/products', { import: [] }],
      ['DELETE', '/api/products?id=prd-abcdef12', undefined],
      ['POST', '/api/trade-policy', { reset: true }],
    ] as const) {
      const h = url.includes('policy') ? policyApi : productsApi
      expect((await call(h, { method, url, body, key: READ })).status, `${method} ${url}`).toBe(401)
      expect((await call(h, { method, url, body })).status).toBe(401)
    }
  })

  it('the owner adds, finds, imports (upserting) and deletes products', async () => {
    const add = await call(productsApi, { method: 'POST', url: '/api/products', key: EDIT, body: { product: { brand: 'Salomon', model: 'QST Jr', category: 'Skis', condition: 'new', size: '130', sku: 'S-1', priceCents: 24999 } } })
    expect(add.status).toBe(200)
    const p = add.json().product
    expect(p.id).toMatch(/^prd-[a-z0-9]{6,}$/)
    expect(p.lastVerified).toMatch(/^\d{4}-\d{2}-\d{2}$/)

    const dup = await call(productsApi, { method: 'POST', url: '/api/products', key: EDIT, body: { product: { brand: 'X', model: 'Y', category: 'Skis', condition: 'new', size: '130', sku: 's-1', priceCents: 1 } } })
    expect(dup.status).toBe(409)

    const r = await importProducts([
      { brand: 'Other', model: 'Name', category: 'Skis', condition: 'new', size: '130', sku: 'S-1', priceCents: 22000, lastVerified: '2026-11-01' },
      { brand: 'Rossignol', model: 'Comp J', category: 'Ski boots', condition: 'used', size: '22.5', priceCents: 6000 },
    ])
    expect(r).toEqual({ added: 1, updated: 1 })
    const all = await listProducts()
    expect(all).toHaveLength(2)
    const updated = all.find((x) => x.sku === 'S-1')!
    expect(updated).toMatchObject({ id: p.id, priceCents: 22000, createdAt: p.createdAt })

    await expect(importProducts([{ brand: 'a', category: 'Skis', condition: 'mint', priceCents: 1 }])).rejects.toThrow(/Row 1/)
    expect(await listProducts()).toHaveLength(2) // a bad row imports nothing

    const list = await call(productsApi, { url: '/api/products', key: EDIT })
    expect(list.status).toBe(200)
    expect(list.json().products).toHaveLength(2)

    expect((await call(productsApi, { method: 'DELETE', url: `/api/products?id=${p.id}`, key: EDIT })).status).toBe(200)
    expect(await listProducts()).toHaveLength(1)
  })
})

describe('policy endpoint', () => {
  it('serves the known default until the owner changes it, and can reset', async () => {
    expect(await getPolicy()).toMatchObject({ custom: false, tiers: DEFAULT_POLICY.tiers })
    const save = await call(policyApi, { method: 'POST', url: '/api/trade-policy', key: EDIT, body: { policy: { tiers: [...DEFAULT_POLICY.tiers, { label: 'Year 4', percent: 30 }] } } })
    expect(save.status).toBe(200)
    const read = await call(policyApi, { url: '/api/trade-policy', key: READ })
    expect(read.json().policy).toMatchObject({ custom: true })
    expect(read.json().policy.tiers).toHaveLength(3)
    const bad = await call(policyApi, { method: 'POST', url: '/api/trade-policy', key: EDIT, body: { policy: { tiers: [{ label: 'x', percent: 500 }] } } })
    expect(bad.status).toBe(400)
    await call(policyApi, { method: 'POST', url: '/api/trade-policy', key: EDIT, body: { reset: true } })
    expect((await getPolicy()).custom).toBe(false)
  })

  it('is private when the atlas is', async () => {
    process.env.OPS_PRIVATE = '1'
    expect((await call(policyApi, { url: '/api/trade-policy' })).status).toBe(401)
  })
})
