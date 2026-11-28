# JR Trades Toolkit — implementation plan

*Written 28 Nov 2026.* A sales-floor companion for Junior Trade conversations with parents: look up a product, build a replacement-plus-trade-in quote, and turn it into a clean estimate the parent can read. Not a POS, not an inventory system.

## What exists and what we reuse

| Need | Existing piece | Decision |
|---|---|---|
| Storage | Neon Postgres, idempotent `CREATE … IF NOT EXISTS` migrations on cold start (`server/core.ts`), `app_meta` key/value table | **One new table, `products`**, added to the same migration list. The trade-in policy goes in `app_meta` (`trade_policy`), so it needs no schema. |
| Why not the `entities` table | `entities` is loaded whole by `/api/content` for every reader, cached offline and indexed by search | Prices would ride along to anyone who can read the atlas. A separate table with its own endpoint keeps the catalog behind a stricter rule (below) and out of the knowledge base, versions and integrity checks, where it does not belong. |
| Access | `requireReader` / `requireEditor`, passkey owner session, CSRF header | Catalog **read and write are owner-only** (passkey session or edit key) — stricter than the atlas, because a read key may one day be shared. The quote builder itself works for anyone who can open the atlas, with manual entry. Policy: readable by readers (needed to calculate), editable by the owner. |
| Navigation | Bottom bar / rail: Home · Search · Explore | Add **Toolkit** as a fourth destination, one tap from anywhere; a link from the JR Trade department hub. |
| Look | Charcoal “field manual” tokens, Archivo + JetBrains Mono, list rows not cards | Builder uses the existing tokens. **Parent View** flips to the warm paper palette — a deliberate, obvious change of mode. |
| Tests | Vitest unit + Playwright/axe e2e at iPhone SE / 14 Pro / 15 Pro Max | Unit tests for every calculation, CSV parsing, validation and endpoint access; an e2e suite that builds the example quote on an iPhone. |

## Data

```ts
// products (table)            id · match_key (unique) · data jsonb · created_at · updated_at
interface Product { id; brand; model; category; sku?; condition: 'new'|'used'; size?; priceCents; lastVerified: 'YYYY-MM-DD' }

// app_meta.trade_policy
interface TradePolicy { tiers: { id; label; percent }[]; note?; updatedAt? }
// default: Years 1–2 → 50%, Year 3 → 40%. Applies only to equipment bought new from us.
```

`match_key` (SKU + condition + size, or brand + model + condition + size) makes CSV re-imports update rows instead of duplicating them. Money is integer cents everywhere.

**Quotes are never stored on the server.** A quote lives on the device (`localStorage` on a remembered/passkey device, otherwise `sessionStorage`) so a reload mid-conversation loses nothing; sign-out clears it with the rest of the device copy. No customer details are asked for.

## Calculation rules

- A trade-in credit is calculated **only** when the item was bought **new from us** and the employee picks a policy tier: `percent × original price`.
- Anything else — bought used, bought elsewhere, older than the last tier, “not sure”, or no original price — is **unresolved**: the app says so and asks for a verified credit. It never guesses.
- A verified (manual) credit can replace any calculated one. It is flagged when it is higher than the best policy tier would give, higher than the original price, or has no original price to compare with.
- Credits are shared by both package options. If credits exceed an option’s equipment total, the total shows $0.00 and the quote is flagged (how the difference is handled is not known policy).
- Catalog prices whose last-verified date is more than 30 days old are flagged in the builder (never in Parent View).

## Screens

1. **Quote** `/toolkit` — equipment lines, trade-ins, a sticky running total, **Show Parent**. Add equipment by catalog search (one tap) or by category + condition + price. Optional second option (“Budget” / “Upgrade”) for comparison.
2. **Parent View** — a full-screen local overlay (no URL, nothing shareable): equipment and prices, subtotal, each trade-in credit, total savings, estimated out-of-pocket before tax; side-by-side when there are two options. “Unofficial estimate · before tax”. No SKUs, flags, verified dates or editing controls. **Edit** and **New quote** buttons.
3. **Products** `/toolkit/products` — search, filter, add/edit, CSV import (preview first) and export. Owner only.
4. **Trade-in policy** `/toolkit/policy` — the tiers and what the policy does not cover. Owner edits.

## Not building

Checkout, inventory counts, stock levels, customer records, POS integration, shareable quote links, server-stored quotes, price history. No new dependencies. No product data or prices are seeded — the repository is public.
