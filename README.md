# Epic Mountain Ops

An interactive operations atlas for mountain retail and rental operations — departments, workflows, systems and terminology, all cross-linked, mobile-first.

> **Unofficial personal reference tool.** Not affiliated with, endorsed by, or an official resource of Vail Resorts or Epic Mountain Gear. Nothing here is company policy. The app says so on the lock screen and at the foot of every page outside the full-screen workflow view.

> All starter content is **illustrative** and marked as such. Nothing in the seed data is an official procedure, and no proprietary software names or capabilities are asserted. Safety-critical work (binding adjustment, release checks) is deliberately represented as *unknown* steps to be captured from authorized training only.

## Project status

EMO 2.0 is underway. **Phase 0** (privacy and access) and **Phase 1** (calm home, standard answers, persistent navigation) are shipped; Phase 1 is accepted pending the owner's production walkthrough. **Phase 2** (programs and seasons) is shipped. Plan, status, known limitations and the Phase 2 starting point: [`docs/proposals/emo-2.0-basecamp.md`](docs/proposals/emo-2.0-basecamp.md) §10.

## What's inside

| Destination | What it does |
|---|---|
| **Home** `/` | One question — *What do you need?* — a search box that answers as you type (answers first), **Happening now** (running promotions and dated seasons, anything awaiting verification, what starts within 14 days), your departments, and a quiet way into the learning material. |
| **Programs & seasons** `/programs`, `/programs/:id` | Programs, seasons and promotions (Junior Trade, season rentals, pass holder benefits, Black Friday, Tune for Life…). Each keeps one set of **terms per season**; whether it's running is worked out from the dates in Colorado time from the server's clock (`shared/programs.ts → lifecycle`), never stored: *Running now* · *Awaiting verification* · *Coming up* · *Not running* · *Ended*. The program screen shows the terms in force, last season folded and labelled *not current policy*, other seasons, and **Compare seasons** (added / removed rules and exclusions, changed dates). The owner adds and edits terms; **Review → Season prep** lists programs whose window is open or within its review lead time (default 30 days) without confirmed terms, and starts the next season as an unverified draft copied from the last. Answers that rely on a program show the **weaker** of their own trust and the program's current terms: an answer about an ended promotion reads *Not current* on its own. |
| **Employee perks** `/perks`, `/perks/:id` | Benefits, discounts, privileges and how to redeem them — opened from Home → *For you*. Each perk answers three questions first (*What you get · Where you can use it · How to redeem*), then eligibility, restrictions, blackout dates, usage limit, expiration, season and the official source. Search, category and location filters (a resort filter includes company-wide perks). The owner adds, edits, verifies and archives perks, manages categories, and keeps private favorites, notes and a usage log. See below. |
| **Answers** `/answers/:id` | The standard answer screen: the question, its trust in words (*Verified* · *Not verified* · *Not current*), the answer, then rules, exclusions, exceptions, next steps (opening the exact workflow step), escalation, related items and source. Customer wording (*Say this*) appears only once an answer is Verified. `/answers` lists every question by department. |
| **Departments** `/departments/:id` | Common questions first, then the hub: sections → workflows, responsibilities, systems, tools & equipment, hand-offs, glossary, open questions. |
| **Explore** `/explore` | The learning material — all questions, departments in depth, workflow maps, systems, glossary, *How work moves* — and the owner tools. |
| **Workflow Explorer** `/workflows/:id?node=…` | Interactive flowchart (React Flow) and step-by-step field guide. Pinch-zoom, pan, fit, minimap, map ⇄ guide. Tap any step for the 11-field detail panel. Hand-off steps navigate to the linked workflow. Edit mode (owner): drag, add, connect, label branches, auto-arrange, save. |
| **Systems & programs** `/systems`, `/equipment` | Searchable directory; each entry lists every workflow *and individual step* that references it. |
| **Glossary** `/glossary` | A–Z, searchable; terms are auto-linked wherever they appear. |
| **Search** `/search` | Prefix + fuzzy search across answers, departments, workflows, every step, systems, equipment, glossary and notes. Answers rank first. |
| **Toolkit** `/toolkit` | The JR Trades Toolkit: a trade quote builder (equipment, trade-in credits, running total, two-option comparison), **Show Parent** (a clean customer-facing estimate), **Product lookup** `/toolkit/products`, the **Trade-in policy** `/toolkit/policy`, and **Equipment Screening** — the screening checklist `/toolkit/screen`, **Binding lookup** `/toolkit/bindings`, **Common rejects** `/toolkit/rejects` and the **Boot inspection** guide `/toolkit/boots`. See below. |
| **Review** `/review` · **Add** `/add` | Owner tools: open questions, verification, sources, integrity; capture an answer, workflow, step, system, term, screenshot, observation or question. |

