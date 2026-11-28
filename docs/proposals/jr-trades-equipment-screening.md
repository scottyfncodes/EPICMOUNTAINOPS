# JR Trades Toolkit — Equipment Screening

*Written 28 Nov 2026.* A counter-side aid for spotting equipment that may not be eligible to come back into the JR Trades program: non-indemnified bindings and boots with excessive wear. It is a **preliminary screening aid** — never a substitute for the required technical inspection, testing or a qualified technician's approval.

## What exists and what we reuse

| Need | Existing piece | Decision |
|---|---|---|
| Storage | Idempotent migrations in `server/core.ts`; `products` kept out of `entities` so it never reaches readers | **One new table, `screening`** (bindings and boot references, JSONB, soft delete) plus **`screening_versions`** (every save, like `entity_versions`). Not in `entities`: indemnification lists are non-public documentation and must not ride along with `/api/content`, the offline copy or search. |
| Access | `requireCatalogReader` (owner only: passkey session or edit key), `requireEditor` + CSRF header | **Owner only, read and write** — the same rule as the product catalog. A read key, if ever shared, never opens it. |
| Photos | `images` table, in-browser compression (EXIF stripped), the Annotator (arrows, boxes, numbers, crop, **redact**) | Same table with a new `scope` column: screening photos are `scope = 'screening'`, never listed in the atlas library, refused by `/api/images`, served only by `/api/screening?photo=` to the owner, and fetched with headers into blob URLs. |
| Verification | "Verified needs an authorized source" (`verificationProblem`) | Same rule: a season record or boot reference is **confirmed** only when its source is marked authorized and it has a verified date. Everything else is visibly **Unverified**. |
| Device copy | Quote/catalog in `localStorage` only on trusted devices; sign-out clears `TOOLKIT_KEYS` | Same, with `ops.screening.v1` and `ops.screen.v1` added to the cleared keys. |
| Look | Field-manual tokens, toolkit sheets, `Pick`, `Flags`, `EmptyState` | Reused. Three new signal tokens (green / red / amber) — each with an icon and words, never colour alone. |

## Data (`shared/screening.ts`)

```ts
BindingRecord { id 'bnd-…', manufacturer, model, aliases[], markings?, distinguishing?, photos[], commonReject, notes?,
                seasons: BindingSeason[] }
BindingSeason { season '2026-27', indemnification 'indemnified'|'not-indemnified'|'unknown',
                eligibility 'eligible'|'ineligible'|'review'|'unknown', rejectionReason?,
                source? (indemnification list), policySource? (program policy), verifiedOn?, note? }
BootReference { id 'bcr-…', topic, condition 'acceptable'|'review'|'unacceptable', title, photos[] (side by side),
                explanation?, criterion? (quoted from the source), source?, verifiedOn?, fieldPhoto, notes? }
Source        { title, edition?, locator?, url?, authorized }
```

Indemnification and JR Trades eligibility are **separate fields with separate sources**. Seasons are history: a new list adds a season, older seasons stay and are labelled *Past season*.

## Signal rules (pure, unit-tested)

For the current season (automatic, rolls over 1 July; the owner can set it):

- **GREEN** — confirmed *indemnified* this season, and eligibility not *ineligible* or *review*. Always says "Continue required equipment inspection."
- **RED** — confirmed *not indemnified* this season, or *ineligible* backed by a confirmed program-policy source with a reason.
- **AMBER** — anything else: no record for this season (outdated), unconfirmed, unknown, technician review, or ineligible without a verified policy.
- **No search result is never red.** "Not in the reference — this does not mean it is non-indemnified."

## Screens (inside the Toolkit, one tap apart via a tool strip)

1. **Screen** `/toolkit/screen` — the checklist: binding (search → signal, *not found*, or *no bindings*), then each boot check with the reference photos beside it (OK · Unsure · Fails · N/A). Outcome: *Continue required inspection* only when everything checked is clear; *Ineligible under verified program policy* only with a confirmed basis (a red binding or a fail against a confirmed unacceptable reference); *Hold for technician review* always. Kept on the device; copyable summary; no customer details.
2. **Bindings** `/toolkit/bindings` (+ `/:id`) — instant search across manufacturer, model, aliases and markings; large signal; detail with photos, both statuses, reason, sources, verified date, season history, notes and change history. Owner add/edit; **bulk import** of a manufacturer list (CSV or one model per line) for one season and one source, preview first, one transaction, upserting by manufacturer + model/alias. An import never marks unlisted models non-indemnified.
3. **Common rejects** `/toolkit/rejects` — large photo cards of bindings marked *common reject* that are red this season. Marked but not confirmed → listed for the owner only, as waiting for verification.
4. **Boots** `/toolkit/boots` — the seven topics, each grouped Acceptable · Technician review · Unacceptable, side-by-side photos, annotations, criteria quoted from their source. Owner adds references and field photos (with a permission check and the redact tool).

## Not building

AI judgement of photos, automatic approvals, invented tolerances or measurements, seeded binding lists or photos, customer records, server-stored screenings, inventory or certification tracking. No new dependencies.
