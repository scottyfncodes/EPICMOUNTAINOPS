# Epic Mountain Ops 2.0 — Basecamp proposal

*Written 27 Nov 2026 (which happens to be Black Friday). Approved with the five recommended changes. Current status, known limitations and the Phase 2 starting point: §10.*

**In one line:** Keep the existing architecture, which is already the right one: one versioned JSONB entity store with id references, an authorized-source verification rule and a field-guide renderer. Add two content types (`program` and `answer`), work out seasonality from dates instead of storing it, and replace the Command Center with a calm search-first home. Do one thing first, before anything else: make production private. It is publicly readable today.

---

## 1. What exists today, and what we can reuse

| Layer | What's there | Reuse for 2.0 |
|---|---|---|
| **Storage** | Neon Postgres. One `entities` table (JSONB document per item, `type` column, soft delete), `entity_versions` (every revision), `images`, `app_meta`. Migrations are idempotent `CREATE … IF NOT EXISTS` and run on cold start. | **As is.** New types are new `type` values, so no table changes. |
| **Content model** (`shared/types.ts`) | `department`, `workflow` (nodes + edges inside the doc), `system`, `equipment`, `glossary`, `note` (question/observation), `source` (with `authorized`). Items reference each other by id only. | Extend `EntityType`. Keep the "reference, never copy" rule, which is what lets several navigation paths share one record. |
| **Verification** (`shared/validate.ts`, enforced on the server) | Four statuses: verified, observed, unverified, outdated. *Verified* requires a written reference or an `authorized` Source. Status changes are deliberate and recorded. `lastVerifiedAt` is stamped. | **Core of the trust model.** Extend the same rule to program season terms (§4). |
| **History** | Every save is versioned with one-tap restore, revision numbers, optimistic concurrency and an integrity report. | Use it for edit history. Season-to-season differences get their own structure (§4), because an edit log is not a season comparison. |
| **Seeding** | `SEED_VERSION` + `SEED_UPDATES`. It only refreshes starter items nobody has edited. | Ship illustrative programs and answers as seed v3, using the same mechanism. |
| **Field guide** (`explorer/Guide.tsx`) | Reads a workflow as numbered stages. Decisions are shown as choices, hand-offs as next chapters, and callouts carry provenance (tip / estimate / published / safety). | **This is already "decision nodes as simple screens".** Answer screens deep-link into it with `?node=`. |
| **Workflow map** (React Flow + dagre), route map, systems, glossary, Review, Capture, Annotator | A complete learning and authoring toolset. | Keep all of it, moved to *Explore & Learn* and the owner tools. None of it is deleted. |
| **Search** (`lib/search.ts`, MiniSearch) | Prefix and fuzzy search over every entity and every step, with deep links. | Add answer and program docs and boost them, so a question finds its answer before it finds a step. |
| **Client store** | Loads all content once and keeps a `localStorage` cache, so it already works with poor signal on the floor. | Seasonal state is worked out on the client from this payload. No new API is needed. |
| **Tests** | Vitest (≈41 unit tests) and a Playwright + axe e2e suite at iPhone SE, 14 Pro, 15 Pro Max and desktop. | Extend both: lifecycle tests with fixed dates, and a three-tap e2e budget. |

**Live content (production, checked today):** 74 entities (3 departments, 13 workflows, 8 systems, 13 equipment, 21 glossary, 13 notes, 3 sources), **0 verified**, 46 marked illustrative, no images, and no owner edits yet (no item has a `rev`). Changing the starter content is therefore low-risk, but the "verified" path has never been used in production.

## 2. Proposed information architecture

There are three kinds of records. Every screen is a view over them.

```
Department ──< Program ──< Answer >── Workflow (step)
   (where you work)  (what the customer is using)  (the question)  (how to do it)
          └──────────────── Glossary · System · Source ────────────────┘
```

- **Department** (existing): where the employee is standing. Retail, Ski Rentals, Snowboard Rentals, Service (shop), JR Trade.
- **Program** (new): a program, seasonal initiative or promotion. Junior Trade, passholder discount, Black Friday, winter season.
- **Answer** (new): one plain-English question with a standardized answer, such as "Can the Black Friday discount stack with a passholder discount?". Answers link to programs, departments, workflow steps and glossary terms. They do not copy them.

