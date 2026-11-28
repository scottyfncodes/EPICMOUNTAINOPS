/**
 * Starter content.
 *
 * Everything here is ILLUSTRATIVE scaffolding so the app can be explored on
 * day one. None of it is an official Epic Mountain Gear procedure:
 *  - every item is `illustrative: true` and status `unverified`
 *  - no proprietary software names or capabilities are asserted
 *  - safety-critical work (binding adjustment, release checks) is never
 *    described step-by-step; it is represented as an explicit UNKNOWN step
 *    that must be captured from authorized training.
 */
import type {
  Department,
  EdgeKind,
  Entity,
  Equipment,
  FlowEdge,
  FlowNode,
  GlossaryEntry,
  Note,
  NodeKind,
  Source,
  System,
  Workflow,
  Answer,
  Program,
  ProgramTerm,
} from './types'

const T = '2026-11-04T12:00:00.000Z'
/** Content v2 — Junior Trade employee field notes. */
const T2 = '2026-11-09T12:00:00.000Z'

const base = { status: 'unverified' as const, illustrative: true, createdAt: T, updatedAt: T, sourceIds: ['src-starter'] }
/** First-hand employee field notes: Observed, never Verified, never illustrative. */
const field = { status: 'observed' as const, illustrative: false, createdAt: T2, updatedAt: T2, sourceIds: ['src-jrt-field-notes'] }
const JT_URL = 'https://www.epicmountaingear.com/pages/junior-trade'

function n(id: string, kind: NodeKind, label: string, extra: Partial<FlowNode> = {}): FlowNode {
  return { id, kind, label, ...extra }
}
function e(source: string, target: string, kind: EdgeKind = 'normal', label?: string): FlowEdge {
  return { id: `${source}->${target}`, source, target, kind, ...(label ? { label } : {}) }
}

const ASTM_SAFETY =
  'Safety-critical. Binding testing and documentation follow current approved shop and manufacturer procedures only. This atlas holds no release values, torque specifications, adjustment instructions or test requirements — never use it as that reference.'

const SAFETY =
  'Safety-critical. This app does not describe how to perform this work. Follow only authorized training, manufacturer instructions and the procedures you have been certified on.'

/* ------------------------------------------------------------------ */
/* Sources                                                            */
/* ------------------------------------------------------------------ */
const sources: Source[] = [
  {
    ...base,
    id: 'src-starter',
    type: 'source',
    kind: 'other',
    title: 'Illustrative starter content',
    description:
      'Placeholder structure generated to make the app explorable. Not an official source. Replace or confirm each item with first-hand observation or authorized material.',
    authorized: false,
  },
  {
    ...field,
    id: 'src-jrt-field-notes',
    type: 'source',
    kind: 'firsthand',
    title: 'Employee field notes — Junior Trade counter',
    date: '2026-11-09',
    description:
      'First-hand notes from an employee on how a Junior Trade fitting runs at the counter, with pro tips and approximate prices. Not an official procedure: prices are estimates, and safety-critical work must come from approved training.',
    authorized: false,
  },
  {
    ...field,
    status: 'unverified',
    sourceIds: [],
    id: 'src-jrt-website',
    type: 'source',
    kind: 'document',
    title: 'Junior Trade — public program page',
    url: JT_URL,
    date: '2026-11-09',
    description:
      'The public Junior Trade page describes trade-in credit of 50% of the original purchase price toward larger equipment. Public pages change — confirm eligibility, current pricing and terms in store before quoting them as policy.',
    authorized: false,
  },
]

/* ------------------------------------------------------------------ */
/* Systems & programs — deliberately unnamed                          */
/* ------------------------------------------------------------------ */
const systems: System[] = [
  {
    ...base,
    id: 'sys-reservations',
    type: 'system',
    kind: 'software',
    title: 'Reservation lookup (name TBD)',
    summary: 'Wherever pre-booked rentals are found at the counter.',
    description:
      'Placeholder for the system used to find a customer’s advance reservation. The actual product name, screens and capabilities have not been captured yet.',
    purpose: 'Find and confirm a pre-booked rental.',
    departmentIds: ['dept-ski', 'dept-snowboard'],
    inputs: ['Customer identifier (exact field unknown)'],
    outputs: ['Reservation details (exact contents unknown)'],
    whenUsed: 'At intake, when a customer says they have a reservation.',
  },
  {
    ...base,
    id: 'sys-rental-record',
    type: 'system',
    kind: 'software',
    title: 'Rental transaction record (name TBD)',
    summary: 'Where a rental is created, updated, issued and checked back in.',
    description:
      'Placeholder for the system that holds the rental transaction. It may be the same product as reservation lookup — unconfirmed.',
    purpose: 'Record who has which equipment and its status.',
    departmentIds: ['dept-ski', 'dept-snowboard'],
    inputs: ['Customer information', 'Equipment assigned'],
    outputs: ['Rental record', 'Return / check-in status'],
    whenUsed: 'Intake, issuance and returns.',
  },
  {
    ...base,
    id: 'sys-binding-reference',
    type: 'system',
    kind: 'reference',
    title: 'Binding setting reference (format TBD)',
    summary: 'The authorized reference used to determine binding settings.',
    description:
      'Release settings are determined from an authorized reference (in the industry this may be a chart or software). Which reference is used here, and who may use it, has not been captured. Do not use this app as that reference.',
    purpose: 'Determine binding settings — safety-critical.',
    departmentIds: ['dept-ski', 'dept-jr-trades'],
    inputs: ['Customer details required by the reference (unconfirmed)', 'Boot sole length'],
    outputs: ['Setting determined by the authorized reference'],
    whenUsed: 'Before skis are issued. Exact point in the process unconfirmed.',
  },
  {
    ...base,
    id: 'sys-inventory',
    type: 'system',
    kind: 'software',
    title: 'Equipment inventory tracking (TBD)',
    summary: 'How equipment availability and condition are tracked.',
    description: 'Placeholder. It is unknown whether inventory is tracked in software, on paper, or in the rental system itself.',
    purpose: 'Know what equipment is available, out, or in repair.',
    departmentIds: ['dept-ski', 'dept-snowboard', 'dept-jr-trades'],
    inputs: ['Item status changes'],
    outputs: ['Available / out / in-repair counts'],
    whenUsed: 'Unknown.',
  },
  {
    ...base,
    id: 'sys-repair-tag',
    type: 'system',
    kind: 'process',
    title: 'Repair tag / work order (format TBD)',
    summary: 'How a problem item is flagged and handed to the shop.',
    description: 'Placeholder for the tag, form or digital record used to send equipment for repair.',
    purpose: 'Get damaged equipment out of circulation and to the right technician.',
    departmentIds: ['dept-ski', 'dept-snowboard', 'dept-jr-trades'],
    inputs: ['Item', 'Description of the issue'],
    outputs: ['Item queued for repair'],
    whenUsed: 'When a return or inspection finds an issue.',
  },
  {
    ...field,
    id: 'sys-jrt-checkin',
    type: 'system',
    kind: 'software',
    title: 'Junior Trade check-in computer (name pending identification)',
    summary: 'Where families are checked in and appointments are found.',
    description:
      'The computer system used at the Junior Trade counter to check guests in. Its product name and screens have not been identified yet. Field note: appointment details sometimes include the child’s height and weight, entered by the parent when booking.',
    purpose: 'Check the family in and see what the parent entered when booking.',
    departmentIds: ['dept-jr-trades'],
    inputs: ['Guest / appointment lookup (exact fields not captured)'],
    outputs: ['Checked-in guest', 'Appointment details — sometimes the child’s height and weight'],
    whenUsed: 'Guest arrival, before fitting starts.',
  },
  {
    ...field,
    id: 'sys-jrt-parent-form',
    type: 'system',
    kind: 'software',
    title: 'Parent form on the iPad (app pending identification)',
    summary: 'The paperwork the parent completes on a shop iPad during fitting.',
    description:
      'A form opened on a shop iPad for the parent to complete while the child is fitted; the selected equipment is entered on it afterwards. The app name and the form’s fields have not been identified yet.',
    purpose: 'Collect the parent’s paperwork and record the selected equipment.',
    departmentIds: ['dept-jr-trades'],
    inputs: ['Parent’s details (fields not captured)', 'Selected equipment'],
    outputs: ['Completed parent paperwork'],
    whenUsed: 'Started before boot sizing; finished when the iPad is retrieved and equipment entered.',
  },
  {
    ...field,
    id: 'sys-jrt-astm-record',
    type: 'system',
    kind: 'process',
    title: 'ASTM authorization & signature record (format pending identification)',
    summary: 'Where ASTM authorization, testing documentation and the parent’s final signature are recorded.',
    description:
      'Safety-critical documentation. Whether this is paper, the iPad form or another system has not been identified. Record it exactly as approved procedures require.',
    purpose: 'Document that required binding testing and sign-offs are complete before release.',
    departmentIds: ['dept-jr-trades'],
    inputs: ['ASTM authorization / sign-off', 'Binding test documentation', 'Parent’s final ASTM signature'],
    outputs: ['Complete documentation — required before equipment is released'],
    whenUsed: 'After equipment entry, through to release.',
  },
]

/* ------------------------------------------------------------------ */
/* Equipment — generic industry categories only                       */
/* ------------------------------------------------------------------ */
const eq = (id: string, title: string, category: string, departmentIds: string[], description: string): Equipment => ({
  ...base,
  id,
  type: 'equipment',
  title,
  category,
  departmentIds,
  description,
})

const equipment: Equipment[] = [
  eq('eq-skis', 'Rental skis', 'Ski equipment', ['dept-ski', 'dept-jr-trades'], 'Skis in the rental fleet. Models and sizing ranges not yet captured.'),
  eq('eq-ski-boots', 'Ski boots', 'Ski equipment', ['dept-ski', 'dept-jr-trades'], 'Rental ski boots.'),
  eq('eq-ski-bindings', 'Ski bindings', 'Ski equipment', ['dept-ski', 'dept-jr-trades'], 'Bindings mounted on rental skis. Adjustment is safety-critical.'),
  eq('eq-poles', 'Poles', 'Ski equipment', ['dept-ski'], 'Ski poles.'),
  eq('eq-helmets', 'Helmets', 'Protective', ['dept-ski', 'dept-snowboard'], 'Whether helmets are part of a standard package is unconfirmed.'),
  eq('eq-snowboards', 'Rental snowboards', 'Snowboard equipment', ['dept-snowboard', 'dept-jr-trades'], 'Snowboards in the rental fleet.'),
  eq('eq-snb-boots', 'Snowboard boots', 'Snowboard equipment', ['dept-snowboard', 'dept-jr-trades'], 'Rental snowboard boots.'),
  eq('eq-snb-bindings', 'Snowboard bindings', 'Snowboard equipment', ['dept-snowboard', 'dept-jr-trades'], 'Strap/plate bindings mounted to boards.'),
  eq('eq-foot-measure', 'Foot measuring device', 'Fitting tools', ['dept-ski', 'dept-snowboard'], 'Device used to measure foot length/width. Exact device unconfirmed.'),
  eq('eq-tuning-tools', 'Edge & base tuning tools', 'Shop tools', ['dept-jr-trades'], 'Files, stones, edge guides and similar hand or machine tools. Shop equipment list not yet captured.'),
  eq('eq-wax', 'Wax & waxing iron', 'Shop tools', ['dept-jr-trades'], 'Wax and iron used for base waxing.'),
  { ...eq('eq-ipad', 'Shop iPad', 'Counter devices', ['dept-jr-trades'], 'A shop iPad used for the parent form during Junior Trade fittings.'), ...field, systemIds: ['sys-jrt-parent-form'] },
  eq('eq-base-repair', 'Base repair materials', 'Shop tools', ['dept-jr-trades'], 'Materials for filling base gouges (for example P-tex).'),
]

/* ------------------------------------------------------------------ */
/* Workflows                                                          */
/* ------------------------------------------------------------------ */
const wf = (w: Omit<Workflow, 'type' | 'status' | 'createdAt' | 'updatedAt' | 'illustrative'>): Workflow => ({
  ...base,
  type: 'workflow',
  ...w,
})

