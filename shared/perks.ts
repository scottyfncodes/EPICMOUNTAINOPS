/**
 * Employee perks: benefits, discounts, privileges and how to redeem them.
 *
 * Pure functions shared by the browser and the server: the record shapes,
 * validation, the trust a perk is shown with today, seasonal re-verification,
 * personal usage against a limit, and search.
 *
 * Nothing here knows any real benefit. Every perk is entered by the owner from
 * an official company resource, and those resources stay authoritative: a perk
 * is only shown as Verified while it was checked this season against a source
 * the owner marked authorized.
 *
 * All dates are calendar dates (YYYY-MM-DD) and "today" is passed in (the
 * server's America/Denver date), so every rule is testable with fixed dates.
 * Seasons run 1 July → 30 June, like the rest of the toolkit ("2026-27").
 */
import { isSeason } from './screening.js'
import type { Status } from './types.js'

export class PerkError extends Error {}

/* ------------------------------------------------------------------ */
/* Records                                                            */
/* ------------------------------------------------------------------ */
export interface PerkCategory {
  id: string
  kind: 'category'
  title: string
  description?: string
  order: number
  archived: boolean
  createdAt?: string
  updatedAt?: string
  rev?: number
}

export interface PerkLink {
  label: string
  url: string
}

/** Where the information came from. Only an authorized source can verify a perk. */
export interface PerkSource {
  /** e.g. "Employee benefits guide 2026-27, p. 4" or "HR portal: Pass benefits page". */
  title: string
  url?: string
  /** The owner attests this is an official company resource. */
  authorized: boolean
}

export type LimitPeriod = 'day' | 'week' | 'month' | 'season' | 'year' | 'total'

export const LIMIT_PERIODS: { id: LimitPeriod; label: string; per: string }[] = [
  { id: 'day', label: 'Per day', per: 'today' },
  { id: 'week', label: 'Per week', per: 'this week' },
  { id: 'month', label: 'Per month', per: 'this month' },
  { id: 'season', label: 'Per season', per: 'this season' },
  { id: 'year', label: 'Per calendar year', per: 'this year' },
  { id: 'total', label: 'In total', per: 'in total' },
]
export const PERIOD = Object.fromEntries(LIMIT_PERIODS.map((p) => [p.id, p])) as Record<LimitPeriod, (typeof LIMIT_PERIODS)[number]>

export interface PerkLimit {
  count: number
  period: LimitPeriod
}

export interface Perk {
  id: string
  kind: 'perk'
  title: string
  categoryId: string
  /** One or two sentences: what it is. */
  summary?: string
  /** What you get, as printed: "50% off", "Free", "2 tickets". */
  value?: string
  /** Who qualifies. */
  eligibility?: string
  /** Applies at every company location. */
  companyWide: boolean
  /** Participating resorts and locations, one per entry. */
  locations: string[]
  /** How to redeem, step by step. */
  redeem: string[]
  /** Restrictions and exclusions, one per entry. */
  restrictions: string[]
  blackout?: string
  /** A countable limit that personal usage tracking can count against. */
  limit?: PerkLimit
  /** Anything about the limit that isn't a plain count. */
  limitNote?: string
  /** Last day the perk can be used. */
  expires?: string
  /** The season it applies to, "2026-27". Blank = not tied to a season. */
  season?: string
  source?: PerkSource
  links: PerkLink[]
  status: Status
  /** When a person last checked it against its source. */
  verifiedOn?: string
  archived: boolean
  archivedAt?: string
  createdAt?: string
  updatedAt?: string
  rev?: number
}

export type PerkRecord = Perk | PerkCategory

export interface PerkUse {
  id: string
  on: string
  note?: string
}

/** Private to the owner: never part of what a reader can load. */
export interface PerkPersonal {
  perkId: string
  favorite: boolean
  notes?: string
  uses: PerkUse[]
  updatedAt?: string
}