**Getting around.** Home · Search · Toolkit · Explore are always one tap away (bottom bar on phones, left rail on desktop); every screen below Home has **Back** (or Home, from a shared link). Owner tools — the top-bar Review / Add / lock, *Edit*, *New…* and capture buttons — appear only once editing is unlocked; readers never see them.

## Junior Trade (employee field notes)

**JRT-04 Junior Trade fitting, ASTM & release** is built from first-hand employee field notes and opens in the field guide: eight numbered stages with a sticky progress bar (tap a segment to jump), from guest arrival to release.

- **Labelled notes** on steps keep provenance visible: *Pro tip · field note*, *Employee-reported · unverified estimate* (prices), *Published policy · confirm before quoting* (with the public Junior Trade link), *Safety-critical*.
- **Ski sizing reference** drawn from the field-note ranges (collarbone→chin, chin→nose, nose→top of head), labelled as a guideline, not an approved selection procedure.
- **Shared out-of-stock playbook** (JRT-05) used by both boots and skis — one source of truth, shown inline in the guide.
- **ASTM is safety-critical** and marked in red throughout. The atlas holds no release values, torque specs, adjustment steps or test requirements; the procedure is an explicit unknown until captured from an authorized source.
- Unknown systems are named *pending identification*, and every open point (pricing, trade-in terms, ASTM procedure, check-in system, iPad app…) is queued in **Review**.

Any workflow can use the same building blocks: a step's **Stage**, **Safety-critical** flag, **Tips & labelled notes**, and a hand-off's **Show inline** option are all in the step editor.

## JR Trades Toolkit (sales floor)

A point-of-sale *companion* for Junior Trade conversations — not a POS, checkout or inventory system. Plan: [`docs/proposals/jr-trades-toolkit.md`](docs/proposals/jr-trades-toolkit.md).

- **Trade quote** `/toolkit`: add replacement equipment from the catalog (search, one tap) or by hand (category · new/used · price), add trade-ins, and see subtotal, credits and the estimated total update instantly in a sticky bar. Works from day one with an empty catalog. Add a second option (starts as a copy, e.g. *Budget* vs *Upgrade*); trade-ins apply to both.
- **Trade-in credit** is calculated only where the policy covers it: equipment originally bought **from us, new or used** (the public Junior Trade page says used purchases qualify; the owner can switch used off), in a configured age tier (default *Years 1–2* 50%, *Year 3* 40% of the original price). Bought elsewhere, older, unknown age or no original price → **unresolved**, flagged for a **verified credit** entered by hand. Verified credits above the best tier, above the original price, or without an original price to compare are flagged. Credits beyond an option's equipment total are flagged and the total stops at $0.00. Catalog prices last checked more than 30 days ago are flagged.
- **Show Parent**: a full-screen paper estimate — equipment and prices, subtotal, each credit, total savings, estimated out-of-pocket **before tax**, side by side for two options. No SKUs, flags, dates, policy or editing controls; labelled *Unofficial estimate, before tax*. A local presentation mode: no URL, nothing to share.
- **Product lookup** `/toolkit/products` (owner only): brand, model, category, SKU, new/used, size, price, last-verified date; search as you type; add/edit; **CSV import** with a preview (rows matching an existing SKU — or brand + model — with the same condition and size update it) and CSV export.
- **Trade-in policy** `/toolkit/policy`: the tiers in plain words; the owner edits or resets them.
- **Privacy**: the catalog lives in its own `products` table, never in `/api/content`, and **only the owner** (passkey session or edit key) can read or write it — even if the atlas is ever made public or a read key is shared. Quotes are never sent to the server: the quote in progress is kept on the device (`localStorage` on a remembered/passkey device, otherwise this tab only) and sign-out removes it. No customer details are collected. No product data or prices are in the repository.

## Equipment Screening (JR Trades counter)

A **preliminary screening aid** for spotting equipment that may not be eligible to return to the JR Trades program — never a substitute for the required technical inspection, testing or a qualified technician's approval. Nothing judges equipment from a photo. Plan: [`docs/proposals/jr-trades-equipment-screening.md`](docs/proposals/jr-trades-equipment-screening.md). A tool strip (Quote · Screen · Bindings · Rejects · Boots) sits at the top of every toolkit screen.

