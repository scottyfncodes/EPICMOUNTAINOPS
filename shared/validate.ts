/**
 * Content integrity rules shared by the API (authoritative) and the client
 * (early feedback). Pure functions — unit tested in tests/unit.
 */
import { validateProgram } from './programs.js'
import type { BodyLandmark, CalloutKind, Entity, EntityType, FlowEdge, FlowNode, NodeKind, Source, Status, Workflow } from './types'

export const ENTITY_TYPES: EntityType[] = ['department', 'workflow', 'system', 'equipment', 'glossary', 'note', 'source', 'answer', 'program']
export const STATUS_VALUES: Status[] = ['verified', 'observed', 'unverified', 'outdated']
export const NODE_KINDS: NodeKind[] = ['start', 'step', 'decision', 'warning', 'parallel', 'link', 'unknown', 'end']
export const CALLOUT_KINDS: CalloutKind[] = ['tip', 'estimate', 'published', 'safety']
/** Lowest to highest — order matters for sizing references. */
export const BODY_LANDMARKS: BodyLandmark[] = ['chest', 'collarbone', 'chin', 'nose', 'eyes', 'forehead', 'top']
export const ID_RE = /^[a-z0-9][a-z0-9_-]{0,79}$/i
export const MAX_NODES = 400

export class ValidationError extends Error {}

const isStr = (v: unknown): v is string => typeof v === 'string'

/** Verified must always be traceable to a source; nothing is promoted implicitly. */
export function hasSource(e: Pick<Entity, 'source' | 'sourceIds'>) {
  return Boolean((e.source && e.source.trim()) || (e.sourceIds && e.sourceIds.length))
}

/**
 * Verified means "confirmed against an authorized source". A written reference
 * counts (e.g. "Rental training manual, p.12"); a linked Source only counts when
 * it is marked authorized — so placeholder sources can never verify content.
 */
export function verificationProblem(
  e: Pick<Entity, 'type' | 'status' | 'source' | 'sourceIds'>,
  lookupSource: (id: string) => Pick<Source, 'authorized'> | undefined,
): string | null {
  if (e.status !== 'verified' || e.type === 'source') return null
  if (e.source && e.source.trim()) return null
  const linked = (e.sourceIds || []).map(lookupSource).filter(Boolean) as Pick<Source, 'authorized'>[]
  if (linked.some((s) => s.authorized)) return null
  return linked.length
    ? 'Verified needs an authorized source — the linked source isn’t marked as authorized. Describe the authorized source you confirmed it against.'
    : 'Verified items need a source or reference.'
}

export function validateWorkflowGraph(nodes: FlowNode[], edges: FlowEdge[]): string | null {
  if (!Array.isArray(nodes) || !Array.isArray(edges)) return 'Workflow steps are malformed.'
  if (nodes.length > MAX_NODES) return `A workflow can hold at most ${MAX_NODES} steps.`
  const ids = new Set<string>()
  for (const n of nodes) {
    if (!n || !isStr(n.id) || !n.id) return 'Every step needs an id.'
    if (ids.has(n.id)) return `Two steps share the id “${n.id}”.`
    ids.add(n.id)
    if (!NODE_KINDS.includes(n.kind)) return `Step “${n.label}” has an unknown shape.`
    if (!isStr(n.label) || !n.label.trim()) return 'Every step needs a name.'
    if (n.label.length > 300) return 'A step name is too long.'
    if (n.status !== undefined && !STATUS_VALUES.includes(n.status)) return `Step “${n.label}” has an invalid status.`
    if (n.phase !== undefined && (!isStr(n.phase) || n.phase.length > 80)) return `Step “${n.label}” has an invalid stage name.`
    if (n.callouts !== undefined) {
      if (!Array.isArray(n.callouts) || n.callouts.length > 12) return `Step “${n.label}” has too many callouts.`
      for (const c of n.callouts) {
        if (!c || !CALLOUT_KINDS.includes(c.kind)) return `A callout on “${n.label}” has an unknown type.`
        if (!isStr(c.text) || !c.text.trim() || c.text.length > 1000) return `A callout on “${n.label}” needs text (up to 1000 characters).`
        if (c.url !== undefined && c.url !== '' && !isSafeUrl(c.url)) return `A callout link on “${n.label}” must be a full https:// address.`
      }
    }
    if (n.sizing !== undefined) {
      if (!Array.isArray(n.sizing) || n.sizing.length > 8) return `Step “${n.label}” has an invalid sizing reference.`
      for (const b of n.sizing) {
        if (!b || !isStr(b.label) || !b.label.trim()) return `A sizing band on “${n.label}” needs a label.`
        const lo = BODY_LANDMARKS.indexOf(b.from)
        const hi = BODY_LANDMARKS.indexOf(b.to)
        if (lo < 0 || hi < 0 || lo >= hi) return `Sizing band “${b.label}” must run from a lower to a higher landmark.`
      }
    }
  }
  const edgeIds = new Set<string>()
  for (const e of edges) {
    if (!e || !isStr(e.id) || !e.id) return 'Every connection needs an id.'
    if (edgeIds.has(e.id)) return 'Two connections share the same id.'
    edgeIds.add(e.id)
    if (!ids.has(e.source) || !ids.has(e.target)) return 'A connection points to a step that no longer exists.'
    if (e.source === e.target) return 'A step cannot connect to itself.'
  }
  return null
}