/** The starting categories. Names only — no perk is ever pre-loaded. */
export const DEFAULT_CATEGORIES: { id: string; title: string }[] = [
  { id: 'pcat-mountain-access', title: 'Mountain Access & Employee Passes' },
  { id: 'pcat-friends-family', title: 'Friends & Family' },
  { id: 'pcat-retail', title: 'Retail Discounts' },
  { id: 'pcat-rentals-demos', title: 'Rentals & Demos' },
  { id: 'pcat-food-beverage', title: 'Food & Beverage' },
  { id: 'pcat-lodging', title: 'Lodging' },
  { id: 'pcat-lessons', title: 'Lessons & Professional Development' },
  { id: 'pcat-health', title: 'Health & Wellness' },
  { id: 'pcat-transport', title: 'Transportation & Parking' },
  { id: 'pcat-partners', title: 'Partner Perks & Pro Deals' },
  { id: 'pcat-other', title: 'Other Benefits' },
]

export const PERK_ID_RE = /^prk-[a-z0-9]{6,32}$/
export const CATEGORY_ID_RE = /^pcat-[a-z0-9-]{3,40}$/
export const USE_ID_RE = /^u-[a-z0-9]{4,24}$/
export const MAX_USES = 500

/* ------------------------------------------------------------------ */
/* Dates and seasons                                                  */
/* ------------------------------------------------------------------ */
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
export const isDay = (s: unknown): s is string => typeof s === 'string' && DATE_RE.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z'))

