import { describe, expect, it } from 'vitest'
import {
  compareTerms,
  denverDate,
  draftNextTerm,
  effectiveStatus,
  happeningNow,
  lifecycle,
  rangeText,
  recurringWindow,
  validateProgram,
  whenText,
} from '../../shared/programs'
import { seedEntities } from '../../shared/seed'
import type { Answer, Program, ProgramTerm } from '../../shared/types'
import { integrityReport, validateEntityShape, ValidationError } from '../../shared/validate'
import { buildAtlas } from '../../src/lib/store'
import { buildIndex, runSearch } from '../../src/lib/search'

const T = (t: Partial<ProgramTerm> & { id: string }): ProgramTerm => ({ label: t.id, rules: [], exclusions: [], status: 'verified', sourceIds: ['src-x'], ...t })
const prog = (p: Partial<Program>): Program => ({
  id: 'prog-x',
  type: 'program',
  title: 'X',
  kind: 'promotion',
  status: 'verified',
  createdAt: '',
  updatedAt: '',
  departmentIds: [],
  sourceIds: ['src-x'],
  terms: [],
  ...p,
})

const bf = prog({ terms: [T({ id: 'bf-2026', from: '2026-11-27', to: '2026-11-30' })] })

describe('lifecycle — worked out from dates, never stored', () => {
  it('a verified promotion runs inclusive of both ends, then ends', () => {
    expect(lifecycle(bf, '2026-11-26').state).toBe('upcoming')
    expect(lifecycle(bf, '2026-11-27').state).toBe('active')
    expect(lifecycle(bf, '2026-11-30')).toMatchObject({ state: 'active', daysLeft: 0 })
    expect(lifecycle(bf, '2026-12-01')).toMatchObject({ state: 'expired', last: { id: 'bf-2026' } })
  })

  it('an unconfirmed term is awaiting verification, never running', () => {
    const p = prog({ terms: [T({ id: 'a', from: '2026-11-01', to: '2026-12-31', status: 'unverified' })] })
    expect(lifecycle(p, '2026-11-28')).toMatchObject({ state: 'awaiting', term: { id: 'a' } })
  })

  it('first-hand terms count as running; verified wins when both overlap', () => {
    const p = prog({ terms: [T({ id: 'obs', status: 'observed' }), T({ id: 'ver', from: '2026-01-01' })] })
    expect(lifecycle(p, '2026-11-28').term?.id).toBe('ver')
    expect(lifecycle(prog({ terms: [T({ id: 'obs', status: 'observed' })] }), '2026-11-28').state).toBe('active')
  })

  it('open-ended terms run indefinitely', () => {
    expect(lifecycle(prog({ terms: [T({ id: 'c' })] }), '2030-01-01').state).toBe('active')
  })

  it('a recurring window wraps the new year', () => {
    const p = { recurStart: '10-01', recurEnd: '01-31' }
    expect(recurringWindow(p, '2026-11-28')).toEqual({ from: '2026-10-01', to: '2027-01-31', inside: true })
    expect(recurringWindow(p, '2027-01-15')).toEqual({ from: '2026-10-01', to: '2027-01-31', inside: true })
    expect(recurringWindow(p, '2027-03-01')).toEqual({ from: '2027-10-01', to: '2028-01-31', inside: false })
  })

  it('season prep: no automatic reactivation — the next window asks for terms', () => {
    const tfl = prog({ kind: 'seasonal', recurStart: '10-01', recurEnd: '01-31', terms: [T({ id: '2026-27', from: '2026-10-01', to: '2027-01-31' })] })
    expect(lifecycle(tfl, '2026-11-28').state).toBe('active')
    expect(lifecycle(tfl, '2027-05-01')).toMatchObject({ state: 'dormant', last: { id: '2026-27' } })
    // Within the 30-day lead time: awaiting, with last season kept for reference only.
    expect(lifecycle(tfl, '2027-09-10')).toMatchObject({ state: 'awaiting', needsTerms: true, daysUntil: 21, last: { id: '2026-27' } })
    // The window opens with no confirmed terms: still awaiting, never last season's.
    expect(lifecycle(tfl, '2027-10-05')).toMatchObject({ state: 'awaiting', needsTerms: true })
    expect(lifecycle(tfl, '2027-10-05').term).toBeUndefined()
    // A confirmed term for the next window makes it upcoming, then active.
    const next = { ...tfl, terms: [...tfl.terms, T({ id: '2027-28', from: '2027-10-01', to: '2028-01-31' })] }
    expect(lifecycle(next, '2027-09-10').state).toBe('upcoming')
    expect(lifecycle(next, '2027-10-05').term?.id).toBe('2027-28')
  })

  it('a custom review lead time is respected', () => {
    const p = prog({ kind: 'seasonal', recurStart: '10-01', recurEnd: '01-31', reviewLeadDays: 7, terms: [T({ id: 'old', from: '2026-10-01', to: '2027-01-31' })] })
    expect(lifecycle(p, '2027-09-10').state).toBe('dormant')
    expect(lifecycle(p, '2027-09-25').state).toBe('awaiting')
  })

  it('Home shows running, awaiting and the next two weeks only', () => {
    expect(happeningNow(lifecycle(bf, '2026-11-28'))).toBe(true)
    expect(happeningNow(lifecycle(bf, '2026-11-10'))).toBe(false)
    expect(happeningNow(lifecycle(bf, '2026-11-20'))).toBe(true)
    expect(happeningNow(lifecycle(bf, '2026-12-01'))).toBe(false)
    // A standing program with no end date isn't "happening now" news.
    const standing = prog({ kind: 'permanent', terms: [T({ id: 'current' })] })
    expect(happeningNow(lifecycle(standing, '2026-11-28'), 'permanent')).toBe(false)
    expect(happeningNow(lifecycle(prog({ kind: 'promotion', terms: [T({ id: 'c' })] }), '2026-11-28'), 'promotion')).toBe(true)
  })

  it('says when, in words', () => {
    expect(whenText(lifecycle(bf, '2026-11-28'))).toBe('Ends in 2 days')
    expect(whenText(lifecycle(bf, '2026-11-29'))).toBe('Ends tomorrow')
    expect(whenText(lifecycle(bf, '2026-11-30'))).toBe('Ends today')
    expect(whenText(lifecycle(bf, '2026-11-26'))).toBe('Starts tomorrow')
    expect(whenText(lifecycle(bf, '2026-12-03'))).toBe('Ended Nov 30, 2026')
    expect(rangeText(bf.terms[0])).toBe('Nov 27 – 30, 2026')
    expect(rangeText({ from: '2026-10-01', to: '2027-01-31' })).toBe('Oct 1, 2026 – Jan 31, 2027')
    expect(rangeText({})).toMatch(/no end date/)
  })

  it('uses the Colorado calendar date, not UTC', () => {
    // 11:30 pm in Denver on Nov 30 is already Dec 1 in UTC.
    expect(denverDate('2026-12-01T06:30:00Z')).toBe('2026-11-30')
    expect(denverDate('2026-12-01T07:30:00Z')).toBe('2026-12-01')
  })
})

