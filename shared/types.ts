/**
 * EPIC MOUNTAIN OPS — content model.
 *
 * Every piece of content is an Entity. Entities reference each other by id
 * (never by copying text), so one system can support many workflows, one
 * glossary term can appear in many steps, and one image can support many
 * explanations.
 *
 * Organization and User are implicit for the single-owner first release:
 * the organization is the app itself, and the owner is whoever holds the
 * edit key. `createdBy` / `updatedBy` fields are reserved so a multi-user
 * upgrade can populate them without a schema change.
 */

export type Status = 'verified' | 'observed' | 'unverified' | 'outdated'

export const STATUSES: Status[] = ['verified', 'observed', 'unverified', 'outdated']

export type EntityType =
  | 'department'
  | 'workflow'
  | 'system'
  | 'equipment'
  | 'glossary'
  | 'note'
  | 'source'
  | 'answer'
  | 'program'

export interface BaseEntity {
  id: string
  type: EntityType
  title: string
  status: Status
  summary?: string
  notes?: string
  /** Free-text source/reference (e.g. "Shown by shop lead, 11/2"). */
  source?: string
  /** Structured sources. */
  sourceIds?: string[]
  imageIds?: string[]
  /** Marks starter/placeholder content that is NOT an official procedure. */
  illustrative?: boolean
  createdAt: string
  updatedAt: string
  lastVerifiedAt?: string
  /** Revision number, incremented by the server on every save. */
  rev?: number
  createdBy?: string
  updatedBy?: string
}

export type AccentKey = 'brass' | 'glacier' | 'forest' | 'signal' | 'slate' | 'lichen'

export interface DepartmentSection {
  id: string
  title: string
  description?: string
  workflowIds: string[]
}

export interface Department extends BaseEntity {
  type: 'department'
  code: string
  accent: AccentKey
  /** Optional emblem artwork (falls back to one matched by department code). */
  emblem?: 'ski' | 'snb' | 'jrt' | 'none'
  tagline?: string
  description?: string
  sections: DepartmentSection[]
  responsibilities: string[]
  systemIds?: string[]
  equipmentIds?: string[]
  order: number
}

export type NodeKind =
  | 'start'
  | 'step'
  | 'decision'
  | 'warning'
  | 'parallel'
  | 'link'
  | 'unknown'
  | 'end'

/**
 * Short provenance-labelled notes attached to a step, so field knowledge,
 * published policy and safety reminders never blur together:
 *  - tip       employee pro tip from the floor (first-hand field note)
 *  - estimate  an employee-reported figure (price, time…) — unverified
 *  - published something an official public page states — confirm before quoting
 *  - safety    a safety-critical reminder
 */
export type CalloutKind = 'tip' | 'estimate' | 'published' | 'safety'

export interface Callout {
  kind: CalloutKind
  text: string
  /** Optional https link (e.g. the published page). */
  url?: string
  urlLabel?: string
}

/** Body landmarks used by visual sizing references, from lowest to highest. */
export type BodyLandmark = 'chest' | 'collarbone' | 'chin' | 'nose' | 'eyes' | 'forehead' | 'top'

/** One band of a visual sizing reference (e.g. ski length by ability). */
export interface SizingBand {
  label: string
  from: BodyLandmark
  to: BodyLandmark
}

export interface FlowNode {
  id: string
  kind: NodeKind
  label: string
  x?: number
  y?: number
  /** 2. What happens */
  what?: string
  /** 3. Why it happens */
  why?: string
  /** 4. Who is responsible */
  who?: string
  /** 5. Systems / equipment involved */
  systemIds?: string[]
  equipmentIds?: string[]
  /** 6. Information required */
  info?: string
  /** 7. What happens next (free text; outgoing connections are shown automatically) */
  next?: string
  /** 8. Common mistakes */
  mistakes?: string
  /** 9. Important considerations */
  considerations?: string
  /** 10. Related workflows */
  relatedWorkflowIds?: string[]
  /** 11. Reference screenshots */
  imageIds?: string[]
  /** For `link` nodes: the workflow this step hands off to. */
  linkWorkflowId?: string
  /** For `link` nodes: show the linked workflow inline in the field guide (shared sub-procedures). */
  embed?: boolean
  status?: Status
  /** Stage this step belongs to; the field guide groups steps into numbered stages. */
  phase?: string
  /** Safety-critical step: follow approved procedures only. */
  critical?: boolean
  callouts?: Callout[]
  /** Visual sizing reference shown with the step. */
  sizing?: SizingBand[]
}

export type EdgeKind = 'normal' | 'yes' | 'no' | 'branch' | 'loop'

export interface FlowEdge {
  id: string
  source: string
  target: string
  label?: string
  kind?: EdgeKind
}