const workflows: Workflow[] = [
  /* ---------------- SKI RENTALS ---------------- */
  wf({
    id: 'wf-ski-intake',
    code: 'SKI-01',
    title: 'Customer intake: reservation or walk-in',
    summary: 'From the moment a customer reaches the counter to handing them off for boot fitting.',
    trigger: 'A customer arrives to rent ski equipment.',
    outcome: 'Customer has a rental record with the information needed for fitting.',
    departmentIds: ['dept-ski'],
    systemIds: ['sys-reservations', 'sys-rental-record'],
    equipmentIds: [],
    nodes: [
      n('start', 'start', 'Customer arrives at the counter'),
      n('has-res', 'decision', 'Does the customer have a reservation?', {
        what: 'Ask whether the customer booked in advance.',
        why: 'Reservations and walk-ins likely start from different screens or records.',
        info: 'Customer’s answer. If they have a confirmation, whatever identifier is used to look it up (unconfirmed).',
      }),
      n('lookup', 'step', 'Look up the reservation', {
        what: 'Find the existing reservation in the reservation system.',
        why: 'Avoid re-entering information the customer already provided.',
        who: 'Counter staff (role name unconfirmed).',
        systemIds: ['sys-reservations'],
        info: 'Customer identifier — exact field (name, confirmation number, email…) not yet captured.',
        mistakes: 'Not captured yet.',
      }),
      n('walkin', 'step', 'Start a walk-in rental', {
        what: 'Create a new rental record for a customer without a reservation.',
        systemIds: ['sys-rental-record'],
        info: 'Not yet captured.',
      }),
      n('info', 'step', 'Confirm or collect customer information', {
        what: 'Make sure the record holds everything later steps depend on.',
        why: 'Equipment selection and binding settings depend on customer details. The exact list used here is unconfirmed.',
        info:
          'Commonly collected in the industry: height, weight, age, ability level, boot or shoe size. Confirm the actual required fields before relying on this list.',
        considerations: 'Inaccurate customer details flow into later safety-critical steps. Verify, don’t assume.',
        systemIds: ['sys-rental-record'],
        status: 'unverified',
      }),
      n('agreement', 'unknown', 'Rental agreement / waiver?', {
        what: 'Unknown whether an agreement or waiver is completed here, earlier (online) or later.',
        considerations: 'Capture this from an authorized source.',
      }),
      n('to-boots', 'link', 'Continue to boot fitting', { linkWorkflowId: 'wf-ski-boot-fit' }),
    ],
    edges: [
      e('start', 'has-res'),
      e('has-res', 'lookup', 'yes', 'Yes'),
      e('has-res', 'walkin', 'no', 'No — walk-in'),
      e('lookup', 'info'),
      e('walkin', 'info'),
      e('info', 'agreement'),
      e('agreement', 'to-boots'),
    ],
  }),
  wf({
    id: 'wf-ski-boot-fit',
    code: 'SKI-02',
    title: 'Ski boot fitting',
    summary: 'Measuring, trying on and confirming a boot fit, then recording the boot sole length.',
    trigger: 'Customer information has been collected.',
    outcome: 'Customer has boots that fit; boot sole length is recorded.',
    departmentIds: ['dept-ski'],
    systemIds: ['sys-rental-record'],
    equipmentIds: ['eq-ski-boots', 'eq-foot-measure'],
    nodes: [
      n('start', 'start', 'Customer ready for boots'),
      n('measure', 'step', 'Measure the foot', {
        what: 'Measure foot length (and possibly width).',
        why: 'Gives a starting size rather than guessing from street-shoe size.',
        equipmentIds: ['eq-foot-measure'],
        info: 'Foot measurement. Sizing scale used (e.g. Mondopoint) unconfirmed.',
      }),
      n('pick', 'step', 'Select a starting boot size', { equipmentIds: ['eq-ski-boots'] }),
      n('tryon', 'step', 'Customer tries on the boots', {
        what: 'Customer puts boots on, buckles them and stands in a flexed stance.',
        mistakes: 'Not captured yet.',
      }),
      n('fit-ok', 'decision', 'Is the fit acceptable?'),
      n('adjust', 'step', 'Try a different size or model'),
      n('bsl', 'step', 'Record the boot sole length (BSL)', {
        what: 'Note the BSL printed on the boot shell.',
        why: 'BSL is used when bindings are set up for that boot.',
        systemIds: ['sys-rental-record'],
        info: 'BSL in millimetres, from the boot shell.',
        considerations: 'Where and how BSL is recorded locally is unconfirmed.',
      }),
      n('to-skis', 'link', 'Continue to ski selection & bindings', { linkWorkflowId: 'wf-ski-select' }),
    ],
    edges: [
      e('start', 'measure'),
      e('measure', 'pick'),
      e('pick', 'tryon'),
      e('tryon', 'fit-ok'),
      e('fit-ok', 'adjust', 'no', 'No'),
      e('adjust', 'tryon', 'loop', 'Try again'),
      e('fit-ok', 'bsl', 'yes', 'Yes'),
      e('bsl', 'to-skis'),
    ],
  }),
  wf({
    id: 'wf-ski-select',
    code: 'SKI-03',
    title: 'Ski selection & binding adjustment',
    summary: 'Choosing skis, then the safety-critical binding work — which is intentionally not described here.',
    trigger: 'Boots fitted and BSL recorded.',
    outcome: 'Skis ready to issue with bindings set by an authorized person.',
    departmentIds: ['dept-ski', 'dept-jr-trades'],
    systemIds: ['sys-binding-reference', 'sys-rental-record'],
    equipmentIds: ['eq-skis', 'eq-ski-bindings'],
    nodes: [
      n('start', 'start', 'Boots fitted'),
      n('choose', 'step', 'Select ski type and length', {
        what: 'Choose skis appropriate for the customer.',
        info: 'Typically ability, height and weight in the industry. Local sizing guidance not captured.',
        equipmentIds: ['eq-skis'],
      }),
      n('warn', 'warning', 'Binding work is safety-critical', {
        what: SAFETY,
        considerations: 'Only staff authorized for binding work should perform or check it.',
        equipmentIds: ['eq-ski-bindings'],
      }),
      n('adjust', 'unknown', 'Binding adjustment — capture from authorized training', {
        what: 'The actual procedure has not been captured. Add it only from an authorized source.',
        systemIds: ['sys-binding-reference'],
        equipmentIds: ['eq-ski-bindings'],
      }),
      n('check', 'unknown', 'Check / sign-off — who and how?', {
        what: 'Unknown whether a second check or sign-off is required, and by whom.',
      }),
      n('to-issue', 'link', 'Continue to equipment issuance', { linkWorkflowId: 'wf-ski-issue' }),
    ],
    edges: [e('start', 'choose'), e('choose', 'warn'), e('warn', 'adjust'), e('adjust', 'check'), e('check', 'to-issue')],
  }),
  wf({
    id: 'wf-ski-issue',
    code: 'SKI-04',
    title: 'Equipment issuance',
    summary: 'Assembling the customer’s package and handing it over.',
    trigger: 'Skis and boots are ready.',
    outcome: 'Customer leaves with their equipment; rental shows as out.',
    departmentIds: ['dept-ski'],
    systemIds: ['sys-rental-record', 'sys-inventory'],
    equipmentIds: ['eq-skis', 'eq-ski-boots', 'eq-poles', 'eq-helmets'],
    nodes: [
      n('start', 'start', 'Package ready to assemble'),
      n('fork', 'parallel', 'Assemble in parallel'),
      n('skis', 'step', 'Skis', { equipmentIds: ['eq-skis'] }),
      n('boots', 'step', 'Boots', { equipmentIds: ['eq-ski-boots'] }),
      n('poles', 'step', 'Poles', { equipmentIds: ['eq-poles'] }),
      n('helmet', 'step', 'Helmet (if part of the rental?)', { equipmentIds: ['eq-helmets'], status: 'unverified' }),
      n('join', 'parallel', 'Package complete'),
      n('handoff', 'step', 'Hand off to the customer', {
        what: 'Give the customer their equipment.',
        info: 'What is explained at handoff (return time, location…) is not yet captured.',
      }),
      n('mark-out', 'step', 'Mark equipment as out', { systemIds: ['sys-rental-record', 'sys-inventory'] }),
      n('end', 'end', 'Customer departs'),
    ],
    edges: [
      e('start', 'fork'),
      e('fork', 'skis', 'branch'),
      e('fork', 'boots', 'branch'),
      e('fork', 'poles', 'branch'),
      e('fork', 'helmet', 'branch'),
      e('skis', 'join', 'branch'),
      e('boots', 'join', 'branch'),
      e('poles', 'join', 'branch'),
      e('helmet', 'join', 'branch'),
      e('join', 'handoff'),
      e('handoff', 'mark-out'),
      e('mark-out', 'end'),
    ],
  }),
  wf({
    id: 'wf-ski-return',
    code: 'SKI-05',
    title: 'Equipment return',
    summary: 'Checking equipment back in and routing problems to the shop.',
    trigger: 'A customer brings equipment back.',
    outcome: 'Item is either available again or queued for repair.',
    departmentIds: ['dept-ski', 'dept-jr-trades'],
    systemIds: ['sys-rental-record', 'sys-repair-tag', 'sys-inventory'],
    equipmentIds: ['eq-skis', 'eq-ski-boots', 'eq-poles'],
    nodes: [
      n('start', 'start', 'Customer returns equipment'),
      n('find', 'step', 'Locate the rental record', { systemIds: ['sys-rental-record'] }),
      n('checkin', 'step', 'Check in each item', { systemIds: ['sys-rental-record'], mistakes: 'Not captured yet.' }),
      n('condition', 'step', 'Quick condition check', { what: 'Look for obvious damage before the item goes back into stock.' }),
      n('damage', 'decision', 'Damage or issue found?'),
      n('tag', 'step', 'Tag the item and describe the issue', { systemIds: ['sys-repair-tag'] }),
      n('to-shop', 'link', 'Hand off to repair intake', { linkWorkflowId: 'wf-jrt-repair' }),
      n('clean', 'step', 'Clean / dry and put away', { what: 'Storage locations and drying process not captured.' }),
      n('end', 'end', 'Item back in available inventory', { systemIds: ['sys-inventory'] }),
    ],
    edges: [
      e('start', 'find'),
      e('find', 'checkin'),
      e('checkin', 'condition'),
      e('condition', 'damage'),
      e('damage', 'tag', 'yes', 'Yes'),
      e('tag', 'to-shop'),
      e('damage', 'clean', 'no', 'No'),
      e('clean', 'end'),
    ],
  }),

  /* ---------------- SNOWBOARD RENTALS ---------------- */
  wf({
    id: 'wf-snb-intake',
    code: 'SNB-01',
    title: 'Customer intake (snowboard)',
    summary: 'Reservation or walk-in, plus the details snowboard setup depends on.',
    trigger: 'A customer arrives to rent snowboard equipment.',
    outcome: 'Customer has a rental record ready for boot fitting.',
    departmentIds: ['dept-snowboard'],
    systemIds: ['sys-reservations', 'sys-rental-record'],
    equipmentIds: [],
    nodes: [
      n('start', 'start', 'Customer arrives at the counter'),
      n('has-res', 'decision', 'Does the customer have a reservation?'),
      n('lookup', 'step', 'Look up the reservation', { systemIds: ['sys-reservations'] }),
      n('walkin', 'step', 'Start a walk-in rental', { systemIds: ['sys-rental-record'] }),
      n('info', 'step', 'Confirm or collect customer information', {
        info: 'Likely: height, weight, ability, boot size, and stance (regular or goofy) if the rider knows it. Confirm the actual list.',
        systemIds: ['sys-rental-record'],
      }),
      n('to-boots', 'link', 'Continue to boots & board', { linkWorkflowId: 'wf-snb-setup' }),
    ],
    edges: [
      e('start', 'has-res'),
      e('has-res', 'lookup', 'yes', 'Yes'),
      e('has-res', 'walkin', 'no', 'No — walk-in'),
      e('lookup', 'info'),
      e('walkin', 'info'),
      e('info', 'to-boots'),
    ],
  }),
  wf({
    id: 'wf-snb-setup',
    code: 'SNB-02',
    title: 'Boot fitting & board setup',
    summary: 'Fit boots, choose a board, determine stance and set up bindings.',
    trigger: 'Intake complete.',
    outcome: 'Board set up for the rider and ready to issue.',
    departmentIds: ['dept-snowboard'],
    systemIds: ['sys-rental-record'],
    equipmentIds: ['eq-snb-boots', 'eq-snowboards', 'eq-snb-bindings', 'eq-foot-measure'],
    nodes: [
      n('start', 'start', 'Customer ready for boots'),
      n('fit', 'step', 'Fit snowboard boots', { equipmentIds: ['eq-snb-boots', 'eq-foot-measure'] }),
      n('fit-ok', 'decision', 'Is the fit acceptable?'),
      n('refit', 'step', 'Try a different size or model'),
      n('board', 'step', 'Select board size', {
        info: 'In the industry: rider weight, height, boot size and ability. Local sizing guidance not captured.',
        equipmentIds: ['eq-snowboards'],
      }),
      n('stance', 'step', 'Determine stance: regular or goofy', {
        what: 'Determine which foot the rider leads with.',
        info: 'If the rider doesn’t know, how it is determined here is not yet captured.',
      }),
      n('setup', 'step', 'Set up bindings for the stance', {
        what: 'Mount/adjust bindings for the rider’s stance.',
        considerations: 'Standard stance width and angles used here are not captured. Do not guess values.',
        equipmentIds: ['eq-snb-bindings'],
      }),
      n('hw', 'warning', 'Confirm hardware is secure', {
        what: 'How hardware is checked, and by whom, has not been captured. Follow authorized training.',
      }),
      n('to-issue', 'link', 'Continue to issuance & return', { linkWorkflowId: 'wf-snb-return' }),
    ],
    edges: [
      e('start', 'fit'),
      e('fit', 'fit-ok'),
      e('fit-ok', 'refit', 'no', 'No'),
      e('refit', 'fit', 'loop', 'Try again'),
      e('fit-ok', 'board', 'yes', 'Yes'),
      e('board', 'stance'),
      e('stance', 'setup'),
      e('setup', 'hw'),
      e('hw', 'to-issue'),
    ],
  }),
  wf({
    id: 'wf-snb-return',
    code: 'SNB-03',
    title: 'Snowboard issuance & return',
    summary: 'Handing over the setup and checking it back in later.',
    trigger: 'Board set up.',
    outcome: 'Equipment returned to inventory or routed for repair.',
    departmentIds: ['dept-snowboard', 'dept-jr-trades'],
    systemIds: ['sys-rental-record', 'sys-repair-tag', 'sys-inventory'],
    equipmentIds: ['eq-snowboards', 'eq-snb-boots', 'eq-helmets'],
    nodes: [
      n('start', 'start', 'Setup complete'),
      n('handoff', 'step', 'Hand off to the customer', { systemIds: ['sys-rental-record'] }),
      n('out', 'step', 'Customer rides', { what: 'Rental period. Duration rules not captured.' }),
      n('back', 'step', 'Customer returns equipment'),
      n('checkin', 'step', 'Check in each item', { systemIds: ['sys-rental-record'] }),
      n('damage', 'decision', 'Damage or issue found?'),
      n('tag', 'step', 'Tag and describe the issue', { systemIds: ['sys-repair-tag'] }),
      n('to-shop', 'link', 'Hand off to repair intake', { linkWorkflowId: 'wf-jrt-repair' }),
      n('end', 'end', 'Back in available inventory', { systemIds: ['sys-inventory'] }),
    ],
    edges: [
      e('start', 'handoff'),
      e('handoff', 'out'),
      e('out', 'back'),
      e('back', 'checkin'),
      e('checkin', 'damage'),
      e('damage', 'tag', 'yes', 'Yes'),
      e('tag', 'to-shop'),
      e('damage', 'end', 'no', 'No'),
    ],
  }),

  /* ---------------- JR TRADES ---------------- */
  wf({
    id: 'wf-jrt-repair',
    code: 'JRT-01',
    title: 'Repair intake & triage',
    summary: 'Receiving a tagged item, deciding what it needs and routing it.',
    trigger: 'An item is tagged at returns or inspection.',
    outcome: 'Item is repaired and returned to inventory, or removed from the fleet.',
    departmentIds: ['dept-jr-trades', 'dept-ski', 'dept-snowboard'],
    systemIds: ['sys-repair-tag', 'sys-inventory'],
    equipmentIds: ['eq-tuning-tools', 'eq-base-repair'],
    nodes: [
      n('start', 'start', 'Tagged item arrives'),
      n('read', 'step', 'Receive item & read the tag', { systemIds: ['sys-repair-tag'] }),
      n('inspect', 'step', 'Initial inspection', { what: 'Confirm the reported issue and look for anything else.' }),
      n('type', 'decision', 'What kind of issue?'),
      n('base', 'step', 'Base / edge repair', { equipmentIds: ['eq-tuning-tools', 'eq-base-repair'] }),
      n('bind-warn', 'warning', 'Binding issue — safety-critical', { what: SAFETY, equipmentIds: ['eq-ski-bindings', 'eq-snb-bindings'] }),
      n('bind', 'unknown', 'Binding repair & check — capture from authorized training'),
      n('boot', 'step', 'Boot repair / adjustment', { equipmentIds: ['eq-ski-boots', 'eq-snb-boots'], what: 'Types of boot repairs done here not captured.' }),
      n('retire', 'unknown', 'Not repairable — retirement process?', { what: 'How items are removed from the fleet is unknown.' }),
      n('qc', 'step', 'Quality check', { who: 'Unknown — confirm who signs off.' }),
      n('end', 'end', 'Return to available inventory', { systemIds: ['sys-inventory'] }),
      n('gone', 'end', 'Removed from fleet'),
    ],
    edges: [
      e('start', 'read'),
      e('read', 'inspect'),
      e('inspect', 'type'),
      e('type', 'base', 'branch', 'Base / edge'),
      e('type', 'bind-warn', 'branch', 'Binding'),
      e('type', 'boot', 'branch', 'Boot'),
      e('type', 'retire', 'branch', 'Beyond repair'),
      e('bind-warn', 'bind'),
      e('base', 'qc'),
      e('bind', 'qc'),
      e('boot', 'qc'),
      e('qc', 'end'),
      e('retire', 'gone'),
    ],
  }),
  wf({
    id: 'wf-jrt-tune',
    code: 'JRT-02',
    title: 'Routine tune & wax cycle',
    summary: 'A general base/edge maintenance cycle. Local process and schedule not yet captured.',
    trigger: 'Equipment is due for service (how this is decided is unknown).',
    outcome: 'Equipment tuned, waxed and back in rotation.',
    departmentIds: ['dept-jr-trades'],
    systemIds: ['sys-inventory'],
    equipmentIds: ['eq-tuning-tools', 'eq-wax', 'eq-skis', 'eq-snowboards'],
    nodes: [
      n('start', 'start', 'Equipment due for service'),
      n('pull', 'step', 'Pull equipment for service', { what: 'Criteria and schedule unknown.' }),
      n('clean', 'step', 'Clean the base'),
      n('edge', 'step', 'Edge tune', { equipmentIds: ['eq-tuning-tools'] }),
      n('wax', 'step', 'Wax', { equipmentIds: ['eq-wax'] }),
      n('finish', 'step', 'Scrape & brush'),
      n('inspect', 'link', 'Inspection checkpoint', { linkWorkflowId: 'wf-jrt-inspect' }),
    ],
    edges: [e('start', 'pull'), e('pull', 'clean'), e('clean', 'edge'), e('edge', 'wax'), e('wax', 'finish'), e('finish', 'inspect')],
  }),
  wf({
    id: 'wf-jrt-inspect',
    code: 'JRT-03',
    title: 'Equipment inspection checkpoint',
    summary: 'A structured look at each part of an item before it returns to the fleet.',
    trigger: 'After service, or when an item is flagged.',
    outcome: 'Item cleared, or routed to repair.',
    departmentIds: ['dept-jr-trades'],
    systemIds: ['sys-repair-tag'],
    equipmentIds: ['eq-skis', 'eq-snowboards', 'eq-ski-boots', 'eq-snb-boots'],
    nodes: [
      n('start', 'start', 'Item ready for inspection'),
      n('fork', 'parallel', 'Inspect each area'),
      n('base', 'step', 'Base & edges'),
      n('top', 'step', 'Top sheet & sidewalls'),
      n('bind', 'warning', 'Bindings — authorized check only', { what: SAFETY }),
      n('boots', 'step', 'Boots: buckles, liners, soles'),
      n('join', 'parallel', 'All areas reviewed'),
      n('pass', 'decision', 'Passes inspection?'),
      n('ok', 'end', 'Cleared for rental'),
      n('fix', 'link', 'Send to repair intake', { linkWorkflowId: 'wf-jrt-repair' }),
    ],
    edges: [
      e('start', 'fork'),
      e('fork', 'base', 'branch'),
      e('fork', 'top', 'branch'),
      e('fork', 'bind', 'branch'),
      e('fork', 'boots', 'branch'),
      e('base', 'join', 'branch'),
      e('top', 'join', 'branch'),
      e('bind', 'join', 'branch'),
      e('boots', 'join', 'branch'),
      e('join', 'pass'),
      e('pass', 'ok', 'yes', 'Yes'),
      e('pass', 'fix', 'no', 'No'),
    ],
  }),
  /* ---------------- JUNIOR TRADE (employee field notes) ---------------- */
  {
    ...field,
    type: 'workflow',
    id: 'wf-jrt-fitting',
    code: 'JRT-04',
    title: 'Junior Trade fitting, ASTM & release',
    summary:
      'A family’s Junior Trade visit from arrival to release: check-in, boots, skis, trade-in value, equipment entry, ASTM and the final signature.',
    trigger: 'A family arrives at the Junior Trade counter.',
    outcome: 'Equipment released to the family after every mandatory procedure and signature is complete.',
    source: 'Employee field notes, Nov 2026',
    defaultView: 'guide',
    departmentIds: ['dept-jr-trades'],
    systemIds: ['sys-jrt-checkin', 'sys-jrt-parent-form', 'sys-inventory', 'sys-jrt-astm-record', 'sys-binding-reference'],
    equipmentIds: ['eq-ski-boots', 'eq-skis', 'eq-ski-bindings', 'eq-ipad'],
    nodes: [
      n('start', 'start', 'Family arrives at the Junior Trade counter', { phase: 'Guest arrival' }),
      n('appt', 'decision', 'Do they have an appointment?', {
        phase: 'Guest arrival',
        what: 'Ask the guest whether they booked an appointment.',
        why: 'Booked appointments can already hold details you’ll need for sizing.',
      }),
      n('checkin-appt', 'step', 'Check in from the appointment', {
        phase: 'Guest arrival',
        what: 'Find the appointment and check the family in on the computer.',
        systemIds: ['sys-jrt-checkin'],
        callouts: [
          {
            kind: 'tip',
            text: 'Appointment details sometimes include the child’s height and weight, entered by the parent when booking. Check there if the parent doesn’t know.',
          },
        ],
      }),
      n('checkin-walk', 'step', 'Check in without an appointment', {
        phase: 'Guest arrival',
        what: 'Check the family in on the computer.',
        considerations: 'How guests without an appointment are entered hasn’t been captured yet.',
        systemIds: ['sys-jrt-checkin'],
        status: 'unverified',
      }),
      n('shoes', 'step', 'Shoes off · parent form ready', {
        phase: 'Prepare for fitting',
        what: 'Have the child take their shoes off. Grab an iPad and open the parent form.',
        why: 'Starting the paperwork now means it’s finished by the time the equipment is chosen.',
        systemIds: ['sys-jrt-parent-form'],
        equipmentIds: ['eq-ipad'],
      }),
      n('split', 'parallel', 'Paperwork and sizing run together', { phase: 'Prepare for fitting' }),
      n('form', 'step', 'Parent completes the form on the iPad', {
        phase: 'Prepare for fitting',
        what: 'Hand the iPad to the parent to complete the paperwork while you size boots.',
        who: 'Parent or guardian',
        info: 'The form’s exact fields haven’t been captured.',
        systemIds: ['sys-jrt-parent-form'],
        equipmentIds: ['eq-ipad'],
      }),
      n('boot-size', 'step', 'Determine the child’s boot size', {
        phase: 'Boot fitting',
        what: 'Work out the child’s boot size.',
        considerations: 'How size is measured here (device and sizing scale) hasn’t been captured.',
        equipmentIds: ['eq-ski-boots'],
      }),
      n('boot-stock', 'decision', 'Is that boot size in stock?', {
        phase: 'Boot fitting',
        what: 'Check available inventory for the size.',
        systemIds: ['sys-inventory'],
      }),
      n('boot-out', 'link', 'Boots out of stock — offer the options', {
        phase: 'Boot fitting',
        linkWorkflowId: 'wf-jrt-out-of-stock',
        embed: true,
        callouts: [
          {
            kind: 'estimate',
            text: 'New boots run about $45 more than the base package (about $175). Confirm current pricing before quoting.',
          },
        ],
      }),
      n('goldilocks', 'step', 'Goldilocks fit check', {
        phase: 'Boot fitting',
        what: 'Have the child try the boots on and check the fit is just right — not too big, not too small — including where the big toe sits relative to the front of the boot.',
        why: 'A boot that fits properly is the starting point for everything after it.',
        considerations: 'No exact clearance measurement or formal fit standard has been captured. Follow approved fitting training.',
        equipmentIds: ['eq-ski-boots'],
      }),
      n('fit-ok', 'decision', 'Is the fit just right?', { phase: 'Boot fitting' }),
      n('ski-size', 'step', 'Size the skis', {
        phase: 'Ski sizing',
        what: 'Choose a ski length by the child’s ability, using where the ski tip reaches on the child.',
        info: 'Ability level: beginner, intermediate or advanced.',
        considerations: 'A general field-note range — not a substitute for approved equipment-selection procedures.',
        equipmentIds: ['eq-skis'],
        sizing: [
          { label: 'Beginner', from: 'collarbone', to: 'chin' },
          { label: 'Intermediate', from: 'chin', to: 'nose' },
          { label: 'Advanced', from: 'nose', to: 'top' },
        ],
      }),
      n('ski-stock', 'decision', 'Are skis in that length in stock?', {
        phase: 'Ski sizing',
        what: 'Check available inventory for the length.',
        systemIds: ['sys-inventory'],
      }),
      n('ski-out', 'link', 'Skis out of stock — offer the options', {
        phase: 'Ski sizing',
        linkWorkflowId: 'wf-jrt-out-of-stock',
        embed: true,
        callouts: [
          {
            kind: 'estimate',
            text: 'New skis run about $100 more than the base package. Confirm current pricing before quoting.',
          },
        ],
      }),
      n('tradein', 'step', 'Explain trade-in value', {
        phase: 'Trade-in value',
        what: 'Explain that buying new keeps strong trade-in value for later, when the child moves up to larger equipment.',
        considerations: 'Verify eligibility, current pricing and terms before presenting them as confirmed policy.',
        callouts: [
          {
            kind: 'published',
            text: 'The official Junior Trade page describes trade-in credit of 50% of the original purchase price toward larger equipment.',
            url: JT_URL,
            urlLabel: 'Junior Trade page',
          },
        ],
      }),
      n('join', 'parallel', 'Form complete · equipment chosen', { phase: 'Equipment entry & ASTM authorization' }),
      n('retrieve', 'step', 'Get the iPad back and enter the equipment', {
        phase: 'Equipment entry & ASTM authorization',
        what: 'Retrieve the iPad from the parent and enter the selected equipment.',
        systemIds: ['sys-jrt-parent-form'],
        equipmentIds: ['eq-ipad'],
      }),
      n('authorize', 'step', 'Obtain ASTM authorization', {
        phase: 'Equipment entry & ASTM authorization',
        critical: true,
        what: 'Get the required ASTM authorization / sign-off.',
        who: 'Who may give the authorization hasn’t been captured.',
        systemIds: ['sys-jrt-astm-record'],
      }),
      n('who-astm', 'decision', 'Who runs ASTM?', {
        phase: 'Equipment entry & ASTM authorization',
        what: 'Depending on staffing and approved procedures, either proceed with ASTM yourself or begin fitting the next child.',
      }),
      n('next-child', 'step', 'Start fitting the next child', {
        phase: 'Equipment entry & ASTM authorization',
        what: 'Begin fitting the next child while ASTM is completed under approved procedures.',
        considerations: 'How ASTM is passed to a teammate hasn’t been captured.',
        status: 'unverified',
      }),
      n('astm-warn', 'warning', 'ASTM is safety-critical', {
        phase: 'ASTM procedure',
        critical: true,
        what: ASTM_SAFETY,
        considerations: 'Only staff trained and authorized under current procedures perform or check this work.',
        equipmentIds: ['eq-ski-bindings'],
      }),
      n('astm', 'unknown', 'ASTM binding test & documentation', {
        phase: 'ASTM procedure',
        critical: true,
        what: 'Perform the required binding testing and documentation exactly as current approved shop and manufacturer procedures specify.',
        considerations: 'No approved internal ASTM procedure has been captured in this atlas yet. Add one only from an authorized source.',
        systemIds: ['sys-binding-reference', 'sys-jrt-astm-record'],
        equipmentIds: ['eq-ski-bindings'],
        relatedWorkflowIds: ['wf-ski-select'],
      }),
      n('signature', 'step', 'Parent’s final ASTM signature', {
        phase: 'Final signature & release',
        critical: true,
        what: 'Have the parent give their final ASTM signature.',
        who: 'Parent or guardian signs.',
        systemIds: ['sys-jrt-astm-record'],
      }),
      n('complete', 'decision', 'All mandatory steps and paperwork complete?', {
        phase: 'Final signature & release',
        critical: true,
        what: 'Confirm the required documentation is complete.',
        considerations: 'Release only after every mandatory procedure is satisfied.',
        systemIds: ['sys-jrt-astm-record'],
      }),
      n('release', 'end', 'Equipment released to the family', { phase: 'Final signature & release' }),
    ],
    edges: [
      e('start', 'appt'),
      e('appt', 'checkin-appt', 'yes', 'Yes'),
      e('appt', 'checkin-walk', 'no', 'No'),
      e('checkin-appt', 'shoes'),
      e('checkin-walk', 'shoes'),
      e('shoes', 'split'),
      e('split', 'form', 'branch'),
      e('split', 'boot-size', 'branch'),
      e('boot-size', 'boot-stock'),
      e('boot-stock', 'goldilocks', 'yes', 'In stock'),
      e('boot-stock', 'boot-out', 'no', 'Out of stock'),
      e('boot-out', 'goldilocks', 'normal', 'Buying new'),
      e('goldilocks', 'fit-ok'),
      e('fit-ok', 'boot-size', 'loop', 'Try another size'),
      e('fit-ok', 'ski-size', 'yes', 'Just right'),
      e('ski-size', 'ski-stock'),
      e('ski-stock', 'tradein', 'yes', 'In stock'),
      e('ski-stock', 'ski-out', 'no', 'Out of stock'),
      e('ski-out', 'tradein', 'normal', 'Buying new'),
      e('tradein', 'join', 'branch'),
      e('form', 'join', 'branch'),
      e('join', 'retrieve'),
      e('retrieve', 'authorize'),
      e('authorize', 'who-astm'),
      e('who-astm', 'astm-warn', 'branch', 'Run it now'),
      e('who-astm', 'next-child', 'branch', 'Next child'),
      e('next-child', 'astm-warn', 'normal', 'ASTM still required'),
      e('astm-warn', 'astm'),
      e('astm', 'signature'),
      e('signature', 'complete'),
      e('complete', 'release', 'yes', 'Yes'),
      e('complete', 'astm', 'loop', 'No — resolve first'),
    ],
  },
  {
    ...field,
    type: 'workflow',
    id: 'wf-jrt-out-of-stock',
    code: 'JRT-05',
    title: 'Out of stock: options for the family',
    summary: 'Shared by boot fitting and ski sizing when the size isn’t available. Three options — buying new is generally preferred when practical.',
    trigger: 'The needed boot size or ski length isn’t in stock.',
    outcome: 'The family has chosen a path: wait for restock, another location, or new equipment.',
    source: 'Employee field notes, Nov 2026',
    departmentIds: ['dept-jr-trades'],
    systemIds: ['sys-inventory'],
    equipmentIds: ['eq-ski-boots', 'eq-skis'],
    nodes: [
      n('start', 'start', 'Needed size isn’t in stock'),
      n('explain', 'step', 'Explain the three options', {
        what: 'Let the family know the size isn’t available right now and walk them through the options.',
      }),
      n('choose', 'decision', 'Which option works for the family?'),
      n('callback', 'step', 'A · Call back to check for restock', {
        what: 'The family calls back periodically to check whether the size is back in stock.',
        considerations: 'Restock timing isn’t known.',
      }),
      n('other', 'step', 'B · Contact other Front Range locations', {
        what: 'Contact other Front Range locations to see whether they have the size.',
        considerations: 'Which locations to contact, and how, hasn’t been captured.',
      }),
      n('buy', 'step', 'C · Purchase new equipment', {
        what: 'Offer new boots or skis instead.',
        why: 'Buying new is generally the preferred option when practical, and new equipment keeps strong trade-in value.',
        callouts: [{ kind: 'tip', text: 'Generally the preferred option when practical.' }],
      }),
      n('end-wait', 'end', 'Family follows up later'),
      n('end-other', 'end', 'Family uses the location with stock'),
      n('end-buy', 'end', 'Continue fitting with new equipment'),
    ],
    edges: [
      e('start', 'explain'),
      e('explain', 'choose'),
      e('choose', 'callback', 'branch', 'A'),
      e('choose', 'other', 'branch', 'B'),
      e('choose', 'buy', 'branch', 'C · preferred'),
      e('callback', 'end-wait'),
      e('other', 'end-other'),
      e('buy', 'end-buy'),
    ],
  },
]