/** External links are https only — never javascript:, data: or plain http. */
export function isSafeUrl(url: unknown): url is string {
  if (!isStr(url) || url.length > 500) return false
  try {
    return new URL(url).protocol === 'https:'
  } catch {
    return false
  }
}

/** Throws ValidationError with a user-readable message. */
export function validateEntityShape(input: unknown): Entity {
  const e = input as Record<string, any>
  if (!e || typeof e !== 'object' || Array.isArray(e)) throw new ValidationError('Missing entity.')
  if (!ENTITY_TYPES.includes(e.type)) throw new ValidationError('Unknown entity type.')
  if (!isStr(e.id) || !ID_RE.test(e.id)) throw new ValidationError('Invalid id.')
  if (!isStr(e.title) || !e.title.trim()) throw new ValidationError('A title is required.')
  if (e.title.length > 300) throw new ValidationError('Title is too long.')
  if (!STATUS_VALUES.includes(e.status)) throw new ValidationError('Invalid status.')
  if (e.status === 'verified' && e.type !== 'source' && !hasSource(e as Entity))
    throw new ValidationError('Verified items need a source or reference.')
  if (e.type === 'workflow') {
    const problem = validateWorkflowGraph((e as Workflow).nodes, (e as Workflow).edges)
    if (problem) throw new ValidationError(problem)
  }
  if (e.type === 'answer') {
    const problem = validateAnswer(e)
    if (problem) throw new ValidationError(problem)
  }
  if (e.type === 'program') {
    // Form fields arrive as text: blank means "not set", digits mean a number.
    for (const f of ['recurStart', 'recurEnd', 'locations', 'description'] as const) if (e[f] === '') delete e[f]
    if (e.reviewLeadDays === '' || e.reviewLeadDays === null) delete e.reviewLeadDays
    else if (isStr(e.reviewLeadDays) && /^\d+$/.test(e.reviewLeadDays.trim())) e.reviewLeadDays = Number(e.reviewLeadDays)
    const problem = validateProgram(e)
    if (problem) throw new ValidationError(problem)
    for (const t of e.terms)
      if (t.status === 'verified' && !hasSource(t)) throw new ValidationError(`“${t.label}”: verified terms need a source or reference.`)
  }
  if (e.type === 'source' && e.url !== undefined && e.url !== '' && !isSafeUrl(e.url)) throw new ValidationError('A source link must be a full https:// address.')
  if (JSON.stringify(e).length > 1_000_000) throw new ValidationError('Entity is too large.')
  return e as Entity
}

export const ANSWER_MAX = 600
const ANSWER_LISTS = ['aka', 'rules', 'exclusions', 'exceptions', 'nextSteps'] as const