describe('weakest-link trust', () => {
  const answer = (programIds: string[]): Pick<Answer, 'status' | 'programIds'> => ({ status: 'verified', programIds })
  const get = (p: Program) => (id: string) => (id === p.id ? p : undefined)
  it('a verified answer about a running verified program stays verified', () => {
    expect(effectiveStatus(answer(['prog-x']), get(bf), '2026-11-28')).toBe('verified')
  })
  it('…is not current once the promotion has ended', () => {
    expect(effectiveStatus(answer(['prog-x']), get(bf), '2026-12-01')).toBe('outdated')
  })
  it('…is not verified while the terms it relies on are unconfirmed', () => {
    const draft = prog({ terms: [T({ id: 'd', status: 'unverified' })] })
    expect(effectiveStatus(answer(['prog-x']), get(draft), '2026-11-28')).toBe('unverified')
  })
  it('never raises an answer above its own status', () => {
    expect(effectiveStatus({ status: 'observed', programIds: ['prog-x'] }, get(bf), '2026-11-28')).toBe('observed')
  })
})

describe('compare seasons and drafts', () => {
  const a = T({ id: '2025-26', from: '2025-10-01', to: '2026-01-31', eligibility: 'New bikes', rules: ['Free tune', 'Parts extra'], exclusions: ['Used bikes'] })
  const b = T({ id: '2026-27', from: '2026-10-01', to: '2027-01-31', eligibility: 'New bikes', rules: ['Free tune', 'Parts and labor extra'], exclusions: ['Used bikes', 'Frisco'] })
  it('diffs dates, rules and exclusions line by line', () => {
    const d = compareTerms(a, b)
    expect(d.dates.changed).toBe(true)
    expect(d.eligibility.changed).toBe(false)
    expect(d.rules).toEqual({ added: ['Parts and labor extra'], removed: ['Parts extra'], same: ['Free tune'] })
    expect(d.exclusions.added).toEqual(['Frisco'])
  })

  it('season prep copies the latest term as a new unverified draft for the next window; the old term is untouched', () => {
    const p = prog({ kind: 'seasonal', recurStart: '10-01', recurEnd: '01-31', terms: [b] })
    const draft = draftNextTerm(p, '2027-09-10')
    expect(draft).toMatchObject({ id: '2027-28', label: '2027–28 season', from: '2027-10-01', to: '2028-01-31', status: 'unverified', rules: b.rules })
    expect(draft.rules).not.toBe(b.rules)
    expect(p.terms[0].status).toBe('verified')
  })

  it('a non-recurring promotion drafts the same dates a year on', () => {
    const draft = draftNextTerm(prog({ terms: [T({ id: 'bf-2026', label: 'Black Friday 2026', from: '2026-11-27', to: '2026-11-30' })] }), '2027-11-01')
    expect(draft).toMatchObject({ from: '2027-11-27', to: '2027-11-30', status: 'unverified', label: 'Black Friday 2027' })
  })
})