/* ------------------------------------------------------------------ */
/* Departments                                                        */
/* ------------------------------------------------------------------ */
const sec = (id: string, title: string, workflowIds: string[] = [], description?: string) => ({ id, title, workflowIds, description })

const departments: Department[] = [
  {
    ...field,
    updatedAt: T2,
    createdAt: T,
    id: 'dept-jr-trades',
    type: 'department',
    code: 'JRT',
    accent: 'brass',
    order: 1,
    title: 'JR Trades',
    tagline: 'Junior Trade: kids’ fitting, trade-ins & ASTM',
    summary: 'Getting a child fitted for a Junior Trade package — boots, skis, paperwork, ASTM and release.',
    description:
      'JR = Junior. This department runs the Junior Trade program (from employee field notes). The servicing, repair and inspection sections are the original starter structure — whether they belong here is still an open question.',
    sections: [
      sec('junior-trade', 'Junior Trade fitting', ['wf-jrt-fitting', 'wf-jrt-out-of-stock'], 'From employee field notes. Prices are estimates; ASTM follows approved procedures only.'),
      sec('servicing', 'Equipment servicing', ['wf-jrt-tune']),
      sec('repair', 'Repair workflows', ['wf-jrt-repair']),
      sec('inspection', 'Inspection processes', ['wf-jrt-inspect']),
      sec('handling', 'Equipment handling', [], 'How equipment moves to, through and out of the shop.'),
    ],
    responsibilities: [
      'Junior Trade check-in and fittings',
      'Boot fitting and ski sizing for kids',
      'Explaining out-of-stock options and trade-in value',
      'ASTM authorization, documentation and the parent’s final signature',
      'Equipment servicing, repairs and inspection (starter structure — scope unconfirmed)',
    ],
    systemIds: ['sys-jrt-checkin', 'sys-jrt-parent-form', 'sys-jrt-astm-record', 'sys-inventory'],
    equipmentIds: ['eq-ski-boots', 'eq-skis', 'eq-ski-bindings', 'eq-ipad', 'eq-tuning-tools', 'eq-wax', 'eq-base-repair'],
  },
  {
    ...base,
    id: 'dept-ski',
    type: 'department',
    code: 'SKI',
    accent: 'glacier',
    order: 2,
    title: 'Ski Rentals',
    tagline: 'Intake to return, for skiers',
    summary: 'Getting a skier from the counter onto correctly fitted equipment — and back.',
    description: 'Starter structure for ski rentals. Workflows are illustrative until confirmed.',
    sections: [
      sec('intake', 'Customer intake', ['wf-ski-intake']),
      sec('reservations', 'Reservations & walk-ins', ['wf-ski-intake']),
      sec('customer-info', 'Customer information', []),
      sec('selection', 'Equipment selection', ['wf-ski-select']),
      sec('boot-fitting', 'Boot fitting', ['wf-ski-boot-fit']),
      sec('ski-selection', 'Ski selection', ['wf-ski-select']),
      sec('bindings', 'Binding-related workflows', ['wf-ski-select'], 'Safety-critical. Capture only from authorized training.'),
      sec('issuance', 'Equipment issuance', ['wf-ski-issue']),
      sec('returns', 'Returns', ['wf-ski-return']),
      sec('maintenance', 'Equipment maintenance', ['wf-jrt-tune']),
    ],
    responsibilities: ['Customer intake', 'Boot fitting', 'Ski selection', 'Issuance and returns'],
    equipmentIds: ['eq-skis', 'eq-ski-boots', 'eq-ski-bindings', 'eq-poles', 'eq-helmets', 'eq-foot-measure'],
  },
  {
    ...base,
    id: 'dept-snowboard',
    type: 'department',
    code: 'SNB',
    accent: 'forest',
    order: 3,
    title: 'Snowboard Rentals',
    tagline: 'Intake to return, for riders',
    summary: 'Boots, board, stance and setup for snowboard customers.',
    description: 'Starter structure for snowboard rentals. Workflows are illustrative until confirmed.',
    sections: [
      sec('intake', 'Customer intake', ['wf-snb-intake']),
      sec('reservations', 'Reservations & walk-ins', ['wf-snb-intake']),
      sec('selection', 'Equipment selection', ['wf-snb-setup']),
      sec('boot-fitting', 'Boot fitting', ['wf-snb-setup']),
      sec('board-selection', 'Board selection', ['wf-snb-setup']),
      sec('issuance', 'Equipment issuance', ['wf-snb-return']),
      sec('returns', 'Returns', ['wf-snb-return']),
      sec('maintenance', 'Equipment maintenance', ['wf-jrt-tune']),
    ],
    responsibilities: ['Customer intake', 'Boot fitting', 'Board selection & stance setup', 'Issuance and returns'],
    equipmentIds: ['eq-snowboards', 'eq-snb-boots', 'eq-snb-bindings', 'eq-helmets', 'eq-foot-measure'],
  },
]