export interface Workflow extends BaseEntity {
  type: 'workflow'
  code?: string
  departmentIds: string[]
  systemIds: string[]
  equipmentIds: string[]
  trigger?: string
  outcome?: string
  nodes: FlowNode[]
  edges: FlowEdge[]
  /** Layout direction preference. */
  direction?: 'TB' | 'LR'
  /** Which view opens first (the map, or the step-by-step field guide). */
  defaultView?: 'map' | 'guide'
}

export type SystemKind = 'software' | 'program' | 'tool' | 'reference' | 'process'

export interface System extends BaseEntity {
  type: 'system'
  kind: SystemKind
  description?: string
  purpose?: string
  departmentIds: string[]
  inputs: string[]
  outputs: string[]
  whenUsed?: string
}

export interface Equipment extends BaseEntity {
  type: 'equipment'
  category?: string
  description?: string
  departmentIds: string[]
  systemIds?: string[]
}

export type GlossaryKind = 'acronym' | 'equipment' | 'department' | 'software' | 'process' | 'general'

export interface GlossaryEntry extends BaseEntity {
  type: 'glossary'
  kind: GlossaryKind
  definition: string
  aka: string[]
  departmentIds: string[]
  systemIds: string[]
  workflowIds: string[]
}

export interface EntityRef {
  type: EntityType
  id: string
  nodeId?: string
}

export interface Note extends BaseEntity {
  type: 'note'
  kind: 'observation' | 'question'
  body?: string
  links: EntityRef[]
  resolved?: boolean
  answer?: string
}

export type SourceKind = 'document' | 'training' | 'demonstration' | 'verbal' | 'screenshot' | 'firsthand' | 'other'

export interface Source extends BaseEntity {
  type: 'source'
  kind: SourceKind
  description?: string
  date?: string
  authorized?: boolean
  /** Link to the source when it is a public page or document (https only). */
  url?: string
}

/**
 * One plain-English question with a standardized answer: what an employee
 * needs with a customer in front of them. Answers link to departments,
 * workflow steps, glossary terms and sources — they never copy them, so
 * several navigation paths can lead to the same record.
 *
 * `title` is the question as employees would ask it.
 */
export interface Answer extends BaseEntity {
  type: 'answer'
  /** The immediate, concise answer (1–3 sentences). */
  answer: string
  /** Other ways people ask it — searchable. */
  aka: string[]
  rules?: string[]
  exclusions?: string[]
  exceptions?: string[]
  nextSteps?: string[]
  /** Suggested customer-facing wording. Shown only once the answer is Verified. */
  sayThis?: string
  /** What to do when this doesn't cover the situation. */
  escalation?: string
  departmentIds: string[]
  /**
   * Programs this answer relies on. Its displayed trust is the weaker of its
   * own status and the status of each program's current terms.
   */
  programIds?: string[]
  /** Workflows, individual steps, systems, glossary terms, other answers. */
  links: EntityRef[]
}

/**
 * A program, season or promotion: Junior Trade, season rentals, pass holder
 * benefits, Black Friday. What changes from season to season lives in its
 * terms — one per season or run — so last season's rules are kept, never
 * overwritten. Whether a program is running is worked out from the dates
 * (shared/programs.ts → lifecycle), never stored.
 */
export type ProgramKind = 'permanent' | 'seasonal' | 'promotion'

export interface ProgramTerm {
  /** e.g. "2026-27", "bf-2026". */
  id: string
  /** "2026–27 season", "Black Friday 2026". */
  label: string
  /** Inclusive America/Denver calendar dates. Missing = open-ended. */
  from?: string
  to?: string
  /** Who qualifies. */
  eligibility?: string
  rules: string[]
  exclusions: string[]
  status: Status
  source?: string
  sourceIds?: string[]
  lastVerifiedAt?: string
}

export interface Program extends BaseEntity {
  type: 'program'
  kind: ProgramKind
  description?: string
  /** Where it applies (empty = everywhere). */
  departmentIds: string[]
  /** Free-text store labels, e.g. "All seven stores", "Not Frisco". */
  locations?: string
  /** A window that comes back every year, as MM-DD (it may wrap the new year). */
  recurStart?: string
  recurEnd?: string
  /** Days before the window opens that Review asks for the new season's terms. Default 30. */
  reviewLeadDays?: number
  terms: ProgramTerm[]
  workflowIds?: string[]
}

export type Entity = Department | Workflow | System | Equipment | GlossaryEntry | Note | Source | Answer | Program

export interface ImageMeta {
  id: string
  mime: string
  width?: number
  height?: number
  bytes?: number
  caption?: string
  createdAt: string
}

export interface ContentPayload {
  entities: Entity[]
  images: ImageMeta[]
  serverTime: string
  editable: boolean
  /** True when the server runs in private mode (reads need the key or a read session). */
  private?: boolean
  /** True when the request was signed in with the owner's passkey session. */
  owner?: boolean
}

export interface VersionRecord {
  id: number
  entityId: string
  action: 'create' | 'update' | 'delete' | 'restore' | 'seed'
  note?: string
  createdAt: string
  data: Entity
}
