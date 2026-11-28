/**
 * JR Trades Toolkit — the product catalog, the trade-in policy and the quote
 * arithmetic. Pure functions shared by the browser and the server.
 *
 * Money is always integer cents. Nothing here invents policy: a credit is
 * calculated only where the configured policy covers the case, and every
 * other case is reported as unresolved so a person enters a verified credit.
 */

/* ------------------------------------------------------------------ */
/* Money                                                              */
/* ------------------------------------------------------------------ */
export const MAX_CENTS = 10_000_000 // $100,000 — far above anything on a sales floor

/** "$1,234.50", "−$30.00" (true minus sign, for credits). */
export function money(cents: number, opts: { sign?: boolean } = {}): string {
  const neg = cents < 0
  const abs = Math.abs(Math.round(cents))
  const s = `$${Math.floor(abs / 100).toLocaleString('en-US')}.${String(abs % 100).padStart(2, '0')}`
  if (neg) return `−${s}`
  return opts.sign && cents > 0 ? `+${s}` : s
}

/** "$195" when whole, "$195.50" otherwise — for compact chips. */
export function moneyShort(cents: number): string {
  return cents % 100 === 0 ? `$${(cents / 100).toLocaleString('en-US')}` : money(cents)
}

/**
 * Parses what a person types into a price box: "195", "$195.00", "1,234.5", ".5".
 * Returns cents, or null when it isn't a plain non-negative amount.
 */
export function parseMoney(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null
  if (typeof input === 'number') return Number.isFinite(input) && input >= 0 ? Math.round(input * 100) : null
  const s = input.trim().replace(/^\$/, '').replace(/,/g, '').trim()
  if (!s) return null
  if (!/^\d*(\.\d{0,2})?$/.test(s) || s === '.') return null
  const cents = Math.round(Number(s) * 100)
  return Number.isFinite(cents) && cents <= MAX_CENTS ? cents : null
}

/** Cents → the plain text a price box shows ("195", "49.50"). */
export function centsToInput(cents: number | undefined | null): string {
  if (cents === undefined || cents === null) return ''
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2)
}

/** Rounds a percentage of an amount to the nearest cent. */
export const percentOf = (cents: number, percent: number) => Math.round((cents * percent) / 100)

/* ------------------------------------------------------------------ */
/* Categories                                                         */
/* ------------------------------------------------------------------ */
/** Quick-pick categories for manual entry. Catalog products may use any category. */
export const CATEGORIES = ['Skis', 'Ski boots', 'Bindings', 'Poles', 'Snowboard', 'Snowboard boots', 'Snowboard bindings', 'Helmet', 'Other'] as const

export type Condition = 'new' | 'used'
export const CONDITION_LABEL: Record<Condition, string> = { new: 'New', used: 'Used' }

/** "Used ski boots", "New skis" — a readable line name when none was typed. */
export function defaultLineName(category: string, condition: Condition): string {
  const c = category.trim() || 'Equipment'
  return `${CONDITION_LABEL[condition]} ${c === 'Other' ? 'equipment' : c.toLowerCase()}`
}

/* ------------------------------------------------------------------ */
/* Product catalog                                                    */
/* ------------------------------------------------------------------ */
export interface Product {
  id: string
  brand: string
  model: string
  category: string
  sku?: string
  condition: Condition
  size?: string
  priceCents: number
  /** Calendar date the price was last checked (YYYY-MM-DD). */
  lastVerified: string
  createdAt?: string
  updatedAt?: string
}

export class ProductError extends Error {}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '')
const isRealDate = (s: string) => DATE_RE.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().startsWith(s)