/* ------------------------------------------------------------------ */
/* Glossary — general industry terms; local usage unconfirmed         */
/* ------------------------------------------------------------------ */
const g = (
  id: string,
  title: string,
  kind: GlossaryEntry['kind'],
  definition: string,
  extra: Partial<GlossaryEntry> = {},
): GlossaryEntry => ({
  ...base,
  id,
  type: 'glossary',
  title,
  kind,
  definition,
  aka: [],
  departmentIds: [],
  systemIds: [],
  workflowIds: [],
  ...extra,
})

const glossary: GlossaryEntry[] = [
  {
    ...g('gl-jr', 'JR', 'department', 'Junior. In “JR Trades” it refers to the Junior Trade program for kids’ equipment.', {
      aka: ['Junior'],
      departmentIds: ['dept-jr-trades'],
      workflowIds: ['wf-jrt-fitting'],
    }),
    ...field,
    createdAt: T,
  },
  {
    ...g(
      'gl-junior-trade',
      'Junior Trade',
      'process',
      'The kids’ equipment program: a child is fitted for a junior ski package, and the family can later trade it in for credit toward larger equipment as the child grows. Confirm current eligibility, pricing and terms in store.',
      {
        aka: ['Junior Trade program', 'Trade-in'],
        departmentIds: ['dept-jr-trades'],
        systemIds: ['sys-jrt-checkin'],
        workflowIds: ['wf-jrt-fitting', 'wf-jrt-out-of-stock'],
        sourceIds: ['src-jrt-field-notes', 'src-jrt-website'],
      },
    ),
    ...field,
    sourceIds: ['src-jrt-field-notes', 'src-jrt-website'],
  },
  {
    ...g(
      'gl-goldilocks',
      'Goldilocks fit',
      'process',
      'Employee shorthand for a boot fit that is “just right” — not too big, not too small — including where the big toe sits relative to the front of the boot. No exact clearance measurement has been captured; follow approved fitting training.',
      { aka: ['Goldilocks fitting'], departmentIds: ['dept-jr-trades'], workflowIds: ['wf-jrt-fitting'] },
    ),
    ...field,
  },
  {
    ...g(
      'gl-astm',
      'ASTM',
      'acronym',
      'ASTM International, a standards organization. In ski shops “ASTM” is common shorthand for the standardized binding test and its documentation, completed before skis are released. The local procedure, equipment, forms and who may authorize it have not been captured. Safety-critical.',
      {
        aka: ['ASTM test', 'ASTM authorization', 'ASTM signature'],
        departmentIds: ['dept-jr-trades', 'dept-ski'],
        systemIds: ['sys-jrt-astm-record', 'sys-binding-reference'],
        workflowIds: ['wf-jrt-fitting'],
      },
    ),
    // General industry meaning — not from the field notes, so it stays Unverified.
    illustrative: false,
    sourceIds: [],
    createdAt: T2,
    updatedAt: T2,
  },
  {
    ...g(
      'gl-front-range',
      'Front Range locations',
      'general',
      'Other stores in Colorado’s Front Range that may have a size in stock when this one doesn’t. Which locations, and how to check their stock, haven’t been captured.',
      { aka: ['Front Range'], departmentIds: ['dept-jr-trades'], workflowIds: ['wf-jrt-out-of-stock'] },
    ),
    ...field,
  },
  {
    ...g(
      'gl-appointment',
      'Appointment',
      'process',
      'A Junior Trade fitting booked ahead by the parent. Appointment details sometimes include the child’s height and weight.',
      { departmentIds: ['dept-jr-trades'], systemIds: ['sys-jrt-checkin'], workflowIds: ['wf-jrt-fitting'] },
    ),
    ...field,
  },
  g('gl-bsl', 'BSL', 'acronym', 'Boot sole length — the length of a ski boot’s sole in millimetres, usually printed on the shell. Used when bindings are set up for a boot.', {
    aka: ['Boot sole length'],
    departmentIds: ['dept-ski', 'dept-jr-trades'],
    workflowIds: ['wf-ski-boot-fit', 'wf-ski-select'],
  }),
  g('gl-din', 'DIN', 'acronym', 'Common industry shorthand for a ski binding’s release setting (named after a German standards body). Determined only from an authorized reference — never estimated.', {
    aka: ['Release setting', 'DIN setting'],
    departmentIds: ['dept-ski', 'dept-jr-trades'],
    systemIds: ['sys-binding-reference'],
    workflowIds: ['wf-ski-select'],
  }),
  g('gl-mondo', 'Mondopoint', 'equipment', 'Boot sizing system based on foot length in centimetres.', {
    aka: ['Mondo'],
    departmentIds: ['dept-ski', 'dept-snowboard'],
    workflowIds: ['wf-ski-boot-fit'],
  }),
  g('gl-walkin', 'Walk-in', 'process', 'A customer who arrives without a reservation.', {
    departmentIds: ['dept-ski', 'dept-snowboard'],
    workflowIds: ['wf-ski-intake', 'wf-snb-intake'],
  }),
  g('gl-reservation', 'Reservation', 'process', 'A rental booked in advance. How reservations are looked up locally is unconfirmed.', {
    departmentIds: ['dept-ski', 'dept-snowboard'],
    systemIds: ['sys-reservations'],
    workflowIds: ['wf-ski-intake', 'wf-snb-intake'],
  }),
  g('gl-regular', 'Regular', 'equipment', 'Snowboard stance with the left foot forward.', {
    aka: ['Regular stance'],
    departmentIds: ['dept-snowboard'],
    workflowIds: ['wf-snb-setup'],
  }),
  g('gl-goofy', 'Goofy', 'equipment', 'Snowboard stance with the right foot forward.', {
    aka: ['Goofy stance'],
    departmentIds: ['dept-snowboard'],
    workflowIds: ['wf-snb-setup'],
  }),
  g('gl-stance-width', 'Stance width', 'equipment', 'Distance between the centres of a snowboard’s two bindings.', {
    departmentIds: ['dept-snowboard'],
    workflowIds: ['wf-snb-setup'],
  }),
  g('gl-camber', 'Camber', 'equipment', 'Upward arch in the middle of a ski or board when laid flat.', { departmentIds: ['dept-ski', 'dept-snowboard'] }),
  g('gl-rocker', 'Rocker', 'equipment', 'Upturned profile at the tip and/or tail of a ski or board.', { departmentIds: ['dept-ski', 'dept-snowboard'] }),
  g('gl-edge-tune', 'Edge tune', 'process', 'Sharpening and bevelling the metal edges of a ski or board.', {
    departmentIds: ['dept-jr-trades'],
    workflowIds: ['wf-jrt-tune'],
  }),
  g('gl-base-grind', 'Base grind', 'process', 'Machine flattening and texturing of a ski or board base.', { departmentIds: ['dept-jr-trades'] }),
  g('gl-ptex', 'P-tex', 'equipment', 'Polyethylene material used for ski and board bases and for filling base gouges.', {
    departmentIds: ['dept-jr-trades'],
    workflowIds: ['wf-jrt-repair'],
  }),
  g('gl-checkin', 'Check-in', 'process', 'Recording that rented equipment has been returned.', {
    departmentIds: ['dept-ski', 'dept-snowboard'],
    systemIds: ['sys-rental-record'],
    workflowIds: ['wf-ski-return', 'wf-snb-return'],
  }),
  g('gl-fleet', 'Fleet', 'general', 'The full set of rental equipment.', { departmentIds: ['dept-ski', 'dept-snowboard', 'dept-jr-trades'] }),
]

/* ------------------------------------------------------------------ */
/* Open questions                                                     */
/* ------------------------------------------------------------------ */
const q = (id: string, title: string, body: string, links: Note['links']): Note => ({
  ...base,
  illustrative: false,
  id,
  type: 'note',
  kind: 'question',
  title,
  body,
  links,
  resolved: false,
})