describe('validation', () => {
  it('rejects malformed programs with readable messages', () => {
    expect(validateProgram({ ...bf, kind: 'nope' })).toMatch(/kind/)
    expect(validateProgram({ ...bf, recurStart: '13-01', recurEnd: '01-31' })).toMatch(/month-day/)
    expect(validateProgram({ ...bf, recurStart: '10-01' })).toMatch(/both/)
    expect(validateProgram({ ...bf, terms: [T({ id: 'a', from: '2026-12-01', to: '2026-11-01' })] })).toMatch(/ends before/)
    expect(validateProgram({ ...bf, terms: [T({ id: 'a' }), T({ id: 'a' })] })).toMatch(/share/)
    expect(validateProgram(bf)).toBeNull()
  })
  it('verified terms need a source', () => {
    expect(() => validateEntityShape({ ...bf, terms: [T({ id: 'a', sourceIds: [], source: undefined })] })).toThrow(ValidationError)
  })
  it('form text is normalised: blank windows dropped, digits become numbers', () => {
    const e = validateEntityShape({ ...bf, recurStart: '', recurEnd: '', reviewLeadDays: '21' }) as Program
    expect(e.recurStart).toBeUndefined()
    expect(e.reviewLeadDays).toBe(21)
  })
})

describe('seeded programs', () => {
  const programs = seedEntities.filter((e): e is Program => e.type === 'program')
  const byId = new Map(seedEntities.map((e) => [e.id, e]))
  it('every program validates and every reference resolves', () => {
    expect(programs.length).toBeGreaterThanOrEqual(6)
    for (const p of programs) expect(() => validateEntityShape(p), p.id).not.toThrow()
    expect(integrityReport(seedEntities, new Set()).filter((i) => i.entityId.startsWith('prog-') || byId.get(i.entityId)?.type === 'answer')).toEqual([])
    for (const a of seedEntities.filter((e): e is Answer => e.type === 'answer'))
      for (const id of a.programIds || []) expect(byId.get(id)?.type, `${a.id} → ${id}`).toBe('program')
  })
  it('on Nov 28, 2026: Black Friday is running and ends in 2 days; on Dec 1 its answer is no longer current', () => {
    const bfp = byId.get('prog-black-friday') as Program
    expect(lifecycle(bfp, '2026-11-28')).toMatchObject({ state: 'active', daysLeft: 2 })
    const ans = byId.get('ans-black-friday') as Answer
    const get = (id: string) => byId.get(id) as Program
    expect(effectiveStatus(ans, get, '2026-11-28')).toBe('verified')
    expect(effectiveStatus(ans, get, '2026-12-01')).toBe('outdated')
  })
  it('search finds programs', () => {
    const ms = buildIndex(buildAtlas(seedEntities, []))
    expect(runSearch(ms, 'tune for life').some((h) => h.id === 'prog-tune-for-life')).toBe(true)
    expect(runSearch(ms, 'black friday')[0]?.id).toMatch(/black-friday/)
  })
})