**Challenge 1: Departments and programs are different things.** The brief lists *Passholder Benefits* and *JR Trade* as departments. Passholder Benefits is a program that applies *across* departments. JR Trade is both a counter (a department, as it is today) and a program (the trade-in terms, which have seasons and dates). Modelling them separately means "Retail → Promotions → Black Friday" and "Black Friday" from Happening Now open **the same record**. The homepage can still show them in one list, "Departments & Programs".

**Challenge 2: The decision tree should mostly be generated, not drawn.** A hand-built tree covering every path becomes a second knowledge base to maintain, which is exactly what the brief warns against. Most of the narrowing (Department → Program → Question) comes from the links that already exist. Explicit branching is needed only where the answer really is "it depends". For those, an answer can carry a short **ask** ("Is this an existing Junior Trade family?") with 2–4 options. Each option points to another answer, a workflow step or a program. A leaf is always an answer or a field-guide step, so there are no orphan tree nodes to keep in sync.

## 3. Homepage and guided navigation

### Home: four things, in this order (wireframe; dates and states are illustrative)

```
┌──────────────────────────────────┐
│ Epic Mountain Ops                │
│ ┌──────────────────────────────┐ │
│ │ 🔍 What does the customer need?│ │  ← a real input, focused on tap; results inline
│ └──────────────────────────────┘ │
│ HAPPENING NOW                    │
│  Black Friday ········ Today ›   │  ← ends Sun 30 Nov · Not verified
│  Junior Trade season ·· Active › │
│  Winter season ··· Starts 12 Dec │
│ DEPARTMENTS & PROGRAMS           │
│  Retail                        › │
│  Ski Rentals                   › │
│  Snowboard Rentals             › │
│  Service                       › │
│  JR Trade                      › │
│  Passholder benefits           › │
│ EXPLORE & LEARN                  │
│  Workflow maps · Systems · Glossary · How work moves │
└──────────────────────────────────┘
```

- **Removed from home:** the panorama masthead, the stats grid and stats line, the verification meter, the route map, the reference tiles, recently viewed and updated, and open questions. The route map moves to Explore. Verification counts and open questions move to Review.
- **Happening Now** shows only programs whose worked-out state is *active* or *upcoming within 14 days*, and at most 4 rows. Each row shows its date window and trust state. If nothing applies, it shows one quiet line: "Nothing seasonal right now". It is never an empty box.
- Every row is at least 56 px tall and the whole row is the tap target. Lists, not cards. The existing palette and type are kept, without the decorative art.

### The persistent shell (replaces the 5-item rail)

- **Top bar on every screen:** ‹ Back, the screen title, Home, Search. Back follows history. On a deep link with no history it goes to the parent screen.
- Owner tools (Capture +, Review badge, lock) appear **only when editing is unlocked**. The default reader sees no authoring UI.

### Choice screens

One component, `ChoiceList`, renders every narrowing screen as an optional one-line prompt plus large labelled rows. Each row shows its trust state on the right.

- **Department screen:** *Happening now here* (filtered), *Programs*, *Common questions* (answers tagged to this department), *How to…* (workflows, opening in the field guide).
- **Program screen:** a short summary and the current season's state, its questions, and its procedures. *Rules this season* opens the program's answer view.

**Tap budget**, using the brief's own example: Home → Black Friday → "Does it stack with passholder?" is **2 taps**. Home → Retail → Black Friday → stacking is **3 taps**. The brief's longer chain (Retail → Promotions → Black Friday → Discount stacking) loses the "Promotions" level because programs are listed directly on the department screen. Fewer levels, same reach. The e2e suite will check that every seeded answer can be reached in ≤ 3 taps from home or 1 search.

**No dead ends:** every screen ends with *Not what you need?* → Search, plus the escalation line ("Ask a lead or manager on shift"). Integrity checks fail any ask option whose target is missing (this reuses `integrityReport`).

### Answer screen (the standard endpoint)

The order is fixed, and empty sections are not rendered:

1. **Trust strip** (one line, colour plus words, never colour alone): `Verified · checked 3 Nov 2026` / `Not verified: confirm with a lead before quoting` / `Last season, not current policy`.
2. **The answer**: 1–3 sentences in large type.
3. **Say this**: suggested customer language. *Shown only when the answer is verified or quotes a published public source.* Otherwise it is replaced by "Confirm before telling the customer". This is the single most important guard against wrong policy reaching a customer.
4. Rules & exclusions
5. Exceptions
6. Next steps, with deep links to workflow steps (`/workflows/:id?node=`)
7. If this doesn't cover it: escalation
8. Related: programs, answers, glossary
9. Source and last verified, with the existing source chips