const notes: Note[] = [
  {
    ...q('q-jr-meaning', 'What does “JR” in JR Trades refer to?', 'Confirm the department’s name and scope.', [{ type: 'department', id: 'dept-jr-trades' }]),
    status: 'observed',
    updatedAt: T2,
    sourceIds: ['src-jrt-field-notes'],
    resolved: true,
    answer: 'Junior — the Junior Trade program for kids’ equipment (employee field notes; public Junior Trade page). Whether the shop servicing sections also belong to this department is a separate open question.',
  },
  q('q-res-system', 'Which system is used to look up reservations?', 'Capture the product name, search fields and a screenshot of the lookup screen.', [
    { type: 'system', id: 'sys-reservations' },
  ]),
  q('q-agreement', 'Is a rental agreement or waiver completed at intake?', 'If so: when, in what form, and is it ever done online beforehand?', [
    { type: 'workflow', id: 'wf-ski-intake', nodeId: 'agreement' },
  ]),
  q('q-binding-auth', 'Who is authorized to do binding work, and what sign-off is required?', 'Capture only from authorized training.', [
    { type: 'workflow', id: 'wf-ski-select', nodeId: 'check' },
  ]),
  q('q-repair-tag', 'How is an item flagged for repair?', 'Physical tag, form, or a record in a system? What information goes on it?', [{ type: 'system', id: 'sys-repair-tag' }]),
  /* Junior Trade field notes — what still needs confirming */
  { ...q('q-jrt-scope', 'Does JR Trades also handle servicing, repair and inspection?', 'The shop sections are original starter structure. Confirm whether they belong to this department or another one.', [{ type: 'department', id: 'dept-jr-trades' }]), createdAt: T2, updatedAt: T2 },
  { ...q('q-jrt-checkin', 'Which system is used to check in Junior Trade guests?', 'Capture the product name, how appointments are found, and where the child’s height and weight appear.', [{ type: 'system', id: 'sys-jrt-checkin' }, { type: 'workflow', id: 'wf-jrt-fitting', nodeId: 'checkin-appt' }]), createdAt: T2, updatedAt: T2 },
  { ...q('q-jrt-walkin', 'How are guests without an appointment checked in?', 'Capture the steps and screens for a walk-in Junior Trade fitting.', [{ type: 'workflow', id: 'wf-jrt-fitting', nodeId: 'checkin-walk' }]), createdAt: T2, updatedAt: T2 },
  { ...q('q-jrt-form', 'Which app and form are used on the iPad?', 'Capture the app name, the form’s fields and where the selected equipment is entered.', [{ type: 'system', id: 'sys-jrt-parent-form' }]), createdAt: T2, updatedAt: T2 },
  { ...q('q-jrt-pricing', 'Confirm current Junior Trade pricing', 'Employee-reported: base package ≈ $175, new boots ≈ +$45, new skis ≈ +$100. Confirm against current official pricing.', [{ type: 'workflow', id: 'wf-jrt-fitting', nodeId: 'boot-out' }, { type: 'workflow', id: 'wf-jrt-fitting', nodeId: 'ski-out' }]), createdAt: T2, updatedAt: T2 },
  { ...q('q-jrt-tradein', 'Confirm trade-in eligibility and terms', 'The public page describes 50% of the original purchase price toward larger equipment. Confirm eligibility, conditions and current terms before quoting them as policy.', [{ type: 'workflow', id: 'wf-jrt-fitting', nodeId: 'tradein' }, { type: 'source', id: 'src-jrt-website' }]), createdAt: T2, updatedAt: T2 },
  { ...q('q-jrt-astm', 'Capture the approved ASTM procedure', 'From authorized training only: who may authorize and perform ASTM, the required documentation, and the approved procedure to link here.', [{ type: 'workflow', id: 'wf-jrt-fitting', nodeId: 'astm' }, { type: 'system', id: 'sys-jrt-astm-record' }]), createdAt: T2, updatedAt: T2 },
  { ...q('q-jrt-locations', 'How do staff check stock at other Front Range locations?', 'Which locations, and is it a phone call or a system lookup?', [{ type: 'workflow', id: 'wf-jrt-out-of-stock', nodeId: 'other' }]), createdAt: T2, updatedAt: T2 },
]

/**
 * Content versions. A fresh database receives every entity above. An
 * existing database is brought up to date by applying each version's list:
 * new items are added, and changed starter items are replaced ONLY if nobody
 * has edited them yet (no revision) and they were not deleted — so a
 * person's own edits and deletions always win.
 */
/* ------------------------------------------------------------------ */
/* Answers (content v3)                                               */
/* Every answer restates only what the workflows and sources above     */
/* already say, links back to them, and keeps their provenance.         */
/* ------------------------------------------------------------------ */
const T3 = '2026-11-28T12:00:00.000Z'
const answerBase = { createdAt: T3, updatedAt: T3, rules: [], exclusions: [], exceptions: [], nextSteps: [] }

const answers: Answer[] = [
  {
    ...answerBase,
    status: 'observed',
    illustrative: false,
    sourceIds: ['src-jrt-field-notes'],
    id: 'ans-jrt-out-of-stock',
    type: 'answer',
    title: 'The size we need isn’t in stock. What can the family do?',
    aka: ['out of stock', 'no size', 'sold out', 'don’t have the size', 'restock'],
    answer:
      'Give them three options: call back later to check for a restock, try another Front Range location, or buy new boots or skis instead. Buying new is generally the preferred option when practical.',
    nextSteps: ['Explain the three options.', 'Let the family choose, then continue from the option they pick.'],
    escalation: 'Restock timing, and which locations to contact and how, haven’t been captured. Ask a lead.',
    departmentIds: ['dept-jr-trades'],
    links: [
      { type: 'workflow', id: 'wf-jrt-out-of-stock', nodeId: 'explain' },
      { type: 'workflow', id: 'wf-jrt-fitting', nodeId: 'boot-out' },
    ],
  },
  {
    ...answerBase,
    status: 'observed',
    illustrative: false,
    sourceIds: ['src-jrt-field-notes'],
    id: 'ans-jrt-new-price',
    type: 'answer',
    title: 'How much more are new boots or skis than the base package?',
    aka: ['price', 'cost', 'how much', 'upgrade to new', 'package price'],
    answer:
      'Employee-reported estimates only: new boots run about $45 more than the base package (about $175), and new skis about $100 more. Confirm current pricing before quoting a customer.',
    rules: ['Treat these figures as estimates from the floor, not published prices.'],
    escalation: 'Confirm current pricing with a lead before quoting.',
    departmentIds: ['dept-jr-trades'],
    links: [
      { type: 'workflow', id: 'wf-jrt-fitting', nodeId: 'boot-out' },
      { type: 'workflow', id: 'wf-jrt-fitting', nodeId: 'ski-out' },
    ],
  },
  {
    ...answerBase,
    status: 'unverified',
    illustrative: false,
    sourceIds: ['src-jrt-website'],
    id: 'ans-jrt-trade-in',
    type: 'answer',
    title: 'How does Junior Trade trade-in credit work?',
    aka: ['trade in', 'trade-in value', 'credit', 'move up a size', 'outgrow'],
    answer:
      'The public Junior Trade page describes trade-in credit of 50% of the original purchase price toward larger equipment. Eligibility, current pricing and terms haven’t been confirmed here.',
    rules: ['Quote only what the public program page states.'],
    nextSteps: ['Explain that buying new keeps strong trade-in value for when the child moves up to larger equipment.'],
    escalation: 'Verify eligibility, current pricing and terms with a lead before presenting them as confirmed policy.',
    departmentIds: ['dept-jr-trades'],
    links: [{ type: 'workflow', id: 'wf-jrt-fitting', nodeId: 'tradein' }],
  },
  {
    ...answerBase,
    status: 'observed',
    illustrative: false,
    sourceIds: ['src-jrt-field-notes'],
    id: 'ans-jrt-height-weight',
    type: 'answer',
    title: 'The parent doesn’t know the child’s height or weight. Where can I find it?',
    aka: ['height', 'weight', 'how tall', 'how heavy', 'appointment details'],
    answer: 'Check the appointment details. They sometimes include the child’s height and weight, entered by the parent when booking.',
    departmentIds: ['dept-jr-trades'],
    links: [{ type: 'workflow', id: 'wf-jrt-fitting', nodeId: 'checkin-appt' }],
  },
  {
    ...answerBase,
    status: 'observed',
    illustrative: false,
    sourceIds: ['src-jrt-field-notes'],
    id: 'ans-astm-reference',
    type: 'answer',
    title: 'Can I use this app to set or test bindings?',
    aka: ['ASTM', 'binding', 'DIN', 'release value', 'torque', 'binding test'],
    answer:
      'No. Binding testing and adjustment are safety-critical. This app holds no release values, torque specifications, adjustment instructions or test requirements. Follow current approved shop and manufacturer procedures, and only if you are trained and authorized.',
    escalation: 'If you aren’t trained and authorized for this work, hand it to someone who is.',
    departmentIds: ['dept-jr-trades', 'dept-ski'],
    links: [
      { type: 'workflow', id: 'wf-jrt-fitting', nodeId: 'astm-warn' },
      { type: 'glossary', id: 'gl-astm' },
    ],
  },
  {
    ...answerBase,
    status: 'unverified',
    illustrative: true,
    sourceIds: ['src-starter'],
    id: 'ans-ski-where-to-start',
    type: 'answer',
    title: 'A customer is at the rental counter. Where do I start?',
    aka: ['new customer', 'walk-in', 'reservation', 'check in', 'first step'],
    answer: 'Ask whether they have a reservation. If they do, look it up. If not, start a walk-in rental. Then confirm their information before boot fitting.',
    departmentIds: ['dept-ski', 'dept-snowboard'],
    links: [
      { type: 'workflow', id: 'wf-ski-intake', nodeId: 'has-res' },
      { type: 'workflow', id: 'wf-snb-intake', nodeId: 'has-res' },
    ],
  },
]

/* ------------------------------------------------------------------ */
/* Content v4 — the public Epic Mountain Gear pages                   */
/* Read 28 Nov 2026. Each answer restates only what its linked public  */
/* page says, names the page as its source, and stays Not verified:    */
/* public pages change, so a lead confirms before anything is quoted   */
/* as policy. Nothing here is non-public.                              */
/* ------------------------------------------------------------------ */
const T4 = '2026-11-28T18:00:00.000Z'
const EMG = 'https://www.epicmountaingear.com/pages/'
const READ_ON = '2026-11-28'

const pub = (id: string, title: string, path: string, description: string): Source => ({
  id,
  type: 'source',
  kind: 'document',
  title,
  url: EMG + path,
  date: READ_ON,
  description: `${description} Read on 28 Nov 2026. Public pages change — confirm in store before quoting anything as policy.`,
  authorized: false,
  status: 'unverified',
  illustrative: false,
  createdAt: T4,
  updatedAt: T4,
  sourceIds: [],
})

const publicSources: Source[] = [
  pub('src-pub-jrt-program', 'Ski & Snowboard Junior Trade — public program page', 'junior-trade-ski-snowboard-program', 'Package contents, starting prices, size ranges, appointments and the FAQ.'),
  pub('src-pub-season-rentals', 'Season ski & board rentals — public page', 'colorado-season-ski-snowboard-rentals', 'Season rental packages, prices, sizes, pickup and return, and the FAQ.'),
  pub('src-pub-day-rentals', 'Ski & snowboard rentals — public page', 'ski-board-rentals', 'Day rentals (My Epic Gear): booking discounts, pass holder savings and packages.'),
  pub('src-pub-tunes', 'Ski & snowboard tunes — public page', 'ski-and-snowboard-tunes', 'Tune and wax services, prices, repairs, turnaround and pass holder tune benefits.'),
  pub('src-pub-boot-fit', 'Expert boot fitting — public page', 'expert-boot-fit', 'Boot fitting packages (Basic, Performance Fit, Premium Fit) and the foot scan.'),
  pub('src-pub-guarantee', 'Performance Guarantee — public page', 'performance-guarantee', 'What the Performance Guarantee covers for skis, snowboards and boots (and bikes).'),
  pub('src-pub-pass-holder', 'Epic Pass holder benefits — public page', 'pass-holder-benefits', 'Who qualifies for pass holder benefits, proof of purchase and the exclusions list.'),
  pub('src-pub-locations', 'Store locations — public page', 'locations', 'The seven Epic Mountain Gear stores and their addresses.'),
]

const service: Department = {
  id: 'dept-service',
  type: 'department',
  code: 'SVC',
  accent: 'lichen',
  emblem: 'none',
  order: 4,
  title: 'Service & Boot Fit',
  tagline: 'Tunes, repairs, boot fitting & the guarantee',
  summary: 'Tune and wax services, repairs, boot fitting packages and the Performance Guarantee.',
  description:
    'Built from the public Epic Mountain Gear service pages (read 28 Nov 2026). Prices and terms are as published there and are not verified here. The workflows linked below are illustrative starter structure.',
  sections: [
    sec('tunes', 'Tunes, wax & repairs', ['wf-jrt-tune', 'wf-jrt-repair']),
    sec('boot-fit', 'Boot fitting', ['wf-ski-boot-fit']),
  ],
  responsibilities: [
    'Tune, wax and repair intake, with a free estimate for repairs',
    'Boot assessment, foot scan and fitting packages',
    'Explaining the Performance Guarantee and pass holder service benefits',
  ],
  equipmentIds: ['eq-tuning-tools', 'eq-wax', 'eq-base-repair', 'eq-foot-measure'],
  status: 'unverified',
  illustrative: false,
  createdAt: T4,
  updatedAt: T4,
  sourceIds: ['src-pub-tunes', 'src-pub-boot-fit', 'src-pub-guarantee'],
}

const pubAnswerBase = { ...answerBase, createdAt: T4, updatedAt: T4, status: 'unverified' as const, illustrative: false }
const CONFIRM = 'Checked against the public store page on Nov 28, 2026. If a customer has seen something different, check the page again or ask a lead.'
const RENTALS = ['dept-ski', 'dept-snowboard']

