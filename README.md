# BioYou

AI-powered food health advisor for India. Scan barcodes or nutrition labels, get health scores, track meals, and contribute to the community product database.

## Features

- Barcode and label scanning with multi-layer product lookup
- Health score (0–10), harmful ingredients, FSSAI checks, NOVA classification
- Personalized suitability (diabetes, BP, dietary preferences)
- Meal logging, dashboard macros, streaks, weekly insights
- Crowdsourcing: contribute, validate, leaderboard
- Google (Gmail) sign-in guardrail: personal pages/APIs require sign-in once OAuth env is set (see `docs/AUTH_SUPABASE_SETUP.md`); profile setup stores age/sex/height/weight/activity/goal, BMI, BMR (Mifflin-St Jeor), TDEE, diet, conditions, allergies and preferences in Supabase `user_profiles` (own-row RLS, migration 024)
- Scan/search history stored per user in `scan_history`; meal history in `food_logs`; export/delete included
- Unified light, calm sage/cream design system (no dark surfaces): floating pill bottom navigation with centre scan button, high-contrast dark-green primary CTA, natural-gradient hero with honest trust signals (FSSAI/NOVA/Open Food Facts, explainable score), original BIO-YOU logo (`public/logo.png`) in landing header, top bar, sign-in and footer; Lucide icons throughout
- Cross-browser barcode camera incl. iOS Safari: permission-first flow (`getUserMedia` on user tap, HTTPS), native `BarcodeDetector` where available, ZXing (`@zxing/browser`, dynamically imported) elsewhere; torch toggle only where the browser exposes it (iOS Safari does not), camera flip where multiple cameras exist, manual entry + label-photo fallbacks
- Profile/settings fully functional: signed-in identity (Google name/email/avatar — photo or deterministic initials with preset colours) shown in header, bottom nav, profile and settings with sign-out; settings toggles for weekly-report email and leaderboard visibility (opt-in only, default off), preferences, data export, delete scan history, and type-DELETE account deletion (profile/history/logs/favorites removed, Google account untouched); leaderboard shows real opted-in users only with own standing always visible (migration 025 adds `avatar_style`/`leaderboard_opt_in`; until run, both persist via `food_preferences` fallback)
- Every control is functional: landing hero CTA and floating camera button both route to the scanner (through the sign-in guardrail, callback URL including query string preserved), the landing Nutella example card (3.2/10) opens the real Nutella result breakdown (`/results?barcode=3017620422003`, recorded in the signed-in user's scan history), FAB Photo deep-links to `/scan?mode=photo`, and there are no decorative/placeholder buttons
- Future-scope features implemented (report Ch. 8.3 / final-deck slide 20), all additive and unit-tested (`tests/future-scope.test.ts`):
  - **Household serving presets** (Nutrition tab + log-meal sheet): teaspoon 5 g, tablespoon 15 g, handful 30 g, small katori 100 g, katori 150 g, glass 200 ml, cup 240 ml — per-100 g label values scaled to the chosen measure (kcal/sugar/sodium/saturated fat/protein), labelled as estimates (`src/lib/household-servings.ts`)
  - **Allergen cross-reactivity notices** (Ingredients tab): peanut↔legumes/tree nuts, milk↔goat/sheep milk and lactose distinction, gluten grains, soy↔peanut, shellfish↔dust-mite (labelled a reported association), sesame, egg — triggered by declared allergens/ingredients or profile allergies, evidence-labelled, general information not medical advice (`src/lib/allergen-cross-reactivity.ts`)
  - **Front-of-pack benchmark** (Nutrition tab): UK FSA-style traffic-light bands for sugar/sodium/saturated fat/total fat per 100 g (thresholds documented in `src/lib/front-of-pack.ts`) beside the HealthOX score with an agreement summary — a benchmark comparison, explicitly not an official FSSAI/FSA/Nutri-Score rating and not expert validation
  - **Multilingual OCR**: Tesseract now runs `eng+hin` (dynamically imported, English fallback if Hindi data is unavailable) and a Devanagari label dictionary maps common Hindi words (चीनी sugar, नमक salt, तेल oil, मैदा maida, दूध milk, मूंगफली peanut, …) plus Devanagari digits into the existing parser (`src/lib/hindi-ocr.ts`, `src/lib/ocr.ts`)
  - **Structured ingredient parsing** (Ingredients tab): declared percentages/quantities and INS/E codes with subscripts (INS 500(ii), INS 322(i)) extracted into rows with sub-ingredients; missing amounts stay blank, never estimated (`src/lib/ingredient-structure.ts`)
  - **Community coverage**: contribute flow reachable from dashboard, scan page and scan-not-found (correct-product) with barcode prefill; submissions stay `pending_review` until moderated
  - Not claimed: a trained ANN+XAI model, expert/nutritionist validation or usability evaluation — those still need labelled data and human evaluators
- Weekly report: identical in-app preview at `/weekly-report` and Monday email via Resend cron (honest `email_not_configured` state until `RESEND_API_KEY` is set)
- Performance pass (2026-12-23): no N+1 queries — dashboard/history/favorites/leaderboard/profile batch related rows into single de-duplicated `.in('barcode', …)` queries, independent queries run in parallel (`Promise.all`), and the weekly-report cron fetches all users' logs/scans in two chunked, paged queries instead of two queries per user (email sending stays sequential for Resend rate limits); barcode product lookups are cached in-memory for 1 hour with in-flight de-duplication (`src/lib/product-cache.ts`, public product data only — never personal data; estimated/not-found results are not cached; corrections/enrichment invalidate); React Query keeps a 5-minute `staleTime`; product/avatar/logo images lazy-load below the fold (landing logo stays `priority`); results-tab panels and shopping links are `next/dynamic` code-split (scanner already dynamically imports ZXing/Tesseract); favorites/history removal, settings toggles, leaderboard opt-in and save-to-favorites are optimistic with rollback on failure. Index migration `supabase/migrations/026_performance_indexes.sql` (composite `user_id`+time indexes, leaderboard range index, trigram search indexes) is run by Samad in the Supabase SQL editor — it is idempotent, skips missing tables/columns, and the app works unchanged before it runs
- Design-polish pass (2026-12-26, 17-point reel audited item by item; BIO-YOU logo, calm sage/cream identity and sign-in guardrail preserved): Open Graph/Twitter preview metadata with the BIO-YOU logo, one-line button labels, no sideways page scroll (intentional card/filter rails keep theirs), slashed-zero tabular mono figures, `100svh` full-height screens, one 3px keyboard focus ring, 12px minimum text (10/11px labels raised), verdicts stated in words + icon + colour (never colour alone; healthy no longer shows a warning triangle), tinted shadows on coloured buttons, eased multi-stop hero gradient, continuous (non-stepped) grain motion, same-hue semantic tokens (previously undefined `--risk-red`/`--muted-2`/`--clay-light` now aliased), plus avatar-stack, non-shifting highlight and hanging-quote utilities in `src/app/globals.css`; covered by `tests/design-polish.test.ts`. Already in place before this pass: design-token system, focus-visible ring, reduced-motion support, left-aligned single-column layout. Not applicable: overlapping-avatar UI and blockquote screens do not exist yet (utilities ready), and there are no code blocks (mono numerals covered)
- Polyglot persistence, right-sized on existing free infra (see [`docs/DATABASE_ARCHITECTURE.md`](docs/DATABASE_ARCHITECTURE.md)): Postgres (Supabase) stays the ACID system of record with own-row RLS; a Redis-role cache layer (`src/lib/cache-store.ts`) serves barcode lookups (1 h TTL) and search pages (5 min) via Upstash Redis REST when `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN` are set and an in-process TTL cache otherwise, refusing personal-data keys by construction and labelling the serving provider in responses and `GET /api/health/database`; fuzzy typo-tolerant product search via Postgres pg_trgm + full-text (`search_products_fuzzy()`, ILIKE fallback, trigram re-rank of merged Open Food Facts results) instead of an Elasticsearch cluster; JSONB product snapshots with GIN indexes instead of MongoDB; BRIN time-series indexes + weekly-aggregate materialized view (identical code fallback) instead of Cassandra; deterministic 8-feature nutrient-profile vectors with cosine similarity ranking healthier alternatives like-for-like (pgvector-ready, explicitly not AI embeddings — scoring stays deterministic rules) instead of a paid vector DB; private Supabase Storage `product-labels` bucket for label photos. Migration `027_polyglot_persistence.sql` (after 024/025/026) is idempotent, skips unavailable tables/extensions, and the app works unchanged before it runs; total added cost ₹0
- PWA with offline support

## Tech stack

- Next.js 14 (App Router), TypeScript, Tailwind CSS
- Supabase (PostgreSQL: relational + JSONB documents + pg_trgm search + BRIN time-series + pgvector-ready nutrient vectors + Storage), optional Upstash Redis cache (in-process TTL fallback), NextAuth (Google)
- Gemini (`gemini-3.5-flash-lite` for text + vision OCR, overridable via `GEMINI_MODEL`), Groq, Open Food Facts, Resend

## Setup

1. Clone and install:

```bash
npm install
```

2. Copy environment variables:

```bash
cp .env.local.example .env.local
```

Fill in all required values (see `.env.local.example`).

3. Apply Supabase migrations in order (see [`supabase/migrations/README.md`](supabase/migrations/README.md)).

4. Run locally:

```bash
npm run dev
```

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run lint` | ESLint |
| `npm run test` | Vitest watch |
| `npm run test:run` | Vitest CI run |

## Deployment (Vercel)

- Set all env vars from `.env.local.example`
- `vercel.json` configures weekly report cron (`/api/cron/weekly-report`) — requires `CRON_SECRET` and `Authorization: Bearer <CRON_SECRET>`
- Set `ADMIN_EMAILS` for admin panel access

## Security notes

- AI and scan APIs require authentication and rate limiting
- Unsubscribe links use HMAC-signed tokens
- Admin actions are enforced server-side via `ADMIN_EMAILS`

## License

Private — All rights reserved.
