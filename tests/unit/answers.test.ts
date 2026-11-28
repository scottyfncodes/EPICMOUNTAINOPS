import { describe, expect, it } from 'vitest'
import { SEED_UPDATES, SEED_VERSION, seedEntities } from '../../shared/seed'
import type { Answer, Entity } from '../../shared/types'
import { integrityReport, validateAnswer, validateEntityShape, ValidationError } from '../../shared/validate'
import { parentOf } from '../../src/components/AppShell'
import { trustOf } from '../../src/components/Trust'
import { buildIndex, runSearch } from '../../src/lib/search'
import { buildAtlas } from '../../src/lib/store'

const answers = seedEntities.filter((e): e is Answer => e.type === 'answer')
const byId = new Map(seedEntities.map((e) => [e.id, e]))
const one = () => structuredClone(answers[0])

describe('answer records', () => {
  it('seeds answers and ships them as content v3', () => {
    expect(answers.length).toBeGreaterThanOrEqual(5)
    expect(SEED_VERSION).toBe(3)
    expect(SEED_UPDATES[3].ids.sort()).toEqual(answers.map((a) => a.id).sort())
  })

  it('every seeded answer validates', () => {
    for (const a of answers) expect(() => validateEntityShape(a), a.id).not.toThrow()
  })

  it('needs the answer itself, kept short', () => {
    expect(validateAnswer({ ...one(), answer: '' })).toMatch(/needs the answer/)
    expect(validateAnswer({ ...one(), answer: 'x'.repeat(601) })).toMatch(/under 600/)
    expect(() => validateEntityShape({ ...one(), answer: '  ' })).toThrow(ValidationError)
  })

  it('rejects malformed lists and links', () => {
    expect(validateAnswer({ ...one(), rules: 'not a list' })).toMatch(/rules/)
    expect(validateAnswer({ ...one(), links: [{ type: 'nope', id: 'x' }] })).toMatch(/unknown kind/)
  })

  it('Verified still needs an authorized source', () => {
    expect(() => validateEntityShape({ ...one(), status: 'verified', source: '', sourceIds: [] })).toThrow(/source/)
  })
})

describe('seeded answers are honest', () => {
  it('none is verified and none carries customer wording', () => {
    for (const a of answers) {
      expect(a.status, a.id).not.toBe('verified')
      expect(a.sayThis, a.id).toBeUndefined()
    }
  })

  it('each keeps the provenance of the content it restates', () => {
    for (const a of answers) {
      expect(a.sourceIds?.length, a.id).toBeGreaterThan(0)
      if (a.illustrative) expect(a.sourceIds).toContain('src-starter')
    }
  })

  it('every link resolves, down to the individual step', () => {
    const issues = integrityReport(seedEntities, new Set()).filter((i) => byId.get(i.entityId)?.type === 'answer')
    expect(issues).toEqual([])
    for (const a of answers)
      for (const l of a.links.filter((l) => l.nodeId)) {
        const w = byId.get(l.id) as Entity
        expect(w.type === 'workflow' && w.nodes.some((n) => n.id === l.nodeId), `${a.id} → ${l.id}#${l.nodeId}`).toBe(true)
      }
  })

  it('every answer belongs to at least one department (reachable in two taps)', () => {
    for (const a of answers) {
      expect(a.departmentIds.length, a.id).toBeGreaterThan(0)
      for (const d of a.departmentIds) expect(byId.get(d)?.type, `${a.id} → ${d}`).toBe('department')
    }
  })

  it('integrity flags a link to a step that no longer exists', () => {
    const broken = { ...one(), links: [{ type: 'workflow' as const, id: 'wf-jrt-fitting', nodeId: 'ghost' }] }
    const report = integrityReport([...seedEntities.filter((e) => e.id !== broken.id), broken], new Set())
    expect(report.some((i) => i.entityId === broken.id && i.detail.includes('ghost'))).toBe(true)
  })
})

describe('search puts answers first', () => {
  const index = buildIndex(buildAtlas(seedEntities, []))
  for (const [q, id] of [
    ['out of stock', 'ans-jrt-out-of-stock'],
    ['trade-in', 'ans-jrt-trade-in'],
    ['height', 'ans-jrt-height-weight'],
    ['walk-in', 'ans-ski-where-to-start'],
    ['binding', 'ans-astm-reference'],
  ])
    it(`“${q}” → ${id}`, () => expect(runSearch(index, q)[0]?.id).toBe(id))
})

describe('navigation and trust wording', () => {
  it('Back without history goes to a sensible parent, never out of the app', () => {
    expect(parentOf('/answers/ans-x')).toBe('/')
    expect(parentOf('/departments/dept-ski')).toBe('/')
    expect(parentOf('/glossary/gl-din')).toBe('/glossary')
    expect(parentOf('/equipment/eq-x')).toBe('/systems')
    expect(parentOf('/glossary')).toBe('/explore')
    expect(parentOf('/explore')).toBe('/')
    expect(parentOf('/search')).toBe('/')
  })

  it('collapses four statuses into three employee-facing states, always in words', () => {
    expect(trustOf('verified', '2026-11-03T12:00:00Z').label).toBe('Verified')
    expect(trustOf('observed').label).toMatch(/^Not verified/)
    expect(trustOf('unverified').label).toBe('Not verified')
    expect(trustOf('outdated').label).toBe('Not current')
    for (const s of ['observed', 'unverified'] as const) expect(trustOf(s).detail).toMatch(/lead/)
  })
})