const publicAnswers: Answer[] = [
  /* ---------------- Junior Trade ---------------- */
  {
    ...pubAnswerBase,
    id: 'ans-jrt-package',
    type: 'answer',
    title: 'What comes in a Junior Trade package, and what does it cost?',
    aka: ['package price', 'how much is junior trade', 'what’s included', 'starting price', 'used package', 'new package'],
    answer:
      'Each package includes skis or a snowboard, boots, bindings, ASTM (binding release check and adjustment), friction wax and free in-season size exchanges. The public page lists used packages from $164.99, new ski packages from $279.99, and new snowboard packages from $309.99 or $359.99.',
    rules: ['Quote these as published “starting at” prices; the actual price depends on the equipment chosen.'],
    exclusions: ['Epic Pass holder discounts don’t apply to Junior Trade ski and snowboard packages.'],
    escalation: CONFIRM,
    departmentIds: ['dept-jr-trades'],
    sourceIds: ['src-pub-jrt-program'],
    links: [
      { type: 'workflow', id: 'wf-jrt-fitting', nodeId: 'tradein' },
      { type: 'answer', id: 'ans-jrt-new-price' },
      { type: 'answer', id: 'ans-pass-holder' },
    ],
  },
  {
    ...pubAnswerBase,
    id: 'ans-jrt-size-exchange',
    type: 'answer',
    title: 'The child outgrew their gear mid-season. Can they swap sizes?',
    aka: ['size exchange', 'swap size', 'bigger size', 'grew', 'too small', 'mid-season'],
    answer:
      'Yes. The public page says in-season size exchanges are free: if the child needs a bigger size at any time during the season, the family brings the gear in and it’s exchanged for a bigger size at no charge.',
    nextSteps: ['Fit the child for the next size as in a normal fitting.'],
    escalation: 'How exchanges are recorded, and what happens when the next size is out of stock, haven’t been captured. Ask a lead.',
    departmentIds: ['dept-jr-trades'],
    sourceIds: ['src-pub-jrt-program'],
    links: [
      { type: 'workflow', id: 'wf-jrt-fitting', nodeId: 'checkin-appt' },
      { type: 'answer', id: 'ans-jrt-out-of-stock' },
    ],
  },
  {
    ...pubAnswerBase,
    id: 'ans-jrt-sizes',
    type: 'answer',
    title: 'Is this child too big (or too small) for Junior Trade?',
    aka: ['size range', 'too big', 'too small', 'how big', 'adult size', 'which sizes', 'cm'],
    answer:
      'Junior Trade covers skis 80–160 cm with ski boots 14.0–27.5, and snowboards 90–145 cm with snowboard boots kids’ 13 to adult 7 (each depending on the package). Outside those ranges, adult equipment is available to buy instead.',
    rules: ['Every size is subject to availability.'],
    escalation: CONFIRM,
    departmentIds: ['dept-jr-trades'],
    sourceIds: ['src-pub-jrt-program'],
    links: [
      { type: 'workflow', id: 'wf-jrt-fitting', nodeId: 'ski-out' },
      { type: 'answer', id: 'ans-season-sizes' },
    ],
  },
  {
    ...pubAnswerBase,
    id: 'ans-jrt-appointments',
    type: 'answer',
    title: 'Does the family need an appointment? Can one cover two kids?',
    aka: ['appointment', 'book', 'walk in', 'siblings', 'two kids', 'multiple children', 'wait time'],
    answer:
      'Appointments are highly recommended but not required. Walk-ins join a queue and are helped first come, first served once scheduled appointments are honored, so waits can be unpredictable. Each appointment covers one child, so siblings need one each.',
    nextSteps: ['For a walk-in, explain the queue and the likely wait before they commit.'],
    escalation: 'How the walk-in queue is run in store hasn’t been captured. Ask a lead.',
    departmentIds: ['dept-jr-trades'],
    sourceIds: ['src-pub-jrt-program'],
    links: [
      { type: 'workflow', id: 'wf-jrt-fitting', nodeId: 'checkin-walk' },
      { type: 'workflow', id: 'wf-jrt-fitting', nodeId: 'checkin-appt' },
    ],
  },

  /* ---------------- Rentals ---------------- */
  {
    ...pubAnswerBase,
    id: 'ans-season-rental',
    type: 'answer',
    title: 'How much is a season rental, and what’s included?',
    aka: ['season rental', 'seasonal', 'rent for the season', 'season lease', 'sport package', 'demo package', 'how much to rent'],
    answer:
      'The public page lists four season packages for 2026/27: Sport Ski and Sport Snowboard at $149 a year, and Demo Ski and Demo Snowboard at $249 a year. Boots, bindings and ski poles are included, and customers may bring their own boots to have the bindings fitted.',
    rules: ['Models and brands vary by location and are first come, first served.', 'The price is the same whenever in the season they rent.'],
    exclusions: ['Epic Mountain Rewards don’t apply to season rentals.'],
    nextSteps: [
      'Recommend reserving online; walk-ups are welcome but inventory is limited.',
      'At pickup they need a credit card and ski or snowboard socks.',
    ],
    escalation: CONFIRM,
    departmentIds: RENTALS,
    sourceIds: ['src-pub-season-rentals'],
    links: [
      { type: 'answer', id: 'ans-season-return' },
      { type: 'answer', id: 'ans-season-sizes' },
    ],
  },
  {
    ...pubAnswerBase,
    id: 'ans-season-return',
    type: 'answer',
    title: 'When is season rental gear due back, and what if it’s lost or damaged?',
    aka: ['return date', 'due back', 'end of season', 'lost', 'damaged', 'stolen', 'deposit'],
    answer:
      'Season rental gear goes back in store to the same location it came from by May 1, 2027. The renter is responsible for loss, damage or theft: a deposit is taken at pickup and applied if the gear isn’t returned or comes back damaged.',
    escalation: 'The deposit amount and how damage is assessed haven’t been captured. Ask a lead.',
    departmentIds: RENTALS,
    sourceIds: ['src-pub-season-rentals'],
    links: [
      { type: 'workflow', id: 'wf-ski-return', nodeId: 'start' },
      { type: 'answer', id: 'ans-season-rental' },
    ],
  },
  {
    ...pubAnswerBase,
    id: 'ans-season-sizes',
    type: 'answer',
    title: 'Which sizes do season rentals come in? Are they for kids?',
    aka: ['rental sizes', 'kids rental', 'boot size', 'pole size', 'wide board', 'child season rental'],
    answer:
      'Season rentals come in skis 135–185, snowboards 130–162 (with wide options), men’s ski boots 25–32, women’s ski boots 22–27, men’s snowboard boots 7–15, women’s snowboard boots 4–10 and poles 44–54. Smaller kids are usually better served by Junior Trade.',
    rules: ['Gear is limited and no size is guaranteed until the customer is in store for pickup.'],
    escalation: CONFIRM,
    departmentIds: RENTALS,
    sourceIds: ['src-pub-season-rentals'],
    links: [
      { type: 'answer', id: 'ans-jrt-sizes' },
      { type: 'department', id: 'dept-jr-trades' },
    ],
  },
  {
    ...pubAnswerBase,
    id: 'ans-day-rental-discounts',
    type: 'answer',
    title: 'Are there discounts on day rentals?',
    aka: ['rental discount', 'book ahead', 'save on rentals', 'pass holder rental', 'My Epic Gear', '20% off'],
    answer:
      'The public rentals page offers two: booking online in advance saves up to 20%, and Epic Pass holders get 20% off rentals with Epic Mountain Rewards. Rentals come in Sport, Performance and Demo packages and can be picked up at any of the seven stores.',
    escalation: 'Whether the two discounts combine isn’t stated on the page. Ask a lead.',
    departmentIds: RENTALS,
    sourceIds: ['src-pub-day-rentals'],
    links: [
      { type: 'workflow', id: 'wf-ski-intake', nodeId: 'has-res' },
      { type: 'answer', id: 'ans-pass-holder' },
    ],
  },

  /* ---------------- Service & boot fit ---------------- */
  {
    ...pubAnswerBase,
    id: 'ans-tune-prices',
    type: 'answer',
    title: 'How much is a tune or wax?',
    aka: ['tune price', 'wax price', 'edge', 'stone grind', 'base repair', 'turnaround', 'how long'],
    answer:
      'As published: Performance Tune (stone grind, edges sharpened and polished, machine wax) $59; Professional Tune (adds base repair) $79; Hand Wax $23; Edge & Machine Wax $35; Edge & Hand Wax $45. The shop aims to turn work around in no more than 3 days.',
    rules: ['Repairs are assessed and quoted by a tech, with a free estimate.'],
    exceptions: ['Epic Pass holders get 50% off one Edge & Wax and one free machine wax per year.'],
    nextSteps: ['If the customer isn’t sure what they need, have a tech look at the gear and recommend a service.'],
    escalation: CONFIRM,
    departmentIds: ['dept-service', ...RENTALS],
    sourceIds: ['src-pub-tunes'],
    links: [
      { type: 'workflow', id: 'wf-jrt-tune', nodeId: 'start' },
      { type: 'workflow', id: 'wf-jrt-repair', nodeId: 'start' },
    ],
  },
  {
    ...pubAnswerBase,
    id: 'ans-boot-fit',
    type: 'answer',
    title: 'What boot fitting packages are there?',
    aka: ['boot fit', 'bootfitting', 'footbed', 'insole', 'Sidas', 'foot scan', 'punch', 'heat mold'],
    answer:
      'Basic is included: assessment, a 2D foot scan, sizing, width and a liner heat mold. Performance Fit ($85) adds a drop-in footbed and unlimited boot adjustments; Premium Fit ($210) has a custom footbed and unlimited adjustments. Only Performance and Premium include the Performance Guarantee.',
    rules: ['With Basic, extra bootwork is charged at the shop rate of $90 an hour.', 'The foot scan and its emailed report are free, with or without a purchase.'],
    escalation: CONFIRM,
    departmentIds: ['dept-service', ...RENTALS],
    sourceIds: ['src-pub-boot-fit'],
    links: [
      { type: 'workflow', id: 'wf-ski-boot-fit', nodeId: 'start' },
      { type: 'answer', id: 'ans-performance-guarantee' },
    ],
  },
  {
    ...pubAnswerBase,
    id: 'ans-performance-guarantee',
    type: 'answer',
    title: 'The customer isn’t happy with their new skis, board or boots. What does the guarantee cover?',
    aka: ['guarantee', 'performance guarantee', 'return', 'exchange', 'not happy', 'doesn’t fit', 'refund'],
    answer:
      'Under the Performance Guarantee, if the fit isn’t right they can bring the gear back within 3 uses and within a year of purchase. Staff dial in the fit, or exchange it at no extra cost; if the replacement costs more, they may owe the difference.',
    rules: ['For boots, the guarantee applies only with the Performance Fit or Premium Fit package.'],
    escalation: 'How exchanges and price differences are processed hasn’t been captured. Ask a lead.',
    departmentIds: ['dept-service'],
    sourceIds: ['src-pub-guarantee'],
    links: [
      { type: 'answer', id: 'ans-boot-fit' },
    ],
  },

  /* ---------------- Across departments ---------------- */
  {
    ...pubAnswerBase,
    id: 'ans-pass-holder',
    type: 'answer',
    title: 'The customer has an Epic Pass. What do they get, and what’s excluded?',
    aka: ['epic pass', 'pass holder', 'passholder discount', 'Epic Mountain Rewards', 'proof of pass', 'exclusions'],
    answer:
      'Pass holder benefits need a current 2026/27 Epic Pass, shown as the physical pass or the purchase confirmation email at the time of purchase. Published benefits include 20% off rentals and, for tunes, 50% off one Edge & Wax plus one free machine wax a year.',
    rules: ['No valid proof of purchase may mean no pass holder benefit.'],
    exclusions: [
      'Ski & snowboard clearance',
      'Test and demo equipment',
      'Junior Trade ski & snowboard packages',
      'Oakley META and Insta360 products',
      'All bicycles',
      'Season rentals (Epic Mountain Rewards don’t apply)',
    ],
    escalation: 'Store promotions change through the season. Check with a lead for what’s running today.',
    departmentIds: ['dept-service', ...RENTALS, 'dept-jr-trades'],
    sourceIds: ['src-pub-pass-holder', 'src-pub-day-rentals', 'src-pub-tunes', 'src-pub-season-rentals'],
    links: [
      { type: 'answer', id: 'ans-day-rental-discounts' },
      { type: 'answer', id: 'ans-tune-prices' },
    ],
  },
  {
    ...pubAnswerBase,
    id: 'ans-store-locations',
    type: 'answer',
    title: 'Where are the other stores?',
    aka: ['locations', 'address', 'other store', 'nearest store', 'Front Range', 'Frisco', 'Boulder', 'Aurora', 'Littleton', 'Westminster', 'Park Meadows', 'Colorado Springs'],
    answer:
      'Seven stores: Aurora (2650 S Havana St), Boulder (2525 Arapahoe Ave), Colorado Springs (2454 Montebello Square Dr), Frisco (223 Lusher Ct), Littleton (8100 W Crestline Ave, with year-round clearance), Park Meadows (8691 Park Meadows Center Dr, Lone Tree) and Westminster (9170 Wadsworth Pkwy).',
    escalation: 'Store hours and phone numbers are on each store’s public page. How staff check stock at another store hasn’t been captured.',
    departmentIds: ['dept-jr-trades', ...RENTALS, 'dept-service'],
    sourceIds: ['src-pub-locations'],
    links: [
      { type: 'workflow', id: 'wf-jrt-out-of-stock', nodeId: 'other' },
      { type: 'answer', id: 'ans-jrt-out-of-stock' },
    ],
  },
]

/* The public program page adds detail to two v3 answers. Replaced only if
   nobody has edited them (the normal seed-update rule). */
const tradeIn = answers.find((a) => a.id === 'ans-jrt-trade-in')!
Object.assign(tradeIn, {
  updatedAt: T4,
  sourceIds: ['src-jrt-website', 'src-pub-jrt-program'],
  answer:
    'The public program pages describe trade-in credit of 50% of the original purchase price toward a bigger size, for equipment bought new or used, even when it’s kept for more than one year. There’s no return deadline: the family owns it as long as it fits, and it can be passed down to siblings.',
  rules: ['Quote only what the public program page states.', 'Bike Junior Trade is different: up to 50% back, based on a mechanic’s assessment.'],
  escalation: 'The Toolkit’s trade-in tiers don’t match the public page yet (see Review). Verify eligibility, condition requirements and current terms with a lead before presenting them as confirmed policy.',
  links: [
    { type: 'workflow', id: 'wf-jrt-fitting', nodeId: 'tradein' },
    { type: 'answer', id: 'ans-jrt-package' },
  ],
})
const newPrice = answers.find((a) => a.id === 'ans-jrt-new-price')!
Object.assign(newPrice, {
  updatedAt: T4,
  sourceIds: ['src-jrt-field-notes', 'src-pub-jrt-program'],
  rules: [
    'Treat these figures as estimates from the floor, not published prices.',
    'The public page lists used packages from $164.99 and new ski packages from $279.99 — see “What comes in a Junior Trade package”.',
  ],
  links: [...newPrice.links, { type: 'answer', id: 'ans-jrt-package' }],
})