## 4. Program, promotion and seasonal data model

```ts
type ProgramKind = 'permanent' | 'seasonal' | 'promotion'

interface Program extends BaseEntity {      // type: 'program'
  kind: ProgramKind
  departmentIds: string[]                    // where it applies (empty = all)
  locations?: string[]                       // free labels; no Location entity until a 2nd store exists
  /** Recurring window for seasonal programs (month-day, Mountain Time). */
  recurs?: { start: 'MM-DD'; end: 'MM-DD'; reviewLeadDays: number }   // default 30
  /** One entry per season or run. This is the "historical versions" requirement. */
  terms: ProgramTerm[]
  relations?: { programId: string; kind: 'stacks-with' | 'excludes' | 'replaces' | 'requires'; note?: string }[]
  workflowIds?: string[]
}

interface ProgramTerm {
  id: string                                 // e.g. '2026-27'
  label: string                              // "2026–27 season", "Black Friday 2026"
  from?: 'YYYY-MM-DD'; to?: 'YYYY-MM-DD'     // inclusive, America/Denver
  eligibility?: string
  rules: string[]; exclusions: string[]
  status: Status; source?: string; sourceIds?: string[]; lastVerifiedAt?: string
}

interface Answer extends BaseEntity {        // type: 'answer'
  question: string; aka: string[]            // phrasings employees actually use
  answer: string
  rules?: string[]; exclusions?: string[]; exceptions?: string[]; nextSteps?: string[]
  sayThis?: string; escalation?: string
  ask?: { prompt: string; options: { label: string; to: EntityRef }[] }
  departmentIds: string[]; programIds: string[]
  termId?: string                            // when the answer is season-specific
  refs: EntityRef[]                          // workflow steps, glossary, systems
}
```

**Challenge 3: Lifecycle is worked out, never stored.** A stored "active" flag goes stale the day a promotion ends. Lifecycle is a pure function, `lifecycle(program, today)`, kept in `shared/` and unit-tested with fixed dates:

| State | Rule |
|---|---|
| **Active** | `today` falls inside a term's window **and** that term is verified or observed. |
| **Awaiting verification** | `today` falls inside a window, or within `reviewLeadDays` before the next recurrence, but no term for that window is verified or observed. |
| **Upcoming** | A term exists for a future window and is verified, or the next window starts within 14 days. |
| **Expired** | Every term has ended and the program does not recur. |
| **Dormant** | It recurs, but it is outside the window and outside the review lead time. |

- **No automatic reactivation.** When a recurring program enters its review lead time, the **Review** queue gets a "Season prep" item: *Create 2026–27 terms*. One tap copies last season's term as a **new unverified draft**. The old term never becomes current. Until the new term is verified, employees see "Awaiting verification", with last season's rules folded underneath and labelled *Last season, not current policy*.
- **Expired is kept and fenced.** Past terms remain readable under *History* on the program screen. Search shows them only below current results, with the "not current" strip.
- **Compare seasons:** a field-by-field diff of two terms (rules and exclusions as added, removed or unchanged lines, plus changed dates and eligibility). Terms are plain arrays of strings, so the diff is a few dozen lines with no library.
- **Answer trust is the weakest link:** an answer's displayed trust is the lower of its own status and the status of the program term it relies on. A verified answer about an unverified Black Friday term shows as not verified.
- **Time:** all date comparisons use `America/Denver` calendar dates. "Today" comes from the payload's `serverTime`, so a wrong phone clock can't activate or hide a promotion.

## 5. Integration with existing workflows and verification

- **Verification rule unchanged and reused:** `verificationProblem()` runs for the entity *and* for every program term. *Verified* still requires an authorized source, enforced on the server.
- **Workflows stay the "how".** Answers link to steps and do not restate them. JR Trade → existing customer → trade-in ends on JRT-04's trade-in step in the field guide, which already exists.
- **Notes become answers:** a resolved Review question gets *Promote to answer*, which creates an answer prefilled from the question and its answer and links back to the note. This makes the existing capture flow the intake for the new content.
- **Search:** answers rank first, matched on question and aka, then programs, then the existing docs. Results show trust state, and expired terms sort last.
- **Review gains two tabs:** *Season prep* (programs entering their lead time) and *Answers needing verification*. Integrity checks gain dangling `ask` targets, `programIds` and `termId`.
- **Capture** gains "Answer" and "Program" templates through the existing schema-driven forms.