/** The season a calendar date falls in: 1 July starts the next one. */
export function seasonOfDay(day: string): string {
  const y = Number(day.slice(0, 4))
  const start = Number(day.slice(5, 7)) >= 7 ? y : y - 1
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`
}

const DAY_MS = 86_400_000
const dayNum = (d: string) => Math.round(Date.parse(d + 'T00:00:00Z') / DAY_MS)
export const daysFrom = (a: string, b: string) => dayNum(b) - dayNum(a)

/** Monday of the week containing `day`. */
function weekStart(day: string): number {
  const n = dayNum(day)
  const dow = (new Date(n * DAY_MS).getUTCDay() + 6) % 7 // Monday = 0
  return n - dow
}

/** Do two dates fall in the same limit period? */
export function samePeriod(period: LimitPeriod, a: string, b: string): boolean {
  switch (period) {
    case 'day':
      return a === b
    case 'week':
      return weekStart(a) === weekStart(b)
    case 'month':
      return a.slice(0, 7) === b.slice(0, 7)
    case 'season':
      return seasonOfDay(a) === seasonOfDay(b)
    case 'year':
      return a.slice(0, 4) === b.slice(0, 4)
    case 'total':
      return true
  }
}

/* ------------------------------------------------------------------ */
/* Trust                                                              */
/* ------------------------------------------------------------------ */
/**
 * Four states, always in words plus a shape:
 *  verified   — checked this season against an authorized source
 *  reverify   — was verified, but in an earlier season: check it again
 *  unverified — never confirmed (or first-hand only)
 *  outdated   — expired, for a past season, or marked not current
 */
export type PerkTrustState = 'verified' | 'reverify' | 'unverified' | 'outdated'

export interface PerkTrust {
  state: PerkTrustState
  label: string
  detail: string
  /** Expires within EXPIRING_DAYS. */
  expiringIn?: number
}

export const EXPIRING_DAYS = 30

export const sourceAuthorizes = (s?: PerkSource) => Boolean(s && s.authorized && s.title.trim())

export function perkTrust(p: Pick<Perk, 'status' | 'verifiedOn' | 'expires' | 'season' | 'source'>, today: string): PerkTrust {
  const current = seasonOfDay(today)
  const fmt = (d: string) => fmtPerkDay(d)
  if (p.expires && p.expires < today)
    return { state: 'outdated', label: 'Expired', detail: `Ended ${fmt(p.expires)}. Kept for reference only — don’t rely on it.` }
  if (p.status === 'outdated') return { state: 'outdated', label: 'Not current', detail: 'Marked as no longer current. Kept for reference only — don’t rely on it.' }
  if (p.season && p.season < current)
    return { state: 'outdated', label: `${p.season} season`, detail: `Recorded for the ${p.season} season, not ${current}. Check the official resource for this season’s terms.` }
  const expiringIn = p.expires ? daysFrom(today, p.expires) : undefined
  const soon = expiringIn !== undefined && expiringIn <= EXPIRING_DAYS ? expiringIn : undefined
  if (p.status === 'verified' && p.verifiedOn && sourceAuthorizes(p.source)) {
    if (seasonOfDay(p.verifiedOn) < current)
      return {
        state: 'reverify',
        label: `Re-verify for ${current}`,
        detail: `Last verified ${fmt(p.verifiedOn)}, in the ${seasonOfDay(p.verifiedOn)} season. Benefits can change each season — confirm with the official resource.`,
        expiringIn: soon,
      }
    return { state: 'verified', label: 'Verified', detail: `Checked against an official resource on ${fmt(p.verifiedOn)}.`, expiringIn: soon }
  }
  if (p.status === 'observed')
    return { state: 'unverified', label: 'Not verified · first-hand', detail: 'From first-hand experience, not an official resource. Confirm before relying on it.', expiringIn: soon }
  return { state: 'unverified', label: 'Not verified', detail: 'Not confirmed against an official resource. Confirm before relying on it.', expiringIn: soon }
}

/** For lists: verified first, then re-verify, unverified, outdated. */
export const TRUST_RANK: Record<PerkTrustState, number> = { verified: 0, reverify: 1, unverified: 2, outdated: 3 }

export const needsAttention = (t: PerkTrust) => t.state !== 'verified' || t.expiringIn !== undefined

/* ------------------------------------------------------------------ */
/* Usage                                                              */
/* ------------------------------------------------------------------ */
export interface UsageSummary {
  used: number
  limit?: number
  remaining?: number
  /** "this season", "today"… */
  per: string
  over: boolean
}

/** How many times the owner has logged a use in the current limit period. */
export function usageSummary(perk: Pick<Perk, 'limit'>, uses: PerkUse[], today: string): UsageSummary {
  if (!perk.limit) return { used: uses.length, per: 'logged', over: false }
  const { count, period } = perk.limit
  const used = uses.filter((u) => samePeriod(period, u.on, today) && u.on <= today).length
  return { used, limit: count, remaining: Math.max(0, count - used), per: PERIOD[period].per, over: used > count }
}

/* ------------------------------------------------------------------ */
/* Where                                                              */
/* ------------------------------------------------------------------ */
export const normPlace = (s: string) => s.trim().replace(/\s+/g, ' ')

/** Every named location across perks, A–Z, case-insensitively de-duplicated. */
export function allLocations(perks: Pick<Perk, 'locations'>[]): string[] {
  const m = new Map<string, string>()
  for (const p of perks) for (const l of p.locations) if (!m.has(l.toLowerCase())) m.set(l.toLowerCase(), l)
  return [...m.values()].sort((a, b) => a.localeCompare(b))
}

/** "where" filter: '' = anywhere, 'company' = company-wide only, else a named location (company-wide perks apply there too). */
export function availableAt(p: Pick<Perk, 'companyWide' | 'locations'>, where: string): boolean {
  if (!where) return true
  if (where === 'company') return p.companyWide
  return p.companyWide || p.locations.some((l) => l.toLowerCase() === where.toLowerCase())
}

export function whereText(p: Pick<Perk, 'companyWide' | 'locations'>): string {
  if (p.companyWide) return p.locations.length ? `Company-wide · also ${p.locations.join(', ')}` : 'Company-wide'
  if (!p.locations.length) return 'Locations not recorded'
  if (p.locations.length <= 3) return p.locations.join(', ')
  return `${p.locations.slice(0, 2).join(', ')} + ${p.locations.length - 2} more`
}

/* ------------------------------------------------------------------ */
/* Search                                                             */
/* ------------------------------------------------------------------ */
const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')

const words = (s: string) => fold(s).split(/[^a-z0-9%$]+/).filter(Boolean)

/**
 * Every word of the query must start a word somewhere in the perk. Matches in
 * the name count most, then what you get, then everything else. 0 = no match.
 */
export function perkScore(p: Perk, categoryTitle: string, q: string): number {
  const terms = words(q)
  if (!terms.length) return 1
  const fields: [string[], number][] = [
    [words(p.title), 6],
    [words([p.value, p.summary].filter(Boolean).join(' ')), 3],
    [words([categoryTitle, ...p.locations, p.companyWide ? 'company-wide company wide all resorts' : ''].join(' ')), 2],
    [words([p.eligibility, ...p.redeem, ...p.restrictions, p.blackout, p.limitNote, ...p.links.map((l) => l.label), p.source?.title].filter(Boolean).join(' ')), 1],
  ]
  let score = 0
  for (const t of terms) {
    let best = 0
    for (const [ws, w] of fields) if (w > best && ws.some((x) => x.startsWith(t))) best = w
    if (!best) return 0
    score += best
  }
  return score
}

/* ------------------------------------------------------------------ */
/* Display                                                            */
/* ------------------------------------------------------------------ */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export function fmtPerkDay(d: string): string {
  if (!isDay(d)) return d
  return `${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}, ${d.slice(0, 4)}`
}

/* ------------------------------------------------------------------ */
/* Validation (server is authoritative; the browser uses it too)      */
/* ------------------------------------------------------------------ */
const str = (v: unknown, max: number, label: string): string | undefined => {
  if (v === undefined || v === null || v === '') return undefined
  if (typeof v !== 'string') throw new PerkError(`${label} must be text`)
  const t = v.trim()
  if (!t) return undefined
  if (t.length > max) throw new PerkError(`${label} is too long (at most ${max} characters)`)
  return t
}

const list = (v: unknown, maxItems: number, maxLen: number, label: string): string[] => {
  if (v === undefined || v === null) return []
  if (!Array.isArray(v)) throw new PerkError(`${label} must be a list`)
  const out = v.map((x, i) => str(x, maxLen, `${label} ${i + 1}`)).filter((x): x is string => Boolean(x))
  if (out.length > maxItems) throw new PerkError(`${label}: at most ${maxItems}`)
  return out
}

/** http(s) only — never javascript:, data: or anything else a link could run. */
export function safeUrl(v: unknown, label = 'Link'): string | undefined {
  const s = str(v, 2000, label)
  if (!s) return undefined
  let u: URL
  try {
    u = new URL(s)
  } catch {
    throw new PerkError(`${label} must be a full web address starting with https://`)
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new PerkError(`${label} must start with https://`)
  return u.toString()
}