const publicNotes: Note[] = [
  {
    ...q(
      'q-toolkit-policy-public',
      'The Toolkit’s trade-in tiers don’t match the public page',
      'The Toolkit credits 50% in Years 1–2 and 40% in Year 3, and only for equipment bought new from us; used purchases are left unresolved. The public Junior Trade page (read 28 Nov 2026) says 50% of the original purchase price for equipment bought new or used, “even if you keep it for more than one year”. Confirm the current terms with a lead, then update Toolkit → Trade-in policy.',
      [
        { type: 'answer', id: 'ans-jrt-trade-in' },
        { type: 'source', id: 'src-pub-jrt-program' },
      ],
    ),
    createdAt: T4,
    updatedAt: T4,
  },
]

const publicGlossary: GlossaryEntry[] = [
  {
    ...g('gl-performance-guarantee', 'Performance Guarantee', 'process', 'The store’s published promise on skis, snowboards and boots: bring them back within 3 uses and a year of purchase to have the fit dialled in or to exchange them. Boots qualify only with the Performance or Premium Fit package.', {
      departmentIds: ['dept-service'],
    }),
    status: 'unverified',
    illustrative: false,
    sourceIds: ['src-pub-guarantee'],
    createdAt: T4,
    updatedAt: T4,
  },
  {
    ...g('gl-epic-mountain-rewards', 'Epic Mountain Rewards', 'general', 'The Epic Pass holder benefits used at the stores, such as 20% off rentals and tune discounts. They don’t apply to season rentals.', {
      aka: ['EMR', 'pass holder benefits'],
      departmentIds: ['dept-ski', 'dept-snowboard', 'dept-service'],
    }),
    status: 'unverified',
    illustrative: false,
    sourceIds: ['src-pub-pass-holder', 'src-pub-day-rentals'],
    createdAt: T4,
    updatedAt: T4,
  },
  {
    ...g('gl-season-rental', 'Season rental', 'process', 'Ski or snowboard equipment rented for the whole winter (Sport or Demo package), picked up at a store and returned there by the end of the season.', {
      aka: ['seasonal rental', 'season lease'],
      departmentIds: ['dept-ski', 'dept-snowboard'],
    }),
    status: 'unverified',
    illustrative: false,
    sourceIds: ['src-pub-season-rentals'],
    createdAt: T4,
    updatedAt: T4,
  },
]


/* ------------------------------------------------------------------ */
/* Content v5 — verification, bikes, programs & seasons               */
/* ------------------------------------------------------------------ */
const T5 = '2026-11-28T21:00:00.000Z'

/* The store's own public pages are authorized sources for exactly what they
   state. Answers that restate only those pages are Verified against them. */
const AUTHORIZED_NOTE = 'The store’s official public page: authorized for exactly what it states, as of the date read.'
for (const src of publicSources) Object.assign(src, { authorized: true, status: 'verified', updatedAt: T5, lastVerifiedAt: T5, notes: AUTHORIZED_NOTE })
const jrtWebsite = sources.find((x) => x.id === 'src-jrt-website')!
Object.assign(jrtWebsite, { authorized: true, status: 'verified', updatedAt: T5, lastVerifiedAt: T5, notes: AUTHORIZED_NOTE })

const SAY: Record<string, string> = {
  'ans-jrt-package':
    'Every Junior Trade package comes with skis or a snowboard, boots, bindings, the binding release check and adjustment, and a wax — plus free size swaps all season. Used packages start at $164.99, and new ones at $279.99 for skis.',
  'ans-jrt-size-exchange': 'Yes — size swaps during the season are free. Bring the gear in whenever they outgrow it and we’ll move them up a size.',
  'ans-jrt-sizes':
    'Junior Trade covers skis from 80 to 160 cm and snowboards from 90 to 145 cm, with boots to match. If they’re bigger than that, we’ll set them up with adult equipment instead.',
  'ans-jrt-appointments':
    'We really recommend booking, because walk-ins wait until the booked appointments are seen. Each appointment is for one child, so book one for each of your kids.',
  'ans-jrt-trade-in':
    'When your child outgrows their gear, bring it back and you get 50% of what you paid toward the next size — whether you bought it new or used, and even if you’ve had it more than a year.',
  'ans-season-rental':
    'A season rental is $149 for the Sport package or $249 for Demo, for skis or a snowboard. Boots, bindings and poles are included, and you keep it all season.',
  'ans-season-return': 'Bring it back to this store by May 1. The deposit we take at pickup covers anything that’s lost or damaged.',
  'ans-season-sizes': 'Season rentals start at 135 cm skis and 130 cm boards. For smaller kids, Junior Trade is usually the better deal.',
  'ans-day-rental-discounts': 'Booking online ahead saves up to 20%, and Epic Pass holders get 20% off rentals.',
  'ans-tune-prices':
    'A Performance Tune is $59, a Professional Tune with base repair is $79, and a wax starts at $23. We aim to have it back to you within three days.',
  'ans-boot-fit':
    'The basic fitting is included. Performance Fit is $85 and adds a footbed and unlimited adjustments; Premium Fit is $210 with a custom footbed. Both of those come with our Performance Guarantee.',
  'ans-performance-guarantee':
    'If it isn’t right, bring it back within three uses and a year of buying it. We’ll fix the fit or exchange it — you’d only pay the difference if the new one costs more.',
  'ans-pass-holder':
    'With your 2026/27 Epic Pass you get 20% off rentals and tune discounts — just show your pass or the confirmation email when you pay. A few things are excluded, like Junior Trade packages, demo gear and bikes.',
  'ans-store-locations':
    'We have seven stores: Aurora, Boulder, Colorado Springs, Frisco, Littleton, Park Meadows in Lone Tree, and Westminster.',
}

/* ---------------- Bike shop (public pages) ---------------- */
const bikeSources: Source[] = [
  pub('src-pub-bike-services', 'Bike shop services — public page', 'bike-shop-services', 'Bike tunes and prices, repairs, the e-bike tax credit and post-purchase perks.'),
  pub('src-pub-tune-for-life', 'Tune for Life — public page', 'tune-for-life', 'Free annual adjustment and tune-up for new bikes: what’s included, the window and participating stores.'),
  pub('src-pub-bike-jrt', 'Bike Junior Trade — public page', 'junior-trade-bike', 'How Bike Junior Trade works.'),
  pub('src-pub-trek-financing', 'Trek Financing — public page', 'trek-financing', 'Trek Financing (Citizens Pay): offers and terms.'),
].map((x) => ({ ...x, createdAt: T5, updatedAt: T5, authorized: true, status: 'verified' as const, lastVerifiedAt: T5, notes: AUTHORIZED_NOTE }))

const bikes: Department = {
  id: 'dept-bike',
  type: 'department',
  code: 'BKE',
  accent: 'glacier',
  emblem: 'none',
  order: 5,
  title: 'Bike Shop',
  tagline: 'Bike tunes, repairs, Tune for Life & kids’ bikes',
  summary: 'Bike tune-ups and repairs, the free Tune for Life on new bikes, Bike Junior Trade and financing.',
  description: 'Built from the public Epic Mountain Gear bike pages (read 28 Nov 2026). No bike workflows have been captured yet.',
  sections: [],
  responsibilities: ['Bike tune-ups and repairs, with a free estimate', 'Free fit and adjustments on bikes bought in store', 'Bike Junior Trade assessments', 'Explaining Tune for Life and financing'],
  status: 'verified',
  illustrative: false,
  createdAt: T5,
  updatedAt: T5,
  lastVerifiedAt: T5,
  sourceIds: ['src-pub-bike-services', 'src-pub-tune-for-life'],
}

const bikeBase = { ...answerBase, createdAt: T5, updatedAt: T5, status: 'verified' as const, lastVerifiedAt: T5, illustrative: false, departmentIds: ['dept-bike'] }
const bikeAnswers: Answer[] = [
  {
    ...bikeBase,
    id: 'ans-bike-tunes',
    type: 'answer',
    title: 'How much is a bike tune-up?',
    aka: ['bike tune', 'tune up', 'bike service', 'overhaul', 'basic tune', 'expert tune', 'pro tune'],
    answer:
      'As published: Basic Tune-up $100 (adjustments, alignment, lube, wheel truing, safety check); Expert Tune-up $150 (Basic plus a drivetrain clean); Pro Tune-up $350, a full overhaul that adds new cables and housing, bearings, freehub service, bar tape and suspension maintenance.',
    rules: ['Repairs are assessed and quoted by a tech, with a free estimate.', 'The shop works on all makes and models, including brands it doesn’t carry.'],
    sayThis: 'The Basic tune-up is $100, the Expert with a drivetrain clean is $150, and the Pro overhaul is $350. If something’s broken, we’ll give you a free estimate first.',
    escalation: CONFIRM,
    sourceIds: ['src-pub-bike-services'],
    links: [{ type: 'answer', id: 'ans-bike-tune-for-life' }],
  },
  {
    ...bikeBase,
    id: 'ans-bike-tune-for-life',
    type: 'answer',
    title: 'The customer bought a new bike from us. Do they get free tune-ups?',
    aka: ['tune for life', 'free tune', 'free tune-up', 'annual tune', 'free adjustment', 'new bike perks'],
    answer:
      'Yes, under Tune for Life: a new bike bought at a participating store gets a free annual adjustment and one free tune-up a year for as long as they own it. The free tune-up has to be scheduled between October 1 and January 31. Parts, and the labor to fit them, cost extra.',
    rules: [
      'Participating stores: Aurora, Westminster, Littleton, Colorado Springs, Park Meadows and Boulder. Bikes bought at any of them can be tuned at any of them.',
      'Original purchaser only; proof of purchase may be required. Appointments may be needed.',
      'Can upgrade at a lower cost: Expert Tune pay $40, Pro Tune pay $260.',
    ],
    exclusions: ['Used bikes', 'Bikes bought at Frisco — and Frisco doesn’t do the free tune for bikes bought elsewhere'],
    sayThis: 'Yes — because you bought it new here, you get a free tune-up every year between October and January, plus free adjustments anytime. Parts are extra.',
    escalation: CONFIRM,
    sourceIds: ['src-pub-tune-for-life', 'src-pub-bike-services'],
    programIds: ['prog-tune-for-life'],
    links: [{ type: 'answer', id: 'ans-bike-tunes' }],
  },
  {
    ...bikeBase,
    id: 'ans-bike-guarantee',
    type: 'answer',
    title: 'The customer isn’t happy with the bike they just bought. What can we do?',
    aka: ['bike return', 'bike guarantee', 'wrong bike', '30 day', 'bike fit', 'free adjustment'],
    answer:
      'Every bike bought in store comes with a free basic fit and free adjustments anytime during store hours. Under the 30-day Performance Guarantee, if they aren’t satisfied they can bring it back within 30 days in like-new condition and the team will find a bike that suits them better.',
    sayThis: 'Bring it back within 30 days in like-new condition and we’ll find you a bike that fits you better. And adjustments are always free.',
    escalation: CONFIRM,
    sourceIds: ['src-pub-guarantee', 'src-pub-bike-services'],
    links: [{ type: 'glossary', id: 'gl-performance-guarantee' }],
  },
  {
    ...bikeBase,
    id: 'ans-bike-junior-trade',
    type: 'answer',
    title: 'How does Bike Junior Trade work?',
    aka: ['kids bike', 'bike trade in', 'outgrew bike', 'balance bike', 'junior bike'],
    answer:
      'Families buy a two-wheel kids’ pedal bike. When the child outgrows it, they bring it back and get up to 50% of the purchase price back, based on the mechanic’s assessment, toward the next one. Which bikes are available varies by store.',
    rules: ['The credit is “up to” 50%: it depends on the mechanic’s assessment, unlike ski and snowboard Junior Trade.'],
    sayThis: 'Buy their bike here, and when they outgrow it you can get up to half the price back toward the next size — our mechanics check it over to set the amount.',
    escalation: CONFIRM,
    departmentIds: ['dept-bike', 'dept-jr-trades'],
    sourceIds: ['src-pub-bike-jrt'],
    links: [{ type: 'answer', id: 'ans-jrt-trade-in' }],
  },
  {
    ...bikeBase,
    id: 'ans-trek-financing',
    type: 'answer',
    title: 'Can the customer pay over time?',
    aka: ['financing', 'pay later', 'monthly payments', 'Citizens Pay', 'Trek financing', '0% APR'],
    answer:
      'Yes, with Trek Financing (a Citizens Pay line of credit), subject to credit approval, for skis, boards and bikes. Offers include 0% APR for 12 months then 15.99% for the remaining term; terms run 24–36 months, with $0 down and an instant decision.',
    rules: ['The first purchase must include equipment and meet a minimum of $199–$499.', 'Promotional rates depend on creditworthiness; the standard rate is 29.99% APR.'],
    sayThis: 'You can spread it out with Trek Financing — no money down, an instant decision, and offers as low as 0% for the first year, subject to credit approval.',
    escalation: 'For anything beyond the published offers, point the customer to the Citizens Pay terms. Don’t advise on credit.',
    departmentIds: ['dept-bike', 'dept-service'],
    sourceIds: ['src-pub-trek-financing'],
    programIds: ['prog-trek-financing'],
    links: [],
  },
  {
    ...bikeBase,
    id: 'ans-ebike-credit',
    type: 'answer',
    title: 'Is there a discount on e-bikes?',
    aka: ['e-bike', 'ebike', 'electric bike', 'tax credit', 'Colorado credit', '$225'],
    answer: 'The bike shop page offers $225 off an e-bike with proof of Colorado residency, through the Colorado E-Bike Tax Credit, available in store now.',
    sayThis: 'If you live in Colorado, you can get $225 off an e-bike — just bring proof of residency.',
    escalation: 'How the credit is applied at the register hasn’t been captured. Ask a lead.',
    sourceIds: ['src-pub-bike-services'],
    programIds: ['prog-ebike-credit'],
    links: [],
  },
]

/* ---------------- Programs & seasons ---------------- */
const P_EXCLUDED = [
  'Ski & snowboard clearance',
  'Test and demo equipment',
  'Junior Trade ski & snowboard packages',
  'Oakley META and Insta360 products',
  'All bicycles',
]
const term = (t: Omit<ProgramTerm, 'status' | 'lastVerifiedAt'>): ProgramTerm => ({ status: 'verified', lastVerifiedAt: T5, ...t })
const progBase = { status: 'verified' as const, illustrative: false, createdAt: T5, updatedAt: T5, lastVerifiedAt: T5 }