## 6. Security and access control

**Findings (checked against production today):**

1. **Production is publicly readable.** `OPS_PRIVATE` is not set. Anonymous requests to `https://epic-mountain-ops.vercel.app/api/content` return all 74 entities, and `/api/versions?id=…` returns full revision history. Vercel deployment protection is `all_except_custom_domains`, which covers previews only. The production domains are public.
2. Nothing sets `noindex` (no robots meta tag, no `X-Robots-Tag` header), so search engines may index it.
3. **Reading in private mode needs the edit key.** The only way to get a read session is `POST /api/auth` with `OPS_EDIT_KEY`. Sharing read access with a coworker would therefore mean giving them write access.
4. Good already: the edit key goes in a header and is compared timing-safely, cookies are HttpOnly, SameSite=Strict and Secure, there is a strict CSP plus `frame-ancestors 'none'`, images are re-encoded with EXIF stripped and redaction is permanent, and preview deployments use a separate Neon branch.

The current content is low-sensitivity: illustrative, and the rest is first-hand notes. **Basecamp changes that.** Promotion rules, discount stacking and internal exceptions are exactly the material that is often not public.

**Recommendations, in order:**

1. **Before any real program content goes in: you set `OPS_PRIVATE=1` on Production in Vercel.** That is a production config change, so it is your decision and your click. I will not make it.
2. Add `<meta name="robots" content="noindex,nofollow">` and an `X-Robots-Tag` header. A code-only change.
3. Add an optional **`OPS_READ_KEY`**, a read-only passphrase that opens a read session but cannot edit. The cookie HMAC is derived per key, so rotating either key revokes its sessions.
4. **Content rule, written into the capture forms:** enter only (a) facts from publicly published pages, linked as `published`, and (b) your own first-hand observations, labelled `observed`. No internal documents, no screenshots of internal systems, no employee names. The Annotator's redact tool remains the path for any screenshot.
5. **Don't distribute it to coworkers yet.** EMO is unofficial. Sharing it, even privately, should wait until someone at the company is fine with it. The read key makes that easy to do later.

## 7. Database migrations

**No schema migration is required.** New types are new values in `entities.type` (plain `text`, no check constraint), validated in `shared/validate.ts`. Season terms live inside the program document, and history continues in `entity_versions`.

- **Code changes only:** extend `ENTITY_TYPES` and the validators, `hrefFor`, the search docs and the integrity report.
- **Seed v3** (additive, through the existing `applySeedUpdates`): new departments (Retail, Service) and illustrative programs and answers, all `illustrative: true` and `unverified`. Existing items are refreshed only while untouched, which is currently all of them. Nothing is deleted.
- Apply to the **preview** Neon branch first (preview deploys already use it). Production applies automatically on the first cold start after merge, which makes the merge itself the reviewed step.
- Optional, later: `CREATE INDEX … ON entities ((data->>'type'))` is unnecessary at this size. Skip it.

## 8. Implementation phases

Each phase is one PR with a preview deployment on the preview database, e2e and axe at iPhone sizes, a PIXELCRAFT audit, then merge.

| Phase | Scope | Notes |
|---|---|---|
| **0. Lock down** | noindex, `OPS_READ_KEY`, a security note in the README. Then **you** set `OPS_PRIVATE=1`. | Small. Must come before Phase 4 content. |
| **1. Shell + home + answer screen** | New top bar, owner tools hidden by default, new home (search input, Departments & Programs, Explore). `answer` type with validation, `AnswerScreen`, `ChoiceList`, and search ranking answers first. | Happening Now is hidden until Phase 2. Existing pages unchanged under Explore. |
| **2. Programs & seasons** | `program` type and terms, `lifecycle()` with date-fixture tests, Happening Now, program screen, history, compare, Review → Season prep, weakest-link trust. | The core of Basecamp. |
| **3. Guided paths** | Department and program choice screens, `ask` branching, *Promote to answer*, integrity checks, the three-tap e2e budget. | |
| **4. Content (seed v3)** | Retail, Service, Passholder benefits, Black Friday, Junior Trade program terms, plus ~10 illustrative answers. All labelled illustrative or unverified. | Real content is entered by you, after Phase 0. |

## 9. Risks, unnecessary complexity and simplifications