const day = (v: unknown, label: string): string | undefined => {
  if (v === undefined || v === null || v === '') return undefined
  if (!isDay(v)) throw new PerkError(`${label} must be a date`)
  return v
}

export function validateCategory(raw: unknown): Omit<PerkCategory, 'id'> & { id?: string } {
  const r = (raw || {}) as Record<string, unknown>
  if (r.id !== undefined && (typeof r.id !== 'string' || !CATEGORY_ID_RE.test(r.id))) throw new PerkError('Invalid category id')
  const title = str(r.title, 80, 'Category name')
  if (!title) throw new PerkError('Name the category')
  const order = Number.isFinite(r.order) ? Math.max(0, Math.min(10_000, Math.round(r.order as number))) : 1000
  return { id: r.id as string | undefined, kind: 'category', title, description: str(r.description, 300, 'Description'), order, archived: r.archived === true }
}

export function validatePerk(raw: unknown, today: string): Omit<Perk, 'id'> & { id?: string } {
  const r = (raw || {}) as Record<string, any>
  if (r.id !== undefined && (typeof r.id !== 'string' || !PERK_ID_RE.test(r.id))) throw new PerkError('Invalid perk id')
  const title = str(r.title, 120, 'Perk name')
  if (!title) throw new PerkError('Name the perk')
  if (typeof r.categoryId !== 'string' || !CATEGORY_ID_RE.test(r.categoryId)) throw new PerkError('Choose a category')
  const status: Status = ['verified', 'observed', 'unverified', 'outdated'].includes(r.status) ? r.status : 'unverified'

  const locations: string[] = []
  for (const l of list(r.locations, 60, 80, 'Location')) if (!locations.some((x) => x.toLowerCase() === normPlace(l).toLowerCase())) locations.push(normPlace(l))

  let limit: PerkLimit | undefined
  if (r.limit) {
    const count = Number(r.limit.count)
    if (!Number.isInteger(count) || count < 1 || count > 1000) throw new PerkError('A usage limit is a whole number from 1 to 1000')
    if (!PERIOD[r.limit.period as LimitPeriod]) throw new PerkError('Choose what the usage limit is per')
    limit = { count, period: r.limit.period }
  }

  let season: string | undefined
  if (r.season) {
    if (!isSeason(r.season)) throw new PerkError('Season must look like 2026-27')
    season = r.season
  }

  let source: PerkSource | undefined
  if (r.source && (r.source.title || r.source.url)) {
    const t = str(r.source.title, 200, 'Source')
    if (!t) throw new PerkError('Name the source (the document, page or portal it came from)')
    source = { title: t, url: safeUrl(r.source.url, 'Source link'), authorized: r.source.authorized === true }
  }

  const links: PerkLink[] = []
  if (r.links !== undefined) {
    if (!Array.isArray(r.links)) throw new PerkError('Links must be a list')
    if (r.links.length > 12) throw new PerkError('At most 12 links')
    for (const [i, l] of r.links.entries()) {
      const url = safeUrl(l?.url, `Link ${i + 1}`)
      if (!url) continue
      links.push({ label: str(l?.label, 100, `Link ${i + 1} label`) || new URL(url).hostname, url })
    }
  }

  let verifiedOn = day(r.verifiedOn, 'Verified date')
  if (verifiedOn && verifiedOn > today) throw new PerkError('The verified date can’t be in the future')
  if (status === 'verified') {
    if (!sourceAuthorizes(source)) throw new PerkError('Verified needs an official source: name it and confirm it is an authorized company resource.')
    verifiedOn ??= today
  }

  return {
    id: r.id,
    kind: 'perk',
    title,
    categoryId: r.categoryId,
    summary: str(r.summary, 600, 'Summary'),
    value: str(r.value, 120, 'Benefit value'),
    eligibility: str(r.eligibility, 800, 'Eligibility'),
    companyWide: r.companyWide === true,
    locations,
    redeem: list(r.redeem, 20, 400, 'Redemption step'),
    restrictions: list(r.restrictions, 30, 400, 'Restriction'),
    blackout: str(r.blackout, 400, 'Blackout dates'),
    limit,
    limitNote: str(r.limitNote, 300, 'Usage limit note'),
    expires: day(r.expires, 'Expiration'),
    season,
    source,
    links,
    status,
    verifiedOn,
    archived: r.archived === true,
    archivedAt: r.archived === true ? (typeof r.archivedAt === 'string' ? r.archivedAt : undefined) : undefined,
  }
}