/** An answer must lead with a short answer; every list is short plain text. */
export function validateAnswer(e: Record<string, any>): string | null {
  if (!isStr(e.answer) || !e.answer.trim()) return 'An answer needs the answer itself.'
  if (e.answer.length > ANSWER_MAX) return `Keep the answer under ${ANSWER_MAX} characters — put detail in rules, exceptions or next steps.`
  for (const f of ANSWER_LISTS) {
    const v = e[f]
    if (v === undefined) continue
    if (!Array.isArray(v) || v.length > 20 || v.some((x) => !isStr(x) || x.length > 500)) return `“${f}” must be a short list of plain text.`
  }
  for (const f of ['sayThis', 'escalation'] as const)
    if (e[f] !== undefined && (!isStr(e[f]) || e[f].length > 1000)) return `“${f}” is too long.`
  if (!Array.isArray(e.departmentIds) || e.departmentIds.some((x: unknown) => !isStr(x))) return 'Departments are malformed.'
  if (!Array.isArray(e.links) || e.links.length > 40) return 'Links are malformed.'
  for (const l of e.links) if (!l || !ENTITY_TYPES.includes(l.type) || !isStr(l.id)) return 'A link points to an unknown kind of item.'
  return null
}

/* ------------------------------------------------------------------ */
/* Cross-reference integrity (used by the Review → Integrity report)   */
/* ------------------------------------------------------------------ */
export interface IntegrityIssue {
  entityId: string
  nodeId?: string
  kind: 'missing-ref' | 'missing-link' | 'missing-image' | 'orphan-step'
  detail: string
}

const REF_FIELDS = ['departmentIds', 'systemIds', 'equipmentIds', 'workflowIds', 'sourceIds', 'programIds'] as const

export function integrityReport(entities: Entity[], imageIds: Set<string>): IntegrityIssue[] {
  const byId = new Map(entities.map((e) => [e.id, e]))
  const out: IntegrityIssue[] = []
  const checkRefs = (owner: Entity, obj: Record<string, any>, nodeId?: string) => {
    for (const f of [...REF_FIELDS, 'relatedWorkflowIds'] as const) {
      for (const id of (obj[f] as string[] | undefined) || [])
        if (!byId.has(id)) out.push({ entityId: owner.id, nodeId, kind: 'missing-ref', detail: `${f} → ${id}` })
    }
    for (const img of (obj.imageIds as string[] | undefined) || [])
      if (!imageIds.has(img)) out.push({ entityId: owner.id, nodeId, kind: 'missing-image', detail: img })
  }
  for (const e of entities) {
    checkRefs(e, e as any)
    if (e.type === 'department')
      for (const s of e.sections)
        for (const w of s.workflowIds) if (!byId.has(w)) out.push({ entityId: e.id, kind: 'missing-ref', detail: `section “${s.title}” → ${w}` })
    if (e.type === 'program')
      for (const t of e.terms)
        for (const id of t.sourceIds || []) if (!byId.has(id)) out.push({ entityId: e.id, kind: 'missing-ref', detail: `term “${t.label}” → ${id}` })
    if (e.type === 'note' || e.type === 'answer')
      for (const l of e.links) {
        const target = byId.get(l.id)
        if (!target) out.push({ entityId: e.id, kind: 'missing-ref', detail: `${e.type === 'note' ? 'about' : 'link'} → ${l.id}` })
        else if (l.nodeId && (target.type !== 'workflow' || !target.nodes.some((n) => n.id === l.nodeId)))
          out.push({ entityId: e.id, kind: 'missing-ref', detail: `step → ${l.id}#${l.nodeId}` })
      }
    if (e.type === 'workflow') {
      const connected = new Set<string>()
      for (const ed of e.edges) {
        connected.add(ed.source)
        connected.add(ed.target)
      }
      for (const n of e.nodes) {
        checkRefs(e, n as any, n.id)
        if (n.kind === 'link' && (!n.linkWorkflowId || !byId.has(n.linkWorkflowId)))
          out.push({ entityId: e.id, nodeId: n.id, kind: 'missing-link', detail: n.linkWorkflowId || 'no destination chosen' })
        if (e.nodes.length > 1 && !connected.has(n.id)) out.push({ entityId: e.id, nodeId: n.id, kind: 'orphan-step', detail: n.label })
      }
    }
  }
  return out
}