const programs: Program[] = [
  {
    ...progBase,
    id: 'prog-black-friday',
    type: 'program',
    kind: 'promotion',
    title: 'Black Friday – Cyber Monday',
    summary: 'Epic Pass holders save 20% on select winter gear, and every shopper spending $250 or more gets a $50 gift card — in store only.',
    departmentIds: ['dept-ski', 'dept-snowboard', 'dept-service'],
    locations: 'All seven stores, in store only',
    sourceIds: ['src-pub-pass-holder', 'src-pub-locations'],
    terms: [
      term({
        id: 'bf-2026',
        label: 'Black Friday 2026',
        from: '2026-11-27',
        to: '2026-11-30',
        eligibility: '20% off: 2026/27 Epic Pass holders, with the pass or the purchase confirmation email. Gift card: anyone spending $250 or more in store.',
        rules: [
          'Pass holders save 20% on select winter gear: this season’s select skis, boards, apparel and more.',
          'Spend $250 or more in store and get a $50 gift card.',
          'In store only, at any of the seven stores.',
          'Restrictions and exclusions may apply — see an associate for complete details.',
        ],
        exclusions: P_EXCLUDED,
        sourceIds: ['src-pub-pass-holder', 'src-pub-locations'],
      }),
    ],
  },
  {
    ...progBase,
    id: 'prog-pass-holder',
    type: 'program',
    kind: 'seasonal',
    title: 'Epic Pass holder benefits',
    summary: 'What a current Epic Pass gets at the stores, and what it doesn’t.',
    departmentIds: ['dept-ski', 'dept-snowboard', 'dept-service', 'dept-jr-trades'],
    locations: 'All seven stores',
    sourceIds: ['src-pub-pass-holder', 'src-pub-day-rentals', 'src-pub-tunes'],
    terms: [
      term({
        id: '2026-27',
        label: '2026–27 season',
        eligibility: 'A 2026/27 Epic Pass at the time of purchase, shown as the physical pass or the purchase confirmation email.',
        rules: [
          '20% off gear rentals with Epic Mountain Rewards.',
          '50% off one Edge & Wax and one free machine wax per year.',
          'No valid proof of purchase may mean no benefit.',
        ],
        exclusions: [...P_EXCLUDED, 'Season rentals (Epic Mountain Rewards don’t apply)'],
        sourceIds: ['src-pub-pass-holder', 'src-pub-day-rentals', 'src-pub-tunes', 'src-pub-season-rentals'],
      }),
    ],
  },
  {
    ...progBase,
    id: 'prog-season-rentals',
    type: 'program',
    kind: 'seasonal',
    title: 'Season ski & board rentals',
    summary: 'Ski or snowboard equipment for the whole winter, picked up and returned at the same store.',
    departmentIds: ['dept-ski', 'dept-snowboard'],
    locations: 'All seven stores (and select Breeze locations)',
    sourceIds: ['src-pub-season-rentals'],
    terms: [
      term({
        id: '2026-27',
        label: '2026–27 season',
        to: '2027-05-01',
        eligibility: 'Anyone; sizes start at 135 cm skis and 130 cm boards.',
        rules: [
          'Sport Ski or Sport Snowboard $149 a year; Demo Ski or Demo Snowboard $249 a year.',
          'Boots, bindings and ski poles included; own boots welcome.',
          'Bring a credit card and ski or snowboard socks to pickup. A deposit is taken.',
          'Same price whenever in the season; first come, first served.',
          'Return to the same store by May 1, 2027.',
        ],
        exclusions: ['Epic Mountain Rewards'],
        sourceIds: ['src-pub-season-rentals'],
      }),
    ],
  },
  {
    ...progBase,
    id: 'prog-junior-trade',
    type: 'program',
    kind: 'permanent',
    title: 'Junior Trade (ski & snowboard)',
    summary: 'Kids’ ski and snowboard packages the family owns while they fit, traded in for 50% toward the next size.',
    departmentIds: ['dept-jr-trades'],
    locations: 'All seven stores',
    sourceIds: ['src-pub-jrt-program', 'src-jrt-website'],
    workflowIds: ['wf-jrt-fitting', 'wf-jrt-out-of-stock'],
    terms: [
      term({
        id: 'current',
        label: 'Current terms',
        eligibility: 'Kids in the Junior Trade size ranges: skis 80–160 cm, snowboards 90–145 cm.',
        rules: [
          'Packages: skis or snowboard, boots, bindings, ASTM and friction wax. Used from $164.99; new ski from $279.99; new snowboard $309.99 or $359.99.',
          'Trade-in: 50% of the original purchase price toward a bigger size — bought new or used, even when kept more than one year.',
          'No return deadline; gear can be passed down to siblings.',
          'Free in-season size exchanges.',
          'One child per appointment; walk-ins queue after appointments.',
        ],
        exclusions: ['Epic Pass holder discounts'],
        sourceIds: ['src-pub-jrt-program', 'src-jrt-website'],
      }),
    ],
  },
  {
    ...progBase,
    id: 'prog-tune-for-life',
    type: 'program',
    kind: 'seasonal',
    title: 'Tune for Life — free annual bike tune-up',
    summary: 'New bikes bought at a participating store get one free tune-up a year, scheduled in the cycling off-season.',
    departmentIds: ['dept-bike'],
    locations: 'Aurora, Westminster, Littleton, Colorado Springs, Park Meadows, Boulder — not Frisco',
    recurStart: '10-01',
    recurEnd: '01-31',
    reviewLeadDays: 30,
    sourceIds: ['src-pub-tune-for-life'],
    terms: [
      term({
        id: '2026-27',
        label: '2026–27 off-season',
        from: '2026-10-01',
        to: '2027-01-31',
        eligibility: 'The original purchaser of a NEW bike bought at a participating Front Range store. Proof of purchase may be required.',
        rules: [
          'One free tune-up a year, scheduled October 1 – January 31; appointments may be required.',
          'Includes on-the-bike, brake, shifting and headset adjustments, wheel truing, frame wipe-down, e-bike software updates and a 25-point safety check.',
          'Free adjustments anytime.',
          'Parts, and the labor to install them, are extra.',
          'Upgrade for less: Expert Tune pay $40, Pro Tune pay $260.',
        ],
        exclusions: ['Used bikes', 'Bikes bought at Frisco', 'Not transferable'],
        sourceIds: ['src-pub-tune-for-life'],
      }),
    ],
  },
  {
    ...progBase,
    id: 'prog-ebike-credit',
    type: 'program',
    kind: 'promotion',
    title: 'Colorado e-bike credit — $225 off',
    summary: '$225 off an e-bike with proof of Colorado residency, through the Colorado E-Bike Tax Credit.',
    departmentIds: ['dept-bike'],
    locations: 'In store',
    sourceIds: ['src-pub-bike-services'],
    terms: [
      term({
        id: 'current',
        label: 'Current offer',
        eligibility: 'Colorado residents, with proof of residency.',
        rules: ['$225 off the next e-bike purchase.', 'Available in store now; no end date published.'],
        exclusions: [],
        sourceIds: ['src-pub-bike-services'],
      }),
    ],
  },
  {
    ...progBase,
    id: 'prog-trek-financing',
    type: 'program',
    kind: 'permanent',
    title: 'Trek Financing',
    summary: 'Pay over time with a Citizens Pay line of credit, subject to credit approval.',
    departmentIds: ['dept-bike', 'dept-service'],
    sourceIds: ['src-pub-trek-financing'],
    terms: [
      term({
        id: 'current',
        label: 'Current offers',
        eligibility: 'Subject to credit approval; the account must be in good standing.',
        rules: [
          'Offers by creditworthiness and term: 0% APR for 3 months; 7.99%–19.99% APR for 24 months; or 0% for 12 months then 15.99% for 24 months (36 in total).',
          'After the promotional term, 29.99% APR until paid in full.',
          '$0 down and an instant credit decision.',
          'First purchase must include equipment, minimum $199–$499; later purchases minimum $99.',
          'Late fees up to $8, up to six times a year.',
        ],
        exclusions: [],
        sourceIds: ['src-pub-trek-financing'],
      }),
    ],
  },
]

/* A Black Friday answer: shows how an answer about a promotion stops being
   current on its own once the promotion ends. */
const blackFridayAnswer: Answer = {
  ...answerBase,
  createdAt: T5,
  updatedAt: T5,
  status: 'verified',
  lastVerifiedAt: T5,
  illustrative: false,
  id: 'ans-black-friday',
  type: 'answer',
  title: 'Is there a Black Friday deal?',
  aka: ['black friday', 'cyber monday', 'sale', 'deal', 'gift card', 'holiday sale', 'promotion'],
  answer:
    'Through November 30, 2026, Epic Pass holders save 20% on select winter gear, and anyone who spends $250 or more in store gets a $50 gift card. In store only, at all seven stores; the usual pass holder exclusions apply.',
  rules: ['20% off needs a 2026/27 Epic Pass, shown as the pass or the confirmation email.'],
  exclusions: P_EXCLUDED,
  sayThis: 'Through Monday, pass holders get 20% off select winter gear, and if you spend $250 or more you’ll get a $50 gift card.',
  escalation: 'Which items are “select” isn’t listed publicly. Check with a lead.',
  departmentIds: ['dept-ski', 'dept-snowboard', 'dept-service'],
  programIds: ['prog-black-friday'],
  sourceIds: ['src-pub-pass-holder', 'src-pub-locations'],
  links: [{ type: 'answer', id: 'ans-pass-holder' }],
}

/* Verify the public-page answers; tie answers to the programs they rely on. */
const PROGRAM_OF: Record<string, string[]> = {
  'ans-jrt-package': ['prog-junior-trade'],
  'ans-jrt-size-exchange': ['prog-junior-trade'],
  'ans-jrt-sizes': ['prog-junior-trade'],
  'ans-jrt-appointments': ['prog-junior-trade'],
  'ans-jrt-trade-in': ['prog-junior-trade'],
  'ans-season-rental': ['prog-season-rentals'],
  'ans-season-return': ['prog-season-rentals'],
  'ans-season-sizes': ['prog-season-rentals'],
  'ans-day-rental-discounts': ['prog-pass-holder'],
  'ans-pass-holder': ['prog-pass-holder'],
}
const verifiedAnswers = [...publicAnswers, tradeIn]
for (const a of verifiedAnswers) {
  Object.assign(a, { status: 'verified', lastVerifiedAt: T5, updatedAt: T5, sayThis: SAY[a.id] })
  if (PROGRAM_OF[a.id]) a.programIds = PROGRAM_OF[a.id]
}
Object.assign(tradeIn, {
  escalation: 'Condition requirements and how the original price is looked up haven’t been captured. Ask a lead for anything unusual.',
  links: [...tradeIn.links, { type: 'answer', id: 'ans-bike-junior-trade' }],
})
const passHolder = publicAnswers.find((a) => a.id === 'ans-pass-holder')!
passHolder.departmentIds = [...passHolder.departmentIds, 'dept-bike']
passHolder.links = [...passHolder.links, { type: 'answer', id: 'ans-black-friday' }]
const perf = publicAnswers.find((a) => a.id === 'ans-performance-guarantee')!
perf.links = [...perf.links, { type: 'answer', id: 'ans-bike-guarantee' }]

/* The Toolkit question is settled: used purchases now earn the tiers. */
const policyNote = publicNotes.find((x) => x.id === 'q-toolkit-policy-public')!
Object.assign(policyNote, {
  updatedAt: T5,
  resolved: true,
  title: 'Toolkit trade-in credit for used purchases',
  body: 'The Toolkit credited only equipment bought new from us. The public Junior Trade page (read 28 Nov 2026) says equipment bought new or used earns 50% of the original purchase price, “even if you keep it for more than one year”.',
  answer:
    'Done 28 Nov 2026: equipment first bought used from us now earns the same tiers (Toolkit → Trade-in policy, “Include equipment first bought used from us”). The 50% / 40% age tiers are the owner’s and don’t contradict the public page, which only says the 50% credit still applies after the first year.',
})

const bikeGlossary: GlossaryEntry[] = [
  {
    ...g('gl-tune-for-life', 'Tune for Life', 'process', 'A free annual bike adjustment and one free tune-up a year, for as long as the original buyer owns a new bike bought at a participating store. The tune-up is scheduled October 1 – January 31.', {
      departmentIds: ['dept-bike'],
    }),
    status: 'verified',
    illustrative: false,
    lastVerifiedAt: T5,
    sourceIds: ['src-pub-tune-for-life'],
    createdAt: T5,
    updatedAt: T5,
  },
]
for (const gl of publicGlossary) Object.assign(gl, { status: 'verified', lastVerifiedAt: T5, updatedAt: T5 })

export const SEED_VERSION = 5

export const SEED_UPDATES: Record<number, { note: string; ids: string[] }> = {
  2: {
    note: 'Junior Trade employee field notes',
    ids: [
      'src-jrt-field-notes',
      'src-jrt-website',
      'sys-jrt-checkin',
      'sys-jrt-parent-form',
      'sys-jrt-astm-record',
      'eq-ipad',
      'wf-jrt-fitting',
      'wf-jrt-out-of-stock',
      'dept-jr-trades',
      'gl-jr',
      'gl-junior-trade',
      'gl-goldilocks',
      'gl-astm',
      'gl-front-range',
      'gl-appointment',
      'q-jr-meaning',
      'q-jrt-scope',
      'q-jrt-checkin',
      'q-jrt-walkin',
      'q-jrt-form',
      'q-jrt-pricing',
      'q-jrt-tradein',
      'q-jrt-astm',
      'q-jrt-locations',
    ],
  },
  3: {
    note: 'Answers: first standardized question-and-answer records',
    ids: answers.map((a) => a.id),
  },
  4: {
    note: 'Public Epic Mountain Gear pages: programs, rentals, service, pass holder benefits, stores',
    ids: [
      ...publicSources.map((x) => x.id),
      service.id,
      ...publicAnswers.map((a) => a.id),
      tradeIn.id,
      newPrice.id,
      ...publicNotes.map((x) => x.id),
      ...publicGlossary.map((x) => x.id),
    ],
  },
  5: {
    note: 'Verified public-page answers, Bike Shop, programs & seasons',
    ids: [
      ...publicSources.map((x) => x.id),
      jrtWebsite.id,
      ...bikeSources.map((x) => x.id),
      bikes.id,
      ...verifiedAnswers.map((a) => a.id),
      ...bikeAnswers.map((a) => a.id),
      blackFridayAnswer.id,
      ...programs.map((p) => p.id),
      policyNote.id,
      ...publicGlossary.map((x) => x.id),
      ...bikeGlossary.map((x) => x.id),
    ],
  },
}

export const seedEntities: Entity[] = [
  ...sources,
  ...publicSources,
  ...bikeSources,
  ...systems,
  ...equipment,
  ...workflows,
  ...departments,
  service,
  bikes,
  ...glossary,
  ...publicGlossary,
  ...bikeGlossary,
  ...notes,
  ...publicNotes,
  ...answers,
  ...publicAnswers,
  ...bikeAnswers,
  blackFridayAnswer,
  ...programs,
]