**Risks**

- **The bottleneck is content, not code.** Nothing is verified today, and an unofficial project may rarely have a legitimate *authorized* source. The likely ceiling is "Published (public page)" and "Observed". The UI must make *not verified* feel normal and usable, not broken. **Decision for you:** may a public company program page count as an authorized source for exactly what it states? I recommend yes, with the link required.
- **A wrong discount answer at the register costs money and customer trust.** This is mitigated by hiding *Say this* unless the answer is verified or published, by weakest-link trust, and by escalation on every screen.
- **Seasonal drift:** a program nobody re-verifies sits in "Awaiting verification" indefinitely. That is the correct outcome, and it stays visible in Review.
- **Payload growth:** all content loads at once. That is fine into the low thousands of items, which this app is unlikely to reach. Revisit only if it does.

**Deliberately not building**

- A separate decision-tree editor or tree data structure (see Challenge 2).
- A stored lifecycle field, cron jobs, notifications or background workers. Lifecycle is worked out on each render.
- Location entities, multi-user accounts, roles or audit dashboards. `createdBy` and `updatedBy` are already reserved for later.
- New tables, a parallel "Basecamp" store, a CMS or any AI features.
- New dependencies. The season diff is hand-written and the existing MiniSearch, router and forms cover the rest.

**Smaller challenges to the brief**

- **"Basecamp" as a visible name:** the brief says it is not a separate brand. I suggest it never appears as a label. The new home *is* Basecamp, and the app stays "Epic Mountain Ops".
- **Three trust states for employees, four underneath:** employees see *Verified*, *Not verified* (observed + unverified, with "first-hand" noted for observed) and *Not current* (outdated, expired or last season). The four authoring statuses stay in Review.
- **"Department and location applicability":** use free-text locations until a second location is actually entered. Modelling stores now is speculative.

---

## 10. Status — updated 28 Nov 2026

### Phase 0 — privacy and access ✅ shipped ([#4](https://github.com/scottyfncodes/EPICMOUNTAINOPS/pull/4))

- Production is private (`OPS_PRIVATE=1`, and the code fails closed on every Vercel deployment). Every read — content, version history, deleted items, images — needs a key or a read session; every write needs the edit key in a header.
- Separate credentials: `OPS_EDIT_KEY` (read + write) and `OPS_READ_KEY` (read only). Production's read key is set to a disabled placeholder; coworker sharing is deferred pending company approval.
- No-store API caching, private image caching, offline copy only on a remembered device, everything cleared on lock; `noindex` everywhere; "unofficial personal reference tool" notice on the lock screen and every page.
- `npm run test:privacy` probes a deployment read-only (safe against production).

### Phase 1 — shell, home, answers ✅ shipped ([#5](https://github.com/scottyfncodes/EPICMOUNTAINOPS/pull/5)) · accepted pending the owner's production walkthrough

- **Home**: *What do you need?*, a search box that answers as you type (answers first), departments, Explore & learn. The old Command Center dashboard is gone; the route map lives in Explore.
- **Answers** (`answer` entity type in the existing `entities` table — no schema change): question → trust in words → answer → rules / exclusions / exceptions → next steps (deep-linked field-guide steps) → escalation → related → source. *Say this* only once Verified.
- **Seed v3**: six answers restating existing Junior Trade field notes / the public program page (five) and illustrative intake (one); none verified. Production confirmed at seed version 3, 6 answers, the 74 earlier items untouched.
- **Navigation**: Back on every screen (Home from a shared link); Home · Search · Explore always one tap away; owner tools only when editing is unlocked.
- Verified by 91 unit tests and 189 end-to-end checks locally (148 on the preview deployment, which skips the local-only private-mode suite), plus screenshot review at iPhone SE, iPhone 13 and desktop.

### Owner sign-in — passkeys (after Phase 1)

Typing `OPS_EDIT_KEY` was replaced as the everyday way in. The owner signs in with a **passkey** (Face ID / Touch ID / device PIN, synced by iCloud Keychain or Google Password Manager), set up once from a one-time link, and stays signed in for up to 400 days (renewed each visit, surviving restarts and deployments). Signed in, the app opens on Home with editing on; sign-out is in the top bar and in Explore. Keys remain as a fallback. Details: README → *Access*.

