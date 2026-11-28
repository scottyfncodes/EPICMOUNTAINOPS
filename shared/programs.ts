/**
 * Programs and seasons: lifecycle, trust and season prep.
 *
 * Pure functions with "today" passed in, so every rule is testable with fixed
 * dates. All dates are America/Denver calendar dates (YYYY-MM-DD); "today"
 * comes from the server's clock, so a wrong phone clock can't start or end a
 * promotion.
 */
import type { Answer, Program, ProgramTerm, Status } from './types'

export const DEFAULT_REVIEW_LEAD_DAYS = 30
/** How far ahead an upcoming program is shown on Home. */
export const UPCOMING_DAYS = 14

const DAY = 86_400_000
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const MD_RE = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/

export const isDate = (s: unknown): s is string => typeof s === 'string' && DATE_RE.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z'))
export const isMonthDay = (s: unknown): s is string => typeof s === 'string' && MD_RE.test(s)

/** The America/Denver calendar date of an instant. */
export function denverDate(at: Date | string = new Date()): string {
  const d = typeof at === 'string' ? new Date(at) : at
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Denver', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

/** Whole days from a to b (b later = positive). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY)
}

export function addDays(date: string, n: number): string {
  return new Date(Date.parse(date + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10)
}

/** Verified and first-hand terms are trusted enough to say a program is running. */
export const isTrusted = (s: Status) => s === 'verified' || s === 'observed'

const RANK: Record<Status, number> = { verified: 3, observed: 2, unverified: 1, outdated: 0 }
export const weakest = (...xs: Status[]): Status => xs.reduce((a, b) => (RANK[b] < RANK[a] ? b : a))

const starts = (t: ProgramTerm) => t.from ?? '0000-01-01'
const ends = (t: ProgramTerm) => t.to ?? '9999-12-31'
export const termCovers = (t: ProgramTerm, day: string) => starts(t) <= day && day <= ends(t)

export interface Window {
  from: string
  to: string
}

/**
 * The yearly window that contains today, or else the next one to open.
 * Windows may wrap the new year (e.g. 10-01 → 01-31).
 */
export function recurringWindow(p: Pick<Program, 'recurStart' | 'recurEnd'>, today: string): (Window & { inside: boolean }) | null {
  if (!isMonthDay(p.recurStart) || !isMonthDay(p.recurEnd)) return null
  const y = Number(today.slice(0, 4))
  const wraps = p.recurEnd < p.recurStart
  const candidates: Window[] = [y - 1, y, y + 1].map((yr) => ({ from: `${yr}-${p.recurStart}`, to: `${wraps ? yr + 1 : yr}-${p.recurEnd}` }))
  const inside = candidates.find((w) => w.from <= today && today <= w.to)
  if (inside) return { ...inside, inside: true }
  const next = candidates.find((w) => w.from > today)!
  return { ...next, inside: false }
}

export type LifecycleState = 'active' | 'awaiting' | 'upcoming' | 'expired' | 'dormant'

export interface Lifecycle {
  state: LifecycleState
  /** The term in force (active), the one awaiting verification, or the one coming up. */
  term?: ProgramTerm
  /** The most recent term that has ended — shown as "last season, not current policy". */
  last?: ProgramTerm
  /** For a recurring program: the window in force or the next one. */
  window?: Window
  /** Days until the term or window ends (active/awaiting). */
  daysLeft?: number
  /** Days until it starts (upcoming / season prep). */
  daysUntil?: number
  /** True when Review should ask for the next season's terms. */
  needsTerms?: boolean
}

/**
 * Where a program stands today. Never stored — a stored "active" flag goes
 * stale the day a promotion ends.
 *
 * - active: today is inside a term, and that term is Verified or first-hand.
 * - awaiting: today is inside a term (or a recurring window) that nobody has
 *   confirmed yet, or a recurring window opens within the review lead time
 *   and has no trusted terms. Nothing is ever reactivated automatically.
 * - upcoming: a trusted term starts in the future, or any term (or a
 *   recurring window) starts within 14 days.
 * - expired: every term has ended and it doesn't come back.
 * - dormant: it comes back, but not soon.
 */
export function lifecycle(p: Pick<Program, 'terms' | 'recurStart' | 'recurEnd' | 'reviewLeadDays'>, today: string): Lifecycle {
  const terms = [...(p.terms || [])].sort((a, b) => starts(a).localeCompare(starts(b)))
  const past = terms.filter((t) => ends(t) < today)
  const last = past.sort((a, b) => ends(a).localeCompare(ends(b))).at(-1)
  const current = terms.filter((t) => termCovers(t, today))
  const left = (t?: ProgramTerm, w?: Window) => {
    const end = t?.to ?? w?.to
    return end ? daysBetween(today, end) : undefined
  }

  const good = current.find((t) => t.status === 'verified') || current.find((t) => isTrusted(t.status))
  const win = recurringWindow(p, today) || undefined
  if (good) return { state: 'active', term: good, last, window: win, daysLeft: left(good, win?.inside ? win : undefined) }
  if (current.length) return { state: 'awaiting', term: current[0], last, window: win, daysLeft: left(current[0]), needsTerms: false }
  if (win?.inside) return { state: 'awaiting', last, window: win, daysLeft: left(undefined, win), needsTerms: true }

  const future = terms.filter((t) => t.from && t.from > today)
  const lead = p.reviewLeadDays ?? DEFAULT_REVIEW_LEAD_DAYS
  if (win) {
    const until = daysBetween(today, win.from)
    const covering = future.find((t) => termCovers(t, win.from))
    if (covering && isTrusted(covering.status)) return { state: 'upcoming', term: covering, last, window: win, daysUntil: until }
    if (until <= lead) return { state: 'awaiting', term: covering, last, window: win, daysUntil: until, needsTerms: !covering }
  }
  const nextGood = future.find((t) => isTrusted(t.status))
  if (nextGood) return { state: 'upcoming', term: nextGood, last, window: win, daysUntil: daysBetween(today, nextGood.from!) }
  if (future[0] && daysBetween(today, future[0].from!) <= UPCOMING_DAYS)
    return { state: 'upcoming', term: future[0], last, window: win, daysUntil: daysBetween(today, future[0].from!) }
  if (!win && !future.length) return { state: 'expired', last }
  return { state: 'dormant', last, window: win, term: future[0], daysUntil: win ? daysBetween(today, win.from) : future[0] ? daysBetween(today, future[0].from!) : undefined }
}

export const LIFECYCLE_LABEL: Record<LifecycleState, string> = {
  active: 'Running now',
  awaiting: 'Awaiting verification',
  upcoming: 'Coming up',
  expired: 'Ended',
  dormant: 'Not running',
}

/**
 * Shown on Home: what's time-bound right now — promotions and dated seasons
 * that are running, anything awaiting verification, and what starts within
 * two weeks. Standing programs with no end date (Junior Trade, financing)
 * live under Programs & seasons, not here.
 */
export function happeningNow(l: Lifecycle, kind?: Program['kind']): boolean {
  if (l.state === 'awaiting') return true
  if (l.state === 'active') return kind === 'promotion' || Boolean(l.term?.to || l.window)
  return l.state === 'upcoming' && (l.daysUntil ?? Infinity) <= UPCOMING_DAYS
}

/** "ends today", "ends tomorrow", "ends in 3 days", "starts Dec 1" … */
export function whenText(l: Lifecycle): string | undefined {
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`
  if ((l.state === 'active' || l.state === 'awaiting') && l.daysLeft !== undefined) {
    if (l.daysLeft === 0) return 'Ends today'
    if (l.daysLeft === 1) return 'Ends tomorrow'
    if (l.daysLeft <= 45) return `Ends in ${plural(l.daysLeft, 'day')}`
    const end = l.term?.to ?? l.window?.to
    return end ? `Until ${fmtDay(end)}` : undefined
  }
  if ((l.state === 'upcoming' || l.state === 'awaiting' || l.state === 'dormant') && l.daysUntil !== undefined && l.daysUntil > 0) {
    if (l.daysUntil === 1) return 'Starts tomorrow'
    if (l.daysUntil <= 14) return `Starts in ${plural(l.daysUntil, 'day')}`
    const start = l.term?.from ?? l.window?.from
    return start ? `Starts ${fmtDay(start)}` : undefined
  }
  if (l.state === 'expired' && l.last?.to) return `Ended ${fmtDay(l.last.to)}`
  return undefined
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** "Nov 27, 2026" — formatted from the calendar date itself, never shifted by a time zone. */
export function fmtDay(date: string, withYear = true): string {
  const [y, m, d] = date.split('-').map(Number)
  return `${MONTHS[m - 1]} ${d}${withYear ? `, ${y}` : ''}`
}

/** "Nov 27 – 30, 2026", "Oct 1, 2026 – Jan 31, 2027", "From Nov 1, 2026", "No end date". */
export function rangeText(t: Pick<ProgramTerm, 'from' | 'to'>): string {
  if (t.from && t.to) {
    const [fy, fm] = t.from.split('-')
    const [ty, tm] = t.to.split('-')
    if (fy === ty && fm === tm) return `${fmtDay(t.from, false)} – ${Number(t.to.slice(8))}, ${ty}`
    if (fy === ty) return `${fmtDay(t.from, false)} – ${fmtDay(t.to)}`
    return `${fmtDay(t.from)} – ${fmtDay(t.to)}`
  }
  if (t.from) return `From ${fmtDay(t.from)}`
  if (t.to) return `Until ${fmtDay(t.to)}`
  return 'Ongoing — no end date published'
}

/**
 * Weakest-link trust: an answer is only as trustworthy as the program terms it
 * relies on. A verified answer about an unconfirmed Black Friday term shows as
 * not verified; an answer about a program that has ended shows as not current.
 */
export function effectiveStatus(a: Pick<Answer, 'status' | 'programIds'>, getProgram: (id: string) => Program | undefined, today: string): Status {
  let s = a.status
  for (const id of a.programIds || []) {
    const p = getProgram(id)
    if (!p || p.type !== 'program') continue
    const l = lifecycle(p, today)
    if (l.state === 'expired') s = weakest(s, 'outdated')
    else if (l.state === 'active') s = weakest(s, l.term!.status)
    else if (l.state === 'awaiting') s = weakest(s, l.term ? l.term.status : 'unverified')
  }
  return s
}

export interface ListDiff {
  added: string[]
  removed: string[]
  same: string[]
}

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()
export function diffLists(older: string[] = [], newer: string[] = []): ListDiff {
  const o = new Set(older.map(norm))
  const n = new Set(newer.map(norm))
  return {
    added: newer.filter((x) => !o.has(norm(x))),
    removed: older.filter((x) => !n.has(norm(x))),
    same: newer.filter((x) => o.has(norm(x))),
  }
}

export interface TermDiff {
  dates: { older: string; newer: string; changed: boolean }
  eligibility: { older?: string; newer?: string; changed: boolean }
  rules: ListDiff
  exclusions: ListDiff
}

/** Field-by-field comparison of two seasons' terms. */
export function compareTerms(older: ProgramTerm, newer: ProgramTerm): TermDiff {
  const od = rangeText(older)
  const nd = rangeText(newer)
  return {
    dates: { older: od, newer: nd, changed: od !== nd },
    eligibility: { older: older.eligibility, newer: newer.eligibility, changed: (older.eligibility || '').trim() !== (newer.eligibility || '').trim() },
    rules: diffLists(older.rules, newer.rules),
    exclusions: diffLists(older.exclusions, newer.exclusions),
  }
}

/** "2026-27" for a window starting in 2026 that ends in 2027, else "2026". */
function seasonId(w: Window) {
  const a = w.from.slice(0, 4)
  const b = w.to.slice(0, 4)
  return a === b ? a : `${a}-${b.slice(2)}`
}

/**
 * Season prep: a NEW unverified draft for the next window, copied from the
 * latest term. The old term is never touched and never becomes current.
 */
export function draftNextTerm(p: Program, today: string): ProgramTerm {
  const latest = [...p.terms].sort((a, b) => starts(a).localeCompare(starts(b))).at(-1)
  const win = recurringWindow(p, today)
  let from: string | undefined
  let to: string | undefined
  if (win) {
    from = win.from
    to = win.to
  } else if (latest?.from && latest?.to) {
    // Not recurring: move the same span forward a year.
    from = `${Number(latest.from.slice(0, 4)) + 1}${latest.from.slice(4)}`
    to = `${Number(latest.to.slice(0, 4)) + 1}${latest.to.slice(4)}`
  }
  let id = win ? seasonId(win) : from ? seasonId({ from, to: to || from }) : `draft-${today}`
  while (p.terms.some((t) => t.id === id)) id += '-new'
  const label = win ? `${seasonId(win).replace('-', '–')} season` : from ? `${latest?.label?.replace(/\d{4}(–\d{2})?/, seasonId({ from, to: to || from }))}` : 'New terms'
  return {
    id,
    label,
    from,
    to,
    eligibility: latest?.eligibility,
    rules: [...(latest?.rules || [])],
    exclusions: [...(latest?.exclusions || [])],
    status: 'unverified',
    source: undefined,
    sourceIds: [],
  }
}

/** Shape checks for a program; returns a readable problem or null. */
export function validateProgram(e: Record<string, any>): string | null {
  if (!['permanent', 'seasonal', 'promotion'].includes(e.kind)) return 'Pick what kind of program this is.'
  if (!Array.isArray(e.departmentIds) || e.departmentIds.some((x: unknown) => typeof x !== 'string')) return 'Departments are malformed.'
  if (e.recurStart !== undefined && e.recurStart !== '' && !isMonthDay(e.recurStart)) return 'The yearly start must look like 10-01 (month-day).'
  if (e.recurEnd !== undefined && e.recurEnd !== '' && !isMonthDay(e.recurEnd)) return 'The yearly end must look like 05-01 (month-day).'
  if (Boolean(e.recurStart) !== Boolean(e.recurEnd)) return 'A yearly window needs both a start and an end.'
  if (e.reviewLeadDays !== undefined && (!Number.isInteger(e.reviewLeadDays) || e.reviewLeadDays < 0 || e.reviewLeadDays > 180)) return 'Review lead time must be 0–180 days.'
  if (!Array.isArray(e.terms) || e.terms.length > 40) return 'Terms are malformed.'
  const ids = new Set<string>()
  for (const t of e.terms) {
    if (!t || typeof t.id !== 'string' || !/^[a-z0-9-]{1,40}$/.test(t.id)) return 'Each term needs a short id (letters, numbers, dashes).'
    if (ids.has(t.id)) return `Two terms share the id “${t.id}”.`
    ids.add(t.id)
    if (typeof t.label !== 'string' || !t.label.trim() || t.label.length > 80) return 'Each term needs a short label.'
    if (t.from !== undefined && !isDate(t.from)) return `“${t.label}”: the start date must be YYYY-MM-DD.`
    if (t.to !== undefined && !isDate(t.to)) return `“${t.label}”: the end date must be YYYY-MM-DD.`
    if (t.from && t.to && t.to < t.from) return `“${t.label}” ends before it starts.`
    if (!['verified', 'observed', 'unverified', 'outdated'].includes(t.status)) return `“${t.label}”: invalid status.`
    for (const f of ['rules', 'exclusions'])
      if (!Array.isArray(t[f]) || t[f].length > 30 || t[f].some((x: unknown) => typeof x !== 'string' || x.length > 500)) return `“${t.label}”: ${f} must be a short list of plain text.`
    if (t.eligibility !== undefined && (typeof t.eligibility !== 'string' || t.eligibility.length > 500)) return `“${t.label}”: eligibility is too long.`
  }
  return null
}
