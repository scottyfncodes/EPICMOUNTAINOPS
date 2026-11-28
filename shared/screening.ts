/**
 * JR Trades Toolkit — Equipment Screening. Pure functions shared by the
 * browser and the server: the binding reference, boot condition references,
 * the GREEN / RED / AMBER signal and the screening checklist rules.
 *
 * Nothing here decides that equipment is safe. A signal only says what the
 * owner's verified reference records; anything not confirmed against an
 * authorized source is AMBER, and a binding that isn't in the reference is
 * never treated as non-indemnified.
 */
import { localToday, parseCsv } from './toolkit.js'

export class ScreeningError extends Error {}

/* ------------------------------------------------------------------ */
/* Seasons                                                            */
/* ------------------------------------------------------------------ */
const SEASON_RE = /^(\d{4})-(\d{2})$/

/** "2026-27". Seasons roll over on 1 July. */
export function seasonFor(date = new Date()): string {
  const y = date.getFullYear()
  const start = date.getMonth() >= 6 ? y : y - 1
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`
}

export function isSeason(s: unknown): s is string {
  if (typeof s !== 'string') return false
  const m = SEASON_RE.exec(s)
  return Boolean(m && (Number(m[1]) + 1) % 100 === Number(m[2]) && Number(m[1]) >= 1990 && Number(m[1]) <= 2100)
}

/** Accepts "2026-27", "2026-2027", "2026/27", "26-27". */
export function parseSeason(input: string): string | null {
  const t = input.trim().replace(/[–—/]/g, '-')
  let m = /^(\d{4})-(\d{2}|\d{4})$/.exec(t)
  if (m) {
    const s = `${m[1]}-${m[2].slice(-2)}`
    return isSeason(s) ? s : null
  }
  m = /^(\d{2})-(\d{2})$/.exec(t)
  if (m) {
    const s = `20${m[1]}-${m[2]}`
    return isSeason(s) ? s : null
  }
  return null
}

/** Newest first. */
export const bySeasonDesc = (a: { season: string }, b: { season: string }) => b.season.localeCompare(a.season)

/* ------------------------------------------------------------------ */
/* Sources                                                            */
/* ------------------------------------------------------------------ */
export interface ScreeningSource {
  /** e.g. "Look 2026-27 indemnified bindings list". */
  title: string
  /** Edition, revision or publication date as printed. */
  edition?: string
  /** Page, section or row. */
  locator?: string
  /** Optional https link (where the owner keeps the document). */
  url?: string
  /** The owner attests this is an authorized manufacturer document or approved shop reference. */
  authorized: boolean
}

export const sourceConfirms = (s?: ScreeningSource) => Boolean(s && s.authorized && s.title.trim())

export function sourceLine(s?: ScreeningSource): string {
  if (!s) return ''
  return [s.title, s.edition, s.locator].filter(Boolean).join(' · ')
}

/* ------------------------------------------------------------------ */
/* Photos                                                             */
/* ------------------------------------------------------------------ */
export interface ScreeningPhoto {
  /** An image id from the screening photo store. */
  id: string
  caption?: string
  /** A photo of actual equipment encountered at work (not a published reference). */
  field?: boolean
}

/* ------------------------------------------------------------------ */
/* Bindings                                                           */
/* ------------------------------------------------------------------ */
export type Indemnification = 'indemnified' | 'not-indemnified' | 'unknown'
export type Eligibility = 'eligible' | 'ineligible' | 'review' | 'unknown'

export const INDEMNIFICATION_LABEL: Record<Indemnification, string> = {
  indemnified: 'Indemnified',
  'not-indemnified': 'Not indemnified',
  unknown: 'Unknown',
}
export const ELIGIBILITY_LABEL: Record<Eligibility, string> = {
  eligible: 'Not excluded by program policy',
  ineligible: 'Ineligible',
  review: 'Technician review required',
  unknown: 'Unknown',
}

export interface BindingSeason {
  season: string
  indemnification: Indemnification
  /** JR Trades program eligibility — separate from indemnification. */
  eligibility: Eligibility
  rejectionReason?: string
  /** The manufacturer indemnification list this status came from. */
  source?: ScreeningSource
  /** The program policy that makes it ineligible (or eligible). */
  policySource?: ScreeningSource
  /** When a person last checked this record against its source (YYYY-MM-DD). */
  verifiedOn?: string
  note?: string
}

export interface BindingRecord {
  id: string
  kind: 'binding'
  manufacturer: string
  model: string
  aliases: string[]
  /** What to look for on the binding: printed names, toe/heel markings, colours. */
  markings?: string
  /** For the Common Rejects gallery: what tells it apart at a glance. */
  distinguishing?: string
  photos: ScreeningPhoto[]
  /** Shown in Common Rejects while it is confirmed ineligible this season. */
  commonReject: boolean
  notes?: string
  seasons: BindingSeason[]
  createdAt?: string
  updatedAt?: string
  rev?: number
}

/* ------------------------------------------------------------------ */
/* Boot condition references                                          */
/* ------------------------------------------------------------------ */
export type BootTopic = 'toe-lug' | 'heel-lug' | 'sole-deformation' | 'sole-components' | 'shell' | 'sole-standard' | 'other'
export type BootCondition = 'acceptable' | 'review' | 'unacceptable'

export const BOOT_TOPICS: { id: BootTopic; label: string; short: string; question: string }[] = [
  { id: 'toe-lug', label: 'Toe lug wear', short: 'Toe lug', question: 'Toe lug wear' },
  { id: 'heel-lug', label: 'Heel lug wear', short: 'Heel lug', question: 'Heel lug wear' },
  { id: 'sole-deformation', label: 'Sole deformation', short: 'Sole shape', question: 'Sole deformation' },
  { id: 'sole-components', label: 'Damaged or missing sole components', short: 'Sole parts', question: 'Sole components' },
  { id: 'shell', label: 'Shell cracks and structural damage', short: 'Shell', question: 'Shell cracks or damage' },
  { id: 'sole-standard', label: 'Sole standards and binding compatibility', short: 'Sole standard', question: 'Sole standard compatible with the binding' },
  { id: 'other', label: 'Other verified rejection criteria', short: 'Other', question: 'Other verified criteria' },
]
export const TOPIC = Object.fromEntries(BOOT_TOPICS.map((t) => [t.id, t])) as Record<BootTopic, (typeof BOOT_TOPICS)[number]>

export const CONDITIONS: { id: BootCondition; label: string }[] = [
  { id: 'acceptable', label: 'Acceptable condition' },
  { id: 'review', label: 'Technician review required' },
  { id: 'unacceptable', label: 'Unacceptable condition' },
]
export const CONDITION_LABEL = Object.fromEntries(CONDITIONS.map((c) => [c.id, c.label])) as Record<BootCondition, string>

export interface BootReference {
  id: string
  kind: 'boot'
  topic: BootTopic
  condition: BootCondition
  title: string
  /** Shown side by side. Annotations are baked into the image. */
  photos: ScreeningPhoto[]
  explanation?: string
  /** The applicable criterion, quoted from the manufacturer or shop source. Never invented. */
  criterion?: string
  source?: ScreeningSource
  verifiedOn?: string
  notes?: string
  createdAt?: string
  updatedAt?: string
  rev?: number
}

export type ScreeningRecord = BindingRecord | BootReference

export const bootConfirmed = (r: BootReference) => sourceConfirms(r.source) && Boolean(r.verifiedOn)

export interface ScreeningSettings {
  /** Overrides the automatic season, e.g. when the program switches lists early. */
  season?: string
}

/* ------------------------------------------------------------------ */
/* Validation                                                         */
/* ------------------------------------------------------------------ */
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const isRealDate = (s: string) => DATE_RE.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().startsWith(s)
const line = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '')
const para = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim().slice(0, max) : '')
const opt = (s: string) => s || undefined

export const BINDING_ID_RE = /^bnd-[a-z0-9]{6,32}$/
export const BOOT_ID_RE = /^bcr-[a-z0-9]{6,32}$/
export const PHOTO_ID_RE = /^img-[a-f0-9]{20}$/
export const MAX_PHOTOS = 8

function validateDate(v: unknown, today: string, label: string): string | undefined {
  if (v === undefined || v === null || v === '') return undefined
  if (typeof v !== 'string' || !isRealDate(v)) throw new ScreeningError(`${label} must be a date (YYYY-MM-DD)`)
  if (v > today) throw new ScreeningError(`${label} can’t be in the future`)
  return v
}

export function validateSource(raw: unknown): ScreeningSource | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Record<string, unknown>
  const title = line(r.title, 200)
  if (!title) return undefined
  const url = line(r.url, 500)
  if (url && !/^https:\/\/[^\s]+$/i.test(url)) throw new ScreeningError('A source link must start with https://')
  return { title, edition: opt(line(r.edition, 80)), locator: opt(line(r.locator, 80)), url: opt(url), authorized: r.authorized === true }
}

function validatePhotos(raw: unknown): ScreeningPhoto[] {
  if (raw === undefined) return []
  if (!Array.isArray(raw)) throw new ScreeningError('Photos are malformed')
  const seen = new Set<string>()
  const out: ScreeningPhoto[] = []
  for (const p of raw) {
    if (!p || typeof p !== 'object' || !PHOTO_ID_RE.test(String((p as any).id))) throw new ScreeningError('A photo reference is invalid')
    if (seen.has((p as any).id)) continue
    seen.add((p as any).id)
    out.push({ id: (p as any).id, caption: opt(line((p as any).caption, 200)), field: (p as any).field === true || undefined })
  }
  if (out.length > MAX_PHOTOS) throw new ScreeningError(`At most ${MAX_PHOTOS} photos per record`)
  return out
}

const INDEMN: Indemnification[] = ['indemnified', 'not-indemnified', 'unknown']
const ELIG: Eligibility[] = ['eligible', 'ineligible', 'review', 'unknown']

export function validateSeasonEntry(raw: unknown, today: string): BindingSeason {
  if (!raw || typeof raw !== 'object') throw new ScreeningError('Expected a season record')
  const r = raw as Record<string, unknown>
  if (!isSeason(r.season)) throw new ScreeningError('Season must look like 2026-27')
  const indemnification = INDEMN.includes(r.indemnification as Indemnification) ? (r.indemnification as Indemnification) : null
  if (!indemnification) throw new ScreeningError('Indemnification must be indemnified, not indemnified or unknown')
  const eligibility = ELIG.includes(r.eligibility as Eligibility) ? (r.eligibility as Eligibility) : null
  if (!eligibility) throw new ScreeningError('Eligibility must be eligible, ineligible, review or unknown')
  const rejectionReason = opt(para(r.rejectionReason, 500))
  if (eligibility === 'ineligible' && !rejectionReason) throw new ScreeningError(`${r.season}: an ineligible binding needs the rejection reason`)
  return {
    season: r.season as string,
    indemnification,
    eligibility,
    rejectionReason,
    source: validateSource(r.source),
    policySource: validateSource(r.policySource),
    verifiedOn: validateDate(r.verifiedOn, today, 'Last verified'),
    note: opt(para(r.note, 1000)),
  }
}

export function validateBinding(raw: unknown, today: string): Omit<BindingRecord, 'id'> & { id?: string } {
  if (!raw || typeof raw !== 'object') throw new ScreeningError('Expected a binding')
  const r = raw as Record<string, unknown>
  const manufacturer = line(r.manufacturer, 60)
  const model = line(r.model, 120)
  if (!manufacturer) throw new ScreeningError('Needs a manufacturer')
  if (!model) throw new ScreeningError('Needs a model')
  const aliases = [...new Set((Array.isArray(r.aliases) ? r.aliases : []).map((a) => line(a, 120)).filter((a) => a && norm(a) !== norm(model)))].slice(0, 30)
  const seasonsRaw = Array.isArray(r.seasons) ? r.seasons : []
  if (seasonsRaw.length > 40) throw new ScreeningError('Too many seasons on one binding')
  const seasons = seasonsRaw.map((s) => validateSeasonEntry(s, today))
  const seen = new Set<string>()
  for (const s of seasons) {
    if (seen.has(s.season)) throw new ScreeningError(`${s.season} is listed twice`)
    seen.add(s.season)
  }
  seasons.sort(bySeasonDesc)
  return {
    id: typeof r.id === 'string' && BINDING_ID_RE.test(r.id) ? r.id : undefined,
    kind: 'binding',
    manufacturer,
    model,
    aliases,
    markings: opt(para(r.markings, 1000)),
    distinguishing: opt(para(r.distinguishing, 1000)),
    photos: validatePhotos(r.photos),
    commonReject: r.commonReject === true,
    notes: opt(para(r.notes, 2000)),
    seasons,
  }
}

const TOPICS = BOOT_TOPICS.map((t) => t.id)
const CONDS: BootCondition[] = ['acceptable', 'review', 'unacceptable']

export function validateBoot(raw: unknown, today: string): Omit<BootReference, 'id'> & { id?: string } {
  if (!raw || typeof raw !== 'object') throw new ScreeningError('Expected a boot reference')
  const r = raw as Record<string, unknown>
  if (!TOPICS.includes(r.topic as BootTopic)) throw new ScreeningError('Pick what the reference shows')
  if (!CONDS.includes(r.condition as BootCondition)) throw new ScreeningError('Pick acceptable, technician review or unacceptable')
  const title = line(r.title, 120)
  if (!title) throw new ScreeningError('Needs a short title')
  return {
    id: typeof r.id === 'string' && BOOT_ID_RE.test(r.id) ? r.id : undefined,
    kind: 'boot',
    topic: r.topic as BootTopic,
    condition: r.condition as BootCondition,
    title,
    photos: validatePhotos(r.photos),
    explanation: opt(para(r.explanation, 2000)),
    criterion: opt(para(r.criterion, 2000)),
    source: validateSource(r.source),
    verifiedOn: validateDate(r.verifiedOn, today, 'Last verified'),
    notes: opt(para(r.notes, 2000)),
  }
}

export function validateSettings(raw: unknown): ScreeningSettings {
  if (!raw || typeof raw !== 'object') return {}
  const s = (raw as any).season
  if (s === undefined || s === null || s === '') return {}
  if (!isSeason(s)) throw new ScreeningError('Season must look like 2026-27')
  return { season: s }
}

/* ------------------------------------------------------------------ */
/* Matching                                                           */
/* ------------------------------------------------------------------ */
export const norm = (s?: string) =>
  (s || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/** Every name a binding is known by, normalized, within its manufacturer. */
export function bindingKeys(b: Pick<BindingRecord, 'manufacturer' | 'model' | 'aliases'>): string[] {
  const m = norm(b.manufacturer)
  return [b.model, ...b.aliases].map((n) => `${m}|${norm(n)}`)
}

export const bindingName = (b: Pick<BindingRecord, 'manufacturer' | 'model'>) => `${b.manufacturer} ${b.model}`

/* ------------------------------------------------------------------ */
/* The signal                                                         */
/* ------------------------------------------------------------------ */
export type Signal = 'green' | 'red' | 'amber'

export interface BindingSignal {
  signal: Signal
  /** A few words, shown large. */
  headline: string
  /** What to do next, in one sentence. */
  detail: string
  /** The season record the signal is based on (when there is one for this season). */
  entry?: BindingSeason
  /** The newest record from an earlier season, when there is none for this one. */
  outdated?: BindingSeason
  /** Why, for the checklist summary. */
  reason: string
}

export const indemnityConfirmed = (e: BindingSeason) => sourceConfirms(e.source) && Boolean(e.verifiedOn)
export const policyConfirmed = (e: BindingSeason) => sourceConfirms(e.policySource) && Boolean(e.verifiedOn)

const CONTINUE = 'Continue the required equipment inspection. Indemnification alone does not mean a binding is safe or serviceable.'

/** GREEN / RED / AMBER for one binding in one season. Anything not confirmed is AMBER. */
export function bindingSignal(b: BindingRecord, season: string): BindingSignal {
  const entry = b.seasons.find((s) => s.season === season)
  if (!entry) {
    const older = [...b.seasons].filter((s) => s.season < season).sort(bySeasonDesc)[0]
    return {
      signal: 'amber',
      headline: older ? 'Outdated record' : 'No record for this season',
      detail: older
        ? `Last recorded for ${older.season}. Check the current ${season} manufacturer list, or hold for technician review.`
        : `Nothing is recorded for ${season}. Check the current manufacturer list, or hold for technician review.`,
      outdated: older,
      reason: older ? `Binding record is outdated (last ${older.season})` : `No ${season} record for this binding`,
    }
  }
  const indem = indemnityConfirmed(entry)
  const policy = policyConfirmed(entry)
  if (entry.eligibility === 'ineligible' && policy)
    return { signal: 'red', headline: 'Ineligible', detail: entry.rejectionReason || 'Ineligible under verified program policy.', entry, reason: `Binding ineligible — ${entry.rejectionReason}` }
  if (entry.indemnification === 'not-indemnified' && indem)
    return {
      signal: 'red',
      headline: 'Not indemnified',
      detail: entry.rejectionReason || `Confirmed non-indemnified for ${season}.`,
      entry,
      reason: `Binding confirmed non-indemnified for ${season}`,
    }
  if (entry.eligibility === 'ineligible')
    return { signal: 'amber', headline: 'Unverified rejection', detail: 'Marked ineligible, but the program policy behind it isn’t confirmed. Hold for technician review.', entry, reason: 'Binding marked ineligible without a confirmed policy source' }
  if (!indem)
    return {
      signal: 'amber',
      headline: 'Unverified',
      detail: 'This record isn’t confirmed against an authorized source. Check the manufacturer list, or hold for technician review.',
      entry,
      reason: 'Binding record unverified',
    }
  if (entry.indemnification === 'unknown')
    return { signal: 'amber', headline: 'Indemnification unknown', detail: 'Check the current manufacturer list, or hold for technician review.', entry, reason: 'Binding indemnification unknown' }
  if (entry.eligibility === 'review')
    return { signal: 'amber', headline: 'Technician review', detail: entry.rejectionReason || 'Program policy calls for technician review.', entry, reason: 'Binding needs technician review' }
  return { signal: 'green', headline: `On the ${season} list`, detail: CONTINUE, entry, reason: `Binding on the ${season} indemnification list` }
}

/** The outcome when a search finds nothing: never treated as non-indemnified. */
export const NOT_FOUND_SIGNAL: Omit<BindingSignal, 'entry'> = {
  signal: 'amber',
  headline: 'Not in the reference',
  detail: 'Not finding it here does not mean it is non-indemnified. Check the current manufacturer list, or hold for technician review.',
  reason: 'Binding not found in the reference (not a rejection)',
}

/** Bindings marked as common rejects that are confirmed RED this season. */
export function commonRejects(list: BindingRecord[], season: string) {
  return list.filter((b) => b.commonReject && bindingSignal(b, season).signal === 'red')
}

/* ------------------------------------------------------------------ */
/* Bulk import of a manufacturer list                                 */
/* ------------------------------------------------------------------ */
export interface ImportRow {
  manufacturer: string
  model: string
  aliases: string[]
  indemnification: Indemnification
}

export interface ListImport {
  season: string
  /** What the list says about the models on it. */
  listStatus: 'indemnified' | 'not-indemnified'
  source: ScreeningSource
  verifiedOn: string
  rows: ImportRow[]
}

export interface ImportParse {
  rows: { line: number; row?: ImportRow; error?: string }[]
  mode: 'csv' | 'lines'
}

const COLS = {
  manufacturer: ['manufacturer', 'brand', 'make', 'mfr'],
  model: ['model', 'binding', 'name', 'model name'],
  aliases: ['aliases', 'alias', 'also known as', 'other names', 'aka'],
  status: ['status', 'indemnification', 'indemnified'],
}

/**
 * Reads pasted list text: a CSV with a header row (manufacturer, model,
 * aliases separated by ; or |, optional status), or plain lines — one model
 * per line, e.g. copied from a PDF — using the manufacturer given.
 */
export function parseBindingList(input: string, defaults: { manufacturer?: string; listStatus: 'indemnified' | 'not-indemnified' }): ImportParse {
  const table = parseCsv(input)
  if (!table.length) return { rows: [], mode: 'lines' }
  const header = table[0].map((h) => h.trim().toLowerCase())
  const col = (names: string[]) => header.findIndex((h) => names.includes(h))
  const mi = col(COLS.model)
  const statusOf = (v: string): Indemnification | null => {
    const s = norm(v)
    if (!s) return defaults.listStatus
    if (['indemnified', 'yes', 'y', 'listed', 'on list'].includes(s)) return 'indemnified'
    if (['not indemnified', 'non indemnified', 'no', 'n', 'not listed', 'removed', 'nonindemnified'].includes(s)) return 'not-indemnified'
    if (['unknown', 'unsure', ''].includes(s)) return 'unknown'
    return null
  }
  const dm = line(defaults.manufacturer, 60)
  if (mi >= 0) {
    const ma = col(COLS.manufacturer)
    const al = col(COLS.aliases)
    const st = col(COLS.status)
    return {
      mode: 'csv',
      rows: table.slice(1).map((r, i) => {
        const ln = i + 2
        const manufacturer = line(ma >= 0 ? r[ma] : '', 60) || dm
        const model = line(r[mi], 120)
        if (!manufacturer) return { line: ln, error: 'No manufacturer (add a column, or set one for the whole list)' }
        if (!model) return { line: ln, error: 'No model' }
        const indemnification = statusOf(st >= 0 ? r[st] ?? '' : '')
        if (!indemnification) return { line: ln, error: `Status “${r[st]}” isn’t indemnified or not indemnified` }
        const aliases = al >= 0 ? (r[al] || '').split(/[;|]/).map((a) => line(a, 120)).filter(Boolean) : []
        return { line: ln, row: { manufacturer, model, aliases, indemnification } }
      }),
    }
  }
  // One model per line.
  const lines = input
    .replace(/^﻿/, '')
    .split(/\r\n|\r|\n/)
    .map((l) => line(l.replace(/^[\s•·\-*–]+/, ''), 120))
  return {
    mode: 'lines',
    rows: lines
      .map((model, i) => ({ model, i }))
      .filter((x) => x.model)
      .map(({ model, i }) =>
        dm ? { line: i + 1, row: { manufacturer: dm, model, aliases: [], indemnification: defaults.listStatus } } : { line: i + 1, error: 'Set the manufacturer for this list' },
      ),
  }
}

/**
 * Applies a list to the existing bindings: matched by manufacturer + model or
 * alias, a new binding otherwise. Only the imported season's indemnification,
 * source and verified date change; eligibility, the policy source, reasons,
 * notes, photos and every other season are kept. Unlisted bindings are never
 * touched — an import can't make anything non-indemnified by omission.
 */
export function mergeListImport(
  existing: BindingRecord[],
  imp: ListImport,
): { changed: (Omit<BindingRecord, 'id'> & { id?: string })[]; added: number; updated: number } {
  const byKey = new Map<string, BindingRecord | (Omit<BindingRecord, 'id'> & { id?: string })>()
  for (const b of existing) for (const k of bindingKeys(b)) if (!byKey.has(k)) byKey.set(k, b)
  const touched = new Map<object, Omit<BindingRecord, 'id'> & { id?: string }>()
  let added = 0
  let updated = 0
  for (const row of imp.rows) {
    const keys = bindingKeys(row)
    const found = keys.map((k) => byKey.get(k)).find(Boolean)
    const base = found ? touched.get(found) ?? structuredClone(found) : null
    const b: Omit<BindingRecord, 'id'> & { id?: string } = base ?? {
      kind: 'binding',
      manufacturer: row.manufacturer,
      model: row.model,
      aliases: [],
      photos: [],
      commonReject: false,
      seasons: [],
    }
    if (!found) added++
    else if (!touched.has(found)) updated++
    const names = new Set([norm(b.model), ...b.aliases.map(norm)])
    for (const a of [row.model, ...row.aliases]) if (!names.has(norm(a))) (b.aliases.push(a), names.add(norm(a)))
    const prev = b.seasons.find((s) => s.season === imp.season)
    const entry: BindingSeason = {
      ...(prev ?? { season: imp.season, eligibility: 'unknown' as Eligibility }),
      season: imp.season,
      indemnification: row.indemnification,
      source: imp.source,
      verifiedOn: imp.verifiedOn,
    }
    b.seasons = [entry, ...b.seasons.filter((s) => s.season !== imp.season)].sort(bySeasonDesc)
    const key = found ?? b
    touched.set(key, b)
    for (const k of bindingKeys(b)) if (!byKey.has(k)) byKey.set(k, key as any)
  }
  return { changed: [...touched.values()], added, updated }
}

export const IMPORT_LIMIT = 3000

/* ------------------------------------------------------------------ */
/* The screening checklist                                            */
/* ------------------------------------------------------------------ */
export type CheckAnswer = 'ok' | 'unsure' | 'fail' | 'na'
export type Outcome = 'continue' | 'hold' | 'ineligible'

export const OUTCOME_LABEL: Record<Outcome, string> = {
  continue: 'Continue required inspection',
  hold: 'Hold for technician review',
  ineligible: 'Ineligible under verified program policy',
}

export interface Screening {
  v: 1
  id: string
  startedAt: string
  /** The binding check: a reference record, "not found", or no binding on this item. */
  binding?: { kind: 'record'; id: string; label: string } | { kind: 'not-found'; query: string } | { kind: 'none' }
  checks: Partial<Record<BootTopic, CheckAnswer>>
  outcome?: { value: Outcome; at: string; reasons: string[] }
}

export function emptyScreening(): Screening {
  return { v: 1, id: `scr-${Date.now().toString(36)}`, startedAt: new Date().toISOString(), checks: {} }
}

export function reviveScreening(raw: unknown): Screening | null {
  if (!raw || typeof raw !== 'object') return null
  const s = raw as Screening
  if (s.v !== 1 || typeof s.id !== 'string' || !s.checks || typeof s.checks !== 'object') return null
  const checks: Screening['checks'] = {}
  for (const t of TOPICS) {
    const a = (s.checks as any)[t]
    if (['ok', 'unsure', 'fail', 'na'].includes(a)) checks[t] = a
  }
  const b = s.binding as any
  const binding =
    b?.kind === 'record' && typeof b.id === 'string' ? { kind: 'record' as const, id: b.id, label: String(b.label || '') } : b?.kind === 'not-found' ? { kind: 'not-found' as const, query: String(b.query || '') } : b?.kind === 'none' ? { kind: 'none' as const } : undefined
  const o = s.outcome as any
  const outcome = o && ['continue', 'hold', 'ineligible'].includes(o.value) ? { value: o.value as Outcome, at: String(o.at), reasons: Array.isArray(o.reasons) ? o.reasons.map(String) : [] } : undefined
  return { v: 1, id: s.id, startedAt: String(s.startedAt), binding, checks, outcome }
}

export interface ScreeningAssessment {
  /** Outcomes the staff member may record. Hold is always allowed. */
  allowed: Record<Outcome, boolean>
  /** The most cautious outcome the answers support. */
  suggested: Outcome
  /** Why each restricted outcome isn't available. */
  why: Partial<Record<Outcome, string>>
  /** Verified grounds for ineligibility. */
  grounds: string[]
  /** Items that call for a technician. */
  holds: string[]
  /** Checks not answered yet. */
  open: string[]
}

/**
 * What the answers support. Deliberately conservative:
 *  - Ineligible only with a verified basis — a RED binding, or a "fails"
 *    answer on a check that has a confirmed unacceptable reference.
 *  - Continue only when the binding is GREEN (or there is none) and every
 *    check is answered OK or not applicable.
 *  - Hold is always available.
 */
export function assessScreening(s: Screening, bindings: BindingRecord[], boots: BootReference[], season: string): ScreeningAssessment {
  const grounds: string[] = []
  const holds: string[] = []
  const open: string[] = []
  if (!s.binding) open.push('Binding')
  else if (s.binding.kind === 'not-found') holds.push(NOT_FOUND_SIGNAL.reason)
  else if (s.binding.kind === 'record') {
    const binding = s.binding
    const rec = bindings.find((b) => b.id === binding.id)
    if (!rec) holds.push('Binding record no longer in the reference')
    else {
      const sig = bindingSignal(rec, season)
      if (sig.signal === 'red') grounds.push(`${bindingName(rec)}: ${sig.reason.replace(/^Binding /, '')}`)
      else if (sig.signal === 'amber') holds.push(`${bindingName(rec)}: ${sig.reason.replace(/^Binding /, '')}`)
    }
  }
  for (const t of BOOT_TOPICS) {
    const a = s.checks[t.id]
    if (!a) open.push(t.short)
    else if (a === 'unsure') holds.push(`${t.label}: unsure`)
    else if (a === 'fail') {
      const verified = boots.some((r) => r.topic === t.id && r.condition === 'unacceptable' && bootConfirmed(r))
      if (verified) grounds.push(`${t.label}: matches a verified unacceptable reference`)
      else holds.push(`${t.label}: looks unacceptable, but no verified criterion is recorded`)
    }
  }
  const why: ScreeningAssessment['why'] = {}
  if (!grounds.length) why.ineligible = 'Needs a verified basis: a red binding, or a failed check with a confirmed unacceptable reference.'
  if (grounds.length) why.continue = 'A verified rejection was found.'
  else if (holds.length) why.continue = 'Something needs a technician first.'
  else if (open.length) why.continue = `Answer every check first — ${open.length} still open.`
  const allowed = { continue: !why.continue, hold: true, ineligible: grounds.length > 0 }
  const suggested: Outcome = grounds.length ? 'ineligible' : holds.length || open.length ? 'hold' : 'continue'
  return { allowed, suggested, why, grounds, holds, open }
}

/** Plain text for pasting into a note. No customer details are ever collected. */
export function screeningSummary(s: Screening, a: ScreeningAssessment, season: string): string {
  const o = s.outcome
  const lines = [
    `JR Trades equipment screening (preliminary) — ${o ? OUTCOME_LABEL[o.value] : 'not recorded'}`,
    `${new Date(o?.at || s.startedAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })} · reference season ${season}`,
  ]
  if (a.grounds.length) lines.push('', 'Verified grounds:', ...a.grounds.map((g) => `• ${g}`))
  if (a.holds.length) lines.push('', 'For technician review:', ...a.holds.map((g) => `• ${g}`))
  lines.push('', 'A preliminary screening aid only — not a substitute for the required technical inspection, testing or qualified technician approval.')
  return lines.join('\n')
}

export { localToday }