/** Validates and normalizes a product from the API or a CSV row. Throws ProductError with a readable message. */
export function validateProduct(raw: unknown, today: string): Omit<Product, 'id'> & { id?: string } {
  if (!raw || typeof raw !== 'object') throw new ProductError('Expected a product')
  const r = raw as Record<string, unknown>
  const brand = text(r.brand, 60)
  const model = text(r.model, 120)
  const category = text(r.category, 60)
  const sku = text(r.sku, 60) || undefined
  const size = text(r.size, 40) || undefined
  if (!brand && !model) throw new ProductError('Needs a brand or a model')
  if (!category) throw new ProductError('Needs a category')
  const condition = r.condition === 'used' ? 'used' : r.condition === 'new' ? 'new' : null
  if (!condition) throw new ProductError('Condition must be new or used')
  const priceCents = typeof r.priceCents === 'number' ? r.priceCents : NaN
  if (!Number.isInteger(priceCents) || priceCents < 0 || priceCents > MAX_CENTS) throw new ProductError('Price must be an amount between $0 and $100,000')
  const lastVerified = typeof r.lastVerified === 'string' && r.lastVerified ? r.lastVerified : today
  if (!isRealDate(lastVerified)) throw new ProductError('Last verified must be a date (YYYY-MM-DD)')
  if (lastVerified > today) throw new ProductError('Last verified can’t be in the future')
  const id = typeof r.id === 'string' && /^prd-[a-z0-9]{6,32}$/.test(r.id) ? r.id : undefined
  return { id, brand, model, category, sku, condition, size, priceCents, lastVerified }
}

const norm = (s?: string) => (s || '').trim().toLowerCase().replace(/\s+/g, ' ')

/**
 * Identity used to match a re-imported row to an existing product:
 * the SKU (when there is one) with condition and size, else brand + model.
 */
export function productKey(p: Pick<Product, 'brand' | 'model' | 'sku' | 'condition' | 'size'>): string {
  return p.sku ? `sku:${norm(p.sku)}|${p.condition}|${norm(p.size)}` : `bm:${norm(p.brand)}|${norm(p.model)}|${p.condition}|${norm(p.size)}`
}

export const productName = (p: Pick<Product, 'brand' | 'model'>) => [p.brand, p.model].filter(Boolean).join(' ')

/** Whole days between a YYYY-MM-DD date and today (YYYY-MM-DD). */
export function daysSince(date: string, today: string): number {
  return Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(date + 'T00:00:00Z')) / 86400_000)
}

/** A catalog price older than this is flagged for a re-check in the builder. */
export const PRICE_STALE_DAYS = 30

/** Local calendar date (YYYY-MM-DD) — the sales floor's "today". */
export function localToday(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/* ------------------------------------------------------------------ */
/* CSV                                                                */
/* ------------------------------------------------------------------ */
/** RFC 4180-style parser: quoted fields, doubled quotes, CRLF/LF, a BOM. */
export function parseCsv(input: string): string[][] {
  const s = input.replace(/^﻿/, '')
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"'
          i++
        } else quoted = false
      } else field += c
    } else if (c === '"' && field === '') quoted = true
    else if (c === ',') {
      row.push(field)
      field = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += c
  }
  if (field !== '' || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ''))
}