Why passkeys rather than *Sign in with Google*: Google needs an OAuth client that only the owner can create in Google Cloud, with its secret then configured in Vercel; Neon's managed auth offers Google with shared credentials it labels development-only and would add an auth schema to the production database. Passkeys need no third-party account or secret, can't be phished, and on Android/Chrome are themselves stored in the owner's Google account. Google sign-in can still be added later beside passkeys if wanted.

### Known limitations

| Area | Limitation |
|---|---|
| Verification of the build | Production screens were not walked through by Claude (no production key, by design); the identical build was tested on the preview against a copy of production data. The owner's walkthrough is the remaining acceptance step. |
| Visual audit | PIXELCRAFT did not run: its sandbox cannot reach a local server and the static build has no API. Visual review was by screenshots. |
| Older screens | Explore-side pages (departments in depth, workflows, systems, glossary, Review, Search results) keep their pre-2.0 density and the `OBS`/`UNV` status abbreviations; only the new screens use plain-word trust. |
| Workflow header | Inside a workflow there is Back and Home but no Search button (space at 320 px); Search is one tap from Home. |
| Content | 19 answers. Seed v4 (28 Nov 2026) adds 13 restated from the public epicmountaingear.com pages (Junior Trade packages, sizes, exchanges and appointments; season and day rentals; tunes; boot fit; Performance Guarantee; pass holder benefits and exclusions; store addresses), each linked to its page as an unauthorized source, plus a **Service & Boot Fit** department. Nothing is Verified. Retail and bikes do not exist yet (Phase 4). |
| Guided paths | No *it depends* branching on answers and no *Promote to answer* from Review yet (Phase 3). Answers without a department are reachable only through Search and *All questions*. |
| Happening Now | Not on Home until programs exist (Phase 2). |
| Repository | The GitHub repository is public, and `shared/seed.ts` holds all starter content. Never put real or non-public content in seed files while it is; making it private is the owner's decision. |
| Credentials | One `OPS_EDIT_KEY` serves Production and Preview; with passkeys it is only a fallback, but rotating it to a long random value and giving Preview its own is still recommended. A remembered edit key lives in the browser's `localStorage` (mitigated by the strict CSP); passkey sign-in stores no key. `Clear-Site-Data` on sign-out depends on browser support. An installed home-screen app on iOS keeps its own cookies, so it needs one sign-in of its own. |
| Temporary config | A branch-scoped Preview `OPS_EDIT_KEY` and `OPS_READ_KEY` (branch `claude/emo-2-0-proposal-kd4lst`) from Phase 0 testing still exist: the available tooling cannot delete environment variables. Remove both in Vercel → Project → Settings → Environment Variables. They never apply to Production. |
| Test data | Remote end-to-end runs write `E2E`-tagged records to the preview database (never production). |

### Phase 2 — programs and seasons ✅ shipped (28 Nov 2026)

- `program` entity (in `entities`, no schema change): kind, departments, stores, an optional yearly window (`recurStart`/`recurEnd` as MM-DD, may wrap the year) with `reviewLeadDays`, and `terms[]` — one per season, each with dates, eligibility, rules, exclusions, trust and sources. Verified terms need an authorized source, enforced by the server like any item.
- `shared/programs.ts`: `lifecycle(program, today)` (active · awaiting · upcoming · dormant · expired, as in §4), `effectiveStatus` (weakest-link trust), `compareTerms`, `draftNextTerm`, `validateProgram`. "Today" is the America/Denver date from the server's clock.
- Home → **Happening now**; `/programs` and the program screen with history and **Compare seasons**; owner term editor; **Review → Season prep**; programs in search, Explore and *Add*. Unit-tested with fixed dates; 22 end-to-end checks.
- Decisions taken: lead time 30 days, upcoming window 14 days; the store's own public pages are authorized sources for exactly what they state, so answers and terms restating only them are Verified (seed v5). Field notes and illustrative content stay unverified.
- Seed v5: 7 programs (Black Friday 2026, Epic Pass holder benefits 2026–27, season rentals 2026–27, Junior Trade, Tune for Life with a yearly Oct 1 – Jan 31 window, Colorado e-bike credit, Trek Financing), a **Bike Shop** department with six answers, 20+ verified answers with customer wording, and the Toolkit change below.
- Toolkit: equipment first bought **used** from us now earns the trade-in tiers (owner switch on the policy page), per the public Junior Trade page.
- Not built: `ask` branching and *Promote to answer* (Phase 3); program relations (`stacks-with`, `excludes`).