- **Binding lookup** `/toolkit/bindings`: instant search across manufacturer, model, aliases and markings. Each binding holds identifying markings, reference photos, staff notes and **one record per season** with *indemnification* (from the manufacturer list) and *JR Trades eligibility* (from program policy) as **separate fields with separate sources**, a rejection reason and a last-verified date. Older seasons are kept as history.
- **Signals** for the reference season (automatic, rolls over 1 July; the owner can set it): **Green** — confirmed on this season's indemnification list; always says *continue the required inspection*. **Red** — confirmed non-indemnified, or ineligible under a confirmed program-policy source. **Amber** — anything else: unverified, unknown, technician review, or an outdated record from an earlier season. A record is confirmed only with a source marked *authorized* and a verified date. **A binding that isn't found is amber, never treated as non-indemnified.**
- **Bulk import** of a manufacturer list (CSV with `manufacturer, model, aliases, status`, or one model per line pasted from a PDF) for one season from one named source, preview first, one transaction. It matches by manufacturer + model or alias, changes only that season's indemnification, source and date, and never touches bindings that aren't on the list.
- **Common rejects** `/toolkit/rejects`: large photo cards of bindings marked *common reject* that are red this season, with distinguishing features, reason, season and source. Marked but unconfirmed ones wait in a separate list.
- **Boot inspection** `/toolkit/boots`: references for toe lug wear, heel lug wear, sole deformation, sole components, shell damage, sole standards & binding compatibility and other verified criteria, grouped *Acceptable · Technician review · Unacceptable*, with side-by-side photos, mark-up (arrows, boxes, numbers, crop, redact), explanations and the criterion quoted from its source. Unconfirmed references are labelled *Unverified example*. Field photos of equipment at work need an explicit permission check. No tolerances, measurements or standards are built in.
- **Screening checklist** `/toolkit/screen`: binding (search → signal, *not in the reference*, or *no bindings*), then each boot check with its references alongside (OK · Unsure · Fails · N/A), then one of three outcomes. *Continue required inspection* only when everything checked is clear; *Ineligible under verified program policy* only with a verified basis (a red binding, or a fail against a confirmed unacceptable reference); *Hold for technician review* is always available. Kept on the device like a quote, with a copyable summary; no customer details.
- **Privacy**: the reference lives in its own `screening` table (with `screening_versions` history), never in `/api/content`, and **only the owner** can read or write it. Screening photos share the `images` table under a separate scope: never in the atlas library, refused by `/api/images`, served only by `/api/screening?photo=` to the owner. Device copies follow the toolkit rule and are cleared on sign-out. No binding lists, photos or inspection criteria are in the repository.

## Employee perks

A personally curated reference for employee benefits — never an official benefits resource. Official company resources stay authoritative, and the section says so on every screen.