const csvField = (v: string) => (/[",\n\r]/.test(v) || /^\s|\s$/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)

export const CSV_COLUMNS = ['brand', 'model', 'category', 'sku', 'condition', 'size', 'price', 'last_verified'] as const

/** Accepted spellings for each column, so a spreadsheet export usually imports unchanged. */
const HEADER_ALIASES: Record<(typeof CSV_COLUMNS)[number], string[]> = {
  brand: ['brand', 'make', 'manufacturer'],
  model: ['model', 'name', 'product', 'description'],
  category: ['category', 'type', 'product category'],
  sku: ['sku', 'item', 'item number', 'item no', 'item #', 'item_number', 'sku/item number', 'upc'],
  condition: ['condition', 'new/used', 'new or used'],
  size: ['size', 'length', 'mondo', 'size/length'],
  price: ['price', 'retail', 'price ($)', 'amount', 'price_usd'],
  last_verified: ['last verified', 'last_verified', 'verified', 'verified on', 'last checked', 'date verified'],
}

export function productsToCsv(products: Product[]): string {
  const lines = [CSV_COLUMNS.join(',')]
  for (const p of products)
    lines.push(
      [p.brand, p.model, p.category, p.sku || '', p.condition, p.size || '', (p.priceCents / 100).toFixed(2), p.lastVerified].map((v) => csvField(String(v))).join(','),
    )
  return lines.join('\r\n') + '\r\n'
}

/** Normalizes "8/3/2026", "2026-08-03", "Aug 3 2026" to YYYY-MM-DD, or null. */
function parseDate(s: string): string | null {
  const t = s.trim()
  if (!t) return null
  if (DATE_RE.test(t)) return isRealDate(t) ? t : null
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(t)
  if (us) {
    const y = us[3].length === 2 ? `20${us[3]}` : us[3]
    const d = `${y}-${us[1].padStart(2, '0')}-${us[2].padStart(2, '0')}`
    return isRealDate(d) ? d : null
  }
  const ms = Date.parse(t)
  return Number.isNaN(ms) ? null : localToday(new Date(ms))
}

export interface CsvRowResult {
  line: number
  product?: Omit<Product, 'id'>
  error?: string
}

/**
 * Turns CSV text into validated products, row by row. A row that fails says
 * why; the others still import. Rows without a last-verified date take today.
 */
export function productsFromCsv(input: string, today: string): { rows: CsvRowResult[]; missing: string[] } {
  const table = parseCsv(input)
  if (!table.length) return { rows: [], missing: ['brand or model', 'category', 'condition', 'price'] }
  const header = table[0].map((h) => norm(h).replace(/\s*\*$/, ''))
  const col: Partial<Record<(typeof CSV_COLUMNS)[number], number>> = {}
  for (const c of CSV_COLUMNS) {
    const i = header.findIndex((h) => HEADER_ALIASES[c].includes(h))
    if (i >= 0) col[c] = i
  }
  const missing: string[] = []
  if (col.brand === undefined && col.model === undefined) missing.push('brand or model')
  for (const c of ['category', 'condition', 'price'] as const) if (col[c] === undefined) missing.push(c)
  if (missing.length) return { rows: [], missing }
  const get = (r: string[], c: (typeof CSV_COLUMNS)[number]) => (col[c] === undefined ? '' : (r[col[c]!] ?? '').trim())
  const rows: CsvRowResult[] = table.slice(1).map((r, i) => {
    const line = i + 2
    const cond = norm(get(r, 'condition'))
    const condition = ['new', 'n'].includes(cond) ? 'new' : ['used', 'u', 'pre-owned', 'preowned', 'demo'].includes(cond) ? 'used' : cond
    const priceText = get(r, 'price')
    const priceCents = parseMoney(priceText)
    if (priceCents === null) return { line, error: priceText ? `Price “${priceText}” isn’t an amount` : 'No price' }
    const dateText = get(r, 'last_verified')
    const lastVerified = dateText ? parseDate(dateText) : today
    if (!lastVerified) return { line, error: `Date “${dateText}” isn’t a date` }
    try {
      const p = validateProduct(
        { brand: get(r, 'brand'), model: get(r, 'model'), category: get(r, 'category'), sku: get(r, 'sku'), size: get(r, 'size'), condition, priceCents, lastVerified },
        today,
      )
      delete p.id
      return { line, product: p as Omit<Product, 'id'> }
    } catch (e) {
      return { line, error: (e as Error).message }
    }
  })
  return { rows, missing }
}

/* ------------------------------------------------------------------ */
/* Trade-in policy                                                    */
/* ------------------------------------------------------------------ */
export interface PolicyTier {
  id: string
  /** What the employee picks, e.g. "Years 1–2". */
  label: string
  /** Percent of the original purchase price. */
  percent: number
}

export interface TradePolicy {
  /** Age tiers for equipment originally bought from us, youngest first. */
  tiers: PolicyTier[]
  /**
   * Whether equipment first bought USED from us earns the same tiers. The
   * public Junior Trade page says new or used purchases qualify; a policy
   * saved before this field existed follows that (only `false` turns it off).
   */
  includesUsed?: boolean
  /** Where the terms came from, or what is still unknown. */
  note?: string
  updatedAt?: string
}

/**
 * The known policy: the owner's tiers (50% of the original price in the first
 * two years, 40% in the third), applied to equipment bought from us new or
 * used — the public Junior Trade page says used purchases qualify too.
 * Nothing else is assumed.
 */
export const DEFAULT_POLICY: TradePolicy = {
  tiers: [
    { id: 'y1-2', label: 'Years 1–2', percent: 50 },
    { id: 'y3', label: 'Year 3', percent: 40 },
  ],
  includesUsed: true,
  note: 'Tiers as given by the owner. Used purchases from us are included because the public Junior Trade page (read 28 Nov 2026) says equipment bought new or used earns 50% of the original purchase price, even when kept more than one year.',
}

/** Whether this origin earns the policy tiers. */
export const policyCovers = (origin: TradeOrigin, policy: TradePolicy) => origin === 'new-from-us' || (origin === 'used-from-us' && policy.includesUsed !== false)

export function validatePolicy(raw: unknown): TradePolicy {
  if (!raw || typeof raw !== 'object') throw new ProductError('Expected a policy')
  const r = raw as Record<string, unknown>
  if (!Array.isArray(r.tiers) || r.tiers.length < 1 || r.tiers.length > 6) throw new ProductError('A policy needs between 1 and 6 tiers')
  const seen = new Set<string>()
  const tiers = r.tiers.map((t: any, i: number) => {
    const label = text(t?.label, 40)
    if (!label) throw new ProductError(`Tier ${i + 1} needs a label`)
    const percent = Number(t?.percent)
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) throw new ProductError(`Tier “${label}”: percent must be between 0 and 100`)
    let id = typeof t?.id === 'string' && /^[a-z0-9-]{1,24}$/.test(t.id) ? t.id : `t${i + 1}`
    while (seen.has(id) || id === 'older' || id === 'unsure') id += 'x'
    seen.add(id)
    return { id, label, percent: Math.round(percent * 100) / 100 }
  })
  const note = typeof r.note === 'string' ? r.note.trim().slice(0, 1000) : undefined
  return { tiers, includesUsed: r.includesUsed !== false, note: note || undefined }
}

/* ------------------------------------------------------------------ */
/* Quotes                                                             */
/* ------------------------------------------------------------------ */
export interface QuoteLine {
  id: string
  name: string
  category: string
  condition: Condition
  size?: string
  priceCents: number
  /** Set when the line came from the catalog. */
  productId?: string
  sku?: string
  verifiedOn?: string
}

/** Where the incoming equipment was originally bought. */
export type TradeOrigin = 'new-from-us' | 'used-from-us' | 'elsewhere' | 'unsure'
export const ORIGIN_LABEL: Record<TradeOrigin, string> = {
  'new-from-us': 'New from us',
  'used-from-us': 'Used from us',
  elsewhere: 'Elsewhere',
  unsure: 'Not sure',
}

export interface TradeIn {
  id: string
  category: string
  name?: string
  origin: TradeOrigin
  /** A policy tier id, 'older' (past the last tier) or 'unsure'. */
  age?: string
  originalCents?: number
  /** A verified credit entered by hand; replaces the calculated one. */
  manualCents?: number
}

export interface QuotePackage {
  id: string
  name: string
  lines: QuoteLine[]
}

export interface Quote {
  v: 1
  id: string
  createdAt: string
  packages: QuotePackage[]
  tradeIns: TradeIn[]
}

export type FlagLevel = 'warn' | 'info'
export interface Flag {
  level: FlagLevel
  text: string
}

export interface TradeResult {
  /** The credit used in totals, or null when unresolved. */
  cents: number | null
  kind: 'policy' | 'manual' | 'unresolved'
  /** Short, internal explanation: "50% of $60.00 · Years 1–2". */
  basis: string
  flags: Flag[]
}

export function tradeLabel(t: Pick<TradeIn, 'name' | 'category'>): string {
  return t.name?.trim() || `${t.category === 'Other' ? 'Equipment' : t.category} trade-in`
}

/** The most the policy could give for this original price (the best tier). */
export function policyMax(originalCents: number, policy: TradePolicy): number {
  return Math.max(0, ...policy.tiers.map((t) => percentOf(originalCents, t.percent)))
}

/**
 * The credit for one trade-in. Calculated only for equipment originally bought
 * from us (new, or used when the policy includes used purchases), in a configured tier, with an original price; everything else
 * is unresolved until a verified credit is entered.
 */
export function tradeCredit(t: TradeIn, policy: TradePolicy): TradeResult {
  const flags: Flag[] = []
  const tier = policy.tiers.find((x) => x.id === t.age)
  const orig = t.originalCents
  const policyCents = policyCovers(t.origin, policy) && tier && orig !== undefined && orig > 0 ? percentOf(orig, tier.percent) : null

  if (t.manualCents !== undefined) {
    const m = t.manualCents
    if (orig === undefined || orig === 0) flags.push({ level: 'info', text: 'No original price recorded to compare this credit with.' })
    else if (m > orig) flags.push({ level: 'warn', text: `Credit is more than the original price (${money(orig)}).` })
    else if (m > policyMax(orig, policy)) flags.push({ level: 'warn', text: `Higher than the policy’s best rate (${money(policyMax(orig, policy))} at ${Math.max(...policy.tiers.map((x) => x.percent))}%).` })
    if (policyCents !== null && m !== policyCents) flags.push({ level: 'info', text: `Policy would give ${money(policyCents)}.` })
    return { cents: m, kind: 'manual', basis: 'Verified credit', flags }
  }

  if (policyCents !== null) return { cents: policyCents, kind: 'policy', basis: `${tier!.percent}% of ${money(orig!)} · ${tier!.label}`, flags }

  // Unresolved: say exactly why, never guess.
  let why: string
  if (t.origin === 'used-from-us') why = 'Bought used — the policy for used purchases isn’t known.'
  else if (t.origin === 'elsewhere') why = 'Not bought from us — eligibility isn’t known.'
  else if (t.origin === 'unsure') why = 'Where it was bought isn’t known yet.'
  else if (t.age === 'older') why = `Older than ${policy.tiers.at(-1)?.label.toLowerCase() || 'the policy covers'} — the policy for older equipment isn’t known.`
  else if (!tier) why = 'Pick how old it is.'
  else why = 'Enter the original purchase price.'
  flags.push({ level: 'warn', text: why })
  return { cents: null, kind: 'unresolved', basis: 'Needs a verified credit', flags }
}

export interface PackageTotals {
  subtotal: number
  credits: number
  /** Credits actually counted (credits beyond the subtotal are not). */
  appliedCredits: number
  total: number
  unresolved: number
  creditsExceed: boolean
}

export function packageTotals(pkg: QuotePackage, tradeIns: TradeIn[], policy: TradePolicy): PackageTotals {
  const subtotal = pkg.lines.reduce((s, l) => s + l.priceCents, 0)
  let credits = 0
  let unresolved = 0
  for (const t of tradeIns) {
    const r = tradeCredit(t, policy)
    if (r.cents === null) unresolved++
    else credits += r.cents
  }
  const creditsExceed = credits > subtotal && pkg.lines.length > 0
  const appliedCredits = Math.min(credits, subtotal)
  return { subtotal, credits, appliedCredits, total: subtotal - appliedCredits, unresolved, creditsExceed }
}

/** Internal checks for one line (never shown to the parent). */
export function lineFlags(l: QuoteLine, today: string): Flag[] {
  const out: Flag[] = []
  if (l.priceCents === 0) out.push({ level: 'warn', text: 'No price entered.' })
  if (l.verifiedOn) {
    const d = daysSince(l.verifiedOn, today)
    if (d > PRICE_STALE_DAYS) out.push({ level: 'info', text: `Catalog price last checked ${d} days ago.` })
  }
  return out
}

let seq = 0
export const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`

export function emptyQuote(): Quote {
  return { v: 1, id: newId('q'), createdAt: new Date().toISOString(), packages: [{ id: newId('pkg'), name: 'Option A', lines: [] }], tradeIns: [] }
}

/** Restores a quote from device storage, dropping anything malformed. */
export function reviveQuote(raw: unknown): Quote | null {
  if (!raw || typeof raw !== 'object') return null
  const q = raw as Quote
  if (q.v !== 1 || !Array.isArray(q.packages) || !q.packages.length || !Array.isArray(q.tradeIns)) return null
  const okCents = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= MAX_CENTS
  const packages = q.packages.slice(0, 2).map((p) => ({
    id: String(p.id),
    name: String(p.name || 'Option').slice(0, 30),
    lines: (Array.isArray(p.lines) ? p.lines : []).filter((l) => l && okCents(l.priceCents) && typeof l.name === 'string'),
  }))
  const tradeIns = q.tradeIns.filter((t) => t && typeof t.category === 'string' && (t.manualCents === undefined || okCents(t.manualCents)) && (t.originalCents === undefined || okCents(t.originalCents)))
  return { v: 1, id: String(q.id), createdAt: String(q.createdAt), packages, tradeIns }
}