export function validatePersonal(raw: unknown, today: string): Omit<PerkPersonal, 'updatedAt'> {
  const r = (raw || {}) as Record<string, any>
  if (typeof r.perkId !== 'string' || !PERK_ID_RE.test(r.perkId)) throw new PerkError('Invalid perk id')
  const uses: PerkUse[] = []
  if (r.uses !== undefined) {
    if (!Array.isArray(r.uses)) throw new PerkError('Uses must be a list')
    if (r.uses.length > MAX_USES) throw new PerkError(`At most ${MAX_USES} logged uses`)
    for (const u of r.uses) {
      if (typeof u?.id !== 'string' || !USE_ID_RE.test(u.id)) throw new PerkError('Invalid use id')
      const on = day(u.on, 'Use date')
      if (!on) throw new PerkError('Each use needs a date')
      // A day ahead of the server's date, so no time zone's today is refused.
      if (daysFrom(today, on) > 1) throw new PerkError('A use can’t be logged in the future')
      uses.push({ id: u.id, on, note: str(u.note, 200, 'Use note') })
    }
  }
  uses.sort((a, b) => b.on.localeCompare(a.on) || a.id.localeCompare(b.id))
  return { perkId: r.perkId, favorite: r.favorite === true, notes: str(r.notes, 4000, 'Notes'), uses }
}

export const newUseId = () => 'u-' + Math.random().toString(36).slice(2, 12).padEnd(6, '0')