- **Nothing is pre-loaded.** The eleven starting categories (*Mountain Access & Employee Passes*, *Friends & Family*, *Retail Discounts*, *Rentals & Demos*, *Food & Beverage*, *Lodging*, *Lessons & Professional Development*, *Health & Wellness*, *Transportation & Parking*, *Partner Perks & Pro Deals*, *Other Benefits*) are names only, and stay empty until the owner adds a real perk. The owner can rename, reorder, add and archive categories (an empty one only); a changed default is never brought back.
- **Fields:** name, category, summary, benefit value, eligibility, company-wide and/or participating resorts and locations, redemption steps, restrictions and exclusions, blackout dates, a usage limit (*n* per day / week / month / season / calendar year / in total) with a note, expiration, applicable season, official source (with link) and other links, trust, last verified date. Links must be `http(s)`.
- **Trust, in words plus a shape:** *Verified* (checked this season against a source marked as an official company resource — the server refuses Verified without one) · *Re-verify for 2026-27* (verified in an earlier season; seasons roll over on 1 July) · *Not verified* (or *first-hand*) · *Expired* / *Not current* / *past season*. Perks expiring within 30 days are flagged. **Needs checking** lists everything that isn't verified for this season. *Verified today* re-stamps a perk after checking its source; every change is kept in its history.
- **Private layer:** favorites, personal notes and a usage log (counted against the perk's limit for the current period — *1 of 3 left this season*) are the owner's alone.
- **Access:** perks live in their own `perks` / `perk_versions` tables, never in `/api/content`. Reading needs a credential (a read key or read session, the edit key, or the owner's passkey session) **even if the atlas is ever made public** — a signed-out visitor sees only a sign-in. Writes and history are owner-only. Favorites, notes and usage live in a separate `perk_personal` table and are sent only to the owner — a read-key holder never receives them. The device copy follows the toolkit rule (persistent only on a remembered or passkey device) and sign-out removes it.

## Knowledge management

- Every item has a status: **Verified**, **Observed**, **Unverified**, **Outdated**. Nothing is promoted automatically; marking something Verified requires a source and stamps the verification date.
- Created / updated / last-verified dates, free-text source, linked Sources, notes.
- Full **version history** for every item, with one-tap restore. Deletes are soft and restorable.
- **Verified requires an authorized source** — a written reference, or a linked Source marked *authorized*. Enforced by the server; placeholder sources can never verify content.
- Status changes happen deliberately through **Review status** (any item, or inline in the Review queue) and are recorded in history with the reason.
- Every save bumps a **revision number** shown in each workflow's document-control block.
- Optimistic concurrency: if an item changed on another device, saving is refused instead of overwriting.
- Deleted items are listed under **Review → Deleted** and restore with their full history. **Review → Integrity** checks every cross-reference.
- Screenshots are resized and re-encoded in the browser (strips EXIF/location) and stored once; any image can be attached to many items.

## Field capture (iPhone)

- **+ (Capture)** anywhere: screenshot, observation, question, step, term — pre-linked to whatever you're looking at (a step, workflow, system…).
- **Screenshot mark-up**: arrows, boxes, highlights, numbered markers, crop and **redact**. Only the marked-up copy is uploaded, so redactions are permanent.
- Observations are saved as **Observed** with a dated first-hand source; questions go straight to the Review queue. Templates mean most captures need one tap plus optional dictation.

## Workflow maps

- Connectors route around nodes: branches fan out from the sides of a decision, loop-backs travel round the outside, labels sit where branches leave.
- **Lenses**: *Status* (colour every step by trust), *Gaps* (unknown steps and missing what/why/who), *Systems* (where each system is used).
- Editing: shape picker, essentials first, quick branch labels, add-next / duplicate / insert-on-connector, **undo/redo**, and drafts **autosaved on the device** so an interrupted shift loses nothing.

## Architecture

```
src/            React 19 + Vite SPA (react-router data router)
  explorer/     Workflow engine: React Flow nodes, panels, editing
  lib/          API client, content store + relationship index, search, layout (dagre)
  components/   Shell, schema-driven forms, sheets, images, UI primitives
api/            Vercel serverless functions (plain Node req/res)
server/core.ts  Postgres access, migrations, first-run seeding, auth, validation
  toolkit/      JR Trades Toolkit screens: quote builder, sheets, Parent View, products, policy
shared/         Content model types, integrity rules (validate.ts), illustrative seed, toolkit arithmetic (toolkit.ts)
tests/unit      Vitest — validation, verification rules, relationships, search, layout
tests/e2e       Playwright + axe-core end-to-end suite (iPhone SE/14 Pro/15 Pro Max + desktop)
```

**Content versions.** `shared/seed.ts` holds the starter content and a list of changes per content version. A new database gets everything; an existing one is updated in one transaction that adds new items and refreshes starter items **only if nobody has edited them** (no revision) **or deleted them** — so the owner's work always wins. Each change is recorded in version history.

**Data model.** One `entities` table holds every content item as JSONB (`department`, `workflow`, `system`, `equipment`, `glossary`, `note`, `source`, `answer`). An answer references departments, workflow steps and terms by id, so several paths lead to one record. Items reference each other by id, never by copying text — a system supports many workflows, a term appears in many steps, an image supports many items. Workflow steps and connections live inside the workflow document. `entity_versions` keeps every revision; `images` stores compressed reference images. Migrations are idempotent and run automatically.

**Access.** The deployed atlas is **private**: every read — content, version history, deleted items, images — needs a sign-in, and the app shell holds no content (it is all fetched from the API after signing in).

**Owner sign-in: passkeys.** The owner signs in with a passkey — Face ID, Touch ID or the device PIN — synced by iCloud Keychain or Google Password Manager. No password, no third-party account, nothing to copy from the hosting settings.

- **First device:** open a one-time setup link (`/#enroll=…`; the token lives in the URL fragment, so it is never sent to a server or logged, and the app removes it from the address bar at once). It expires after 48 hours and works once. A signed-in owner can mint a new one, and can add or remove passkeys under **Explore → This device / Owner tools**.
- **Staying signed in:** a signed, HttpOnly, Secure, SameSite=Strict session cookie (`ops_owner`, scoped to `/api`) lasts 400 days (the browser maximum) and renews on every visit. It is signed with a secret the app generates and keeps in its own database — never an environment variable — so it survives restarts and deployments, and preview and production never share one. It is valid only while the passkey that opened it is registered: removing a passkey signs that device out everywhere (within 30 seconds on every server instance).
- **Editing as the owner:** writes are authorized by the session only when they come from the app itself (the `x-ops-client` header, which no other site can send, plus a matching `Origin`), on top of SameSite=Strict.
- **Sign out:** the top-bar lock or **Explore → Sign out** ends every session on the device, clears the offline copy and sends `Clear-Site-Data: "cache"`.

**Keys (fallback).**

| Credential | Grants | Kept by the browser |
|---|---|---|
| `OPS_EDIT_KEY` | Read **and** write, from the `x-ops-key` header. | In `localStorage` only with *Remember on this device*; otherwise in memory for the tab. |
| `OPS_READ_KEY` | Read only (optional; for sharing once approved). Can never write. | Never stored — unlocking opens a read session and the key is discarded. |

- **Read session**: an HttpOnly, Secure, SameSite=Strict cookie scoped to `/api`, holding an HMAC derived from the key used (never the key). It only ever authorizes reads. *Remember on this device* makes it last 180 days; otherwise it ends with the browser session.
- **Private by default, fail-closed**: every Vercel deployment (production and preview) is private unless `OPS_PRIVATE=0` is set deliberately; local development is open unless `OPS_PRIVATE=1`.
- **Nothing cached where it shouldn't be**: API responses are `Cache-Control: private, no-store`. Images are `private` (this browser only, never a CDN) for a day. The offline copy of the content is written to `localStorage` only on a remembered or passkey-signed-in device. There is no service worker.
- **Not indexed**: `X-Robots-Tag: noindex, nofollow, noarchive` on every response plus a robots meta tag.
- **No credentials in URLs, logs or bundles**: keys travel only in a header or a POST body; server logs record only 5xx errors (never headers or bodies); the client bundle contains no environment values.
- Passkeys, the session secret, the setup-link hash and the trade-in policy live in the existing `app_meta` table. The toolkit's product catalog is the `products` table; equipment screening uses `screening` and `screening_versions` and a `scope` column on `images`; employee perks use `perks`, `perk_versions` and `perk_personal` (all created by the idempotent migrations).

**Security headers** (vercel.json): CSP, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`.

## Environment

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection string (Neon). **Production** uses the `main` branch; **Preview** deployments use the separate `epic-ops-preview` Neon branch so testing never touches production records. |
| `OPS_EDIT_KEY` | Fallback key for editing (also reads). Day-to-day, the owner signs in with a passkey. |
| `OPS_READ_KEY` | Optional read-only key (≥ 12 characters, different from the edit key). Unset = no read-only access. |
| `OPS_PRIVATE` | `1` = private, `0` = public. Unset = private on Vercel (production and preview), public locally. Production sets `1` explicitly. |

Intended access state: **Production** private (`OPS_PRIVATE=1`), edit key set, read key only once sharing is approved. **Preview** private by default and also behind Vercel deployment protection; uses the separate preview database. **Development** local only, public unless `OPS_PRIVATE=1`.

## Local development

```bash
npm install
# .env.local with DATABASE_URL and OPS_EDIT_KEY
npm run dev
# no network access to Neon? use an in-process Postgres (PGlite) instead:
OPS_DEV_DB=pglite npm run dev
```

## Testing

```bash
npm run build        # typecheck + production build
npm test             # unit tests (Vitest)
npm run test:e2e     # end-to-end: boots isolated servers on throwaway databases (incl. private mode)
# against a preview deployment (writes test data — previews only):
BASE_URL=https://<preview>.vercel.app OPS_EDIT_KEY=… OPS_READ_KEY=… VERCEL_SHARE=<token> npm run test:e2e
# privacy probe for a deployment — read-only, safe against production:
BASE_URL=https://epic-mountain-ops.vercel.app npm run test:privacy
# add OPS_READ_KEY / OPS_EDIT_KEY to check each role (the edit check writes nothing)
```

Deploys go through Vercel on push to `main`.
