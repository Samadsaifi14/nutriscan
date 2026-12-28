# ARCHITECTURE — HealthOX
_System design, data flows, and deployment topology_

---

## Core Design Principles

1. **Determinism first** — the health score engine runs in < 50ms with zero external
   dependencies. AI enhances; it never gates.
2. **India-specific data layer** — every lookup step has Indian-specific fallbacks
   before generic global sources.
3. **Defense in depth** — rate limiting, RLS, auth middleware, and internal secrets
   operate independently; no single failure exposes data.
4. **Offline-capable by default** — PWA + IndexedDB means core features work on
   2G Indian mobile networks.

---

## Scan-to-Score Data Flow
User: point camera at barcode

│

▼

BarcodeScanner (BarcodeDetector API)

→ barcode string extracted client-side

│

▼

POST /api/scan { barcode }  (src/app/api/scan/route.ts → src/lib/scan-product.ts)

│

├─── Layer 1: Supabase products cache ──── confidence: 'exact'

│      SELECT * FROM products WHERE barcode = $1

│      Cache hit with nutrition → return immediately

│      Cached via cacheProduct() — stores nutrition as column values

│

├─── Layer 2: Open Food Facts exact ────── confidence: 'high'

│      world.openfoodfacts.org/api/v0/product/{barcode}.json

│      Has nutrition data? → cache + return

│      No nutrition? → try Groq AI estimation via estimateNutritionFromName()

│      Groq succeeds? → return as open_food_facts_with_ai_nutrition

│      Groq fails? → save OFF metadata as offFallback, continue to Layer 3

│

├─── Layer 3: OFF keyword search ───────── confidence: 'high'

│      Search by brand+category (analyzeBarcode → inferCategory)

│      Uses fillNutritionIfMissing() — tries Groq AI first,

│      falls back to static keyword estimation (Layer 9 mechanism)

│      Caches nutrition with correct _per_100g field names

│

├─── Layer 4: UPC Item DB ──────────────── confidence: 'estimated'

│      api.upcitemdb.com/prod/trial/lookup?upc={barcode}

│      extractNutrition() — regex parser for product descriptions

│      Same fillNutritionIfMissing() — AI → static fallback

│

├─── Layer 5: Indian web search ────────── confidence: 'estimated' / 'low'

│      Tavily API: site:bigbasket.com OR site:blinkit.com OR site:amazon.in

│      Indian barcode prefix 890 required (analyzeBarcode.isIndian)

│      Same fillNutritionIfMissing() — AI → static fallback

│      Confidence downgrades to 'low' if only web data, no AI/static nutrition

│

├─── Layer 6: Community products ───────── confidence: 'high'

│      SELECT * FROM community_products WHERE status = 'approved'

│      User-contributed nutrition data from /contribute and /validate

│

├─── Layer 7: Groq category nutrition ──── confidence: 'estimated'

│      Requires inferrable category from barcode prefix

│      getCategoryNutrition() — Groq llama-3.1-8b-instant estimates

│      typical nutrition for the category (biscuits, noodles, etc.)

│      Merges offFallback metadata (name, brand, image) when available

│

├─── Layer 8: Gemini AI estimation ─────── confidence: 'low'

│      Requires GEMINI_API_KEY

│      estimateProductWithAI() — Gemini guesses product + nutrition

│      from barcode prefix pattern alone (last resort AI)

│      Merges offFallback metadata when available

│

└─── Layer 9: Static keyword fallback ──── confidence: 'estimated'

      src/lib/scan-helpers.ts → estimateStaticNutrition()

      No API key required — matches product name against 30 Indian

      food categories (biscuits, noodles, chips, etc.) with realistic

      defaults per 100g. Generic fallback (200 kcal, 5g protein) for

      unrecognized products.

      This layer runs before the final "no nutrition" warning and

      guarantees every product with a recognizable name gets

      estimated nutrition values.

│

▼

All layers normalise output through formatProduct() in scan-helpers.ts:

   { name, brand, nutrition: { calories, protein, carbs, fat,

     saturated_fat, sugar, sodium, fiber }, ... }

   Nutrition defaults: all fields use ?? null (not || 0) so the

   frontend displays "--" for truly missing values.

│

▼

POST /api/analyze (health engine + optional AI)

│

├── Health Engine (deterministic, sync, < 50ms)

│     scoreNutrition()   → nutrition penalties/bonuses vs ICMR RDA

│     scoreAdditives()   → INS code lookup against additives table

│     classifyNOVA()     → NOVA 1–4 classification

│     fssaiCheck()       → banned additive check

│     childSafety()      → if product is child-relevant

│     personalise()      → adjust for user profile if authenticated

│

└── Groq AI (optional, async, ~800ms)

llama-3.1-8b-instant

Input: product + profile + engine output

Output: summary, personalised warnings, positives, child note

FALLBACK: curated-alternatives.ts + flags[] from engine

│

▼

POST /api/scan-session  (write scan record to DB)

│

▼

Results page → 4 tabs

│

▼ (user action)

POST /api/log

→ food_logs insert

→ TanStack Query invalidate ['dashboard', 'streak']

→ Optimistic cache update on dashboard

---

## Background Scan Flow

For slow lookups (Tavily, AI estimation), the scan can be offloaded:
Client → POST /api/background-scan

→ INSERT pending_scans (status: 'pending')

→ Return job_id immediately
Client polls GET /api/scan-session?job={job_id} every 2s

→ ISSUE: must implement exponential backoff, not fixed polling

→ Max 10 attempts before client shows 'still processing' state
Background worker → polls pending_scans WHERE status = 'pending'

→ runs lookup chain

→ updates pending_scans (status: 'completed', result: {})

→ notifies via Supabase Realtime (preferred over polling)

**Note:** Replace fixed-interval polling with Supabase Realtime subscription
on `pending_scans` filtered by `user_id`. This eliminates the infinite polling
loop bug and reduces database load.

---

## Weekly Report Flow
Vercel Cron — Monday 9:00 AM IST (04:30 UTC)

→ POST /api/cron/weekly-report

→ Verify Authorization: Bearer {CRON_SECRET}

→ SELECT user_id FROM user_profiles WHERE unsubscribed = false

→ For each user (batch of 50 to avoid timeout):

→ call get_nutrition_summary(now-7d, now)

→ render @react-email WeeklyReportEmail template

→ POST to Resend API

→ log delivery status

→ Return { sent: N, failed: M }

---

## Auth Flow
User visits /dashboard (protected)

→ Next.js Middleware: getToken() check

→ No token → redirect /auth/signin
User clicks "Sign in with Google"

→ NextAuth Google OAuth flow

→ Callback: /api/auth/callback/google

→ NextAuth creates JWT session

→ NextAuth callback: upsert user_profiles row

→ POST /api/welcome-email (x-internal-secret header)

→ Resend welcome email
Session established → back to /dashboard

→ OnboardingGate checks: user_profiles.profile_completed

→ false → redirect /profile-setup (8-step flow)

→ true → show dashboard

---

## Community Contribution Flow
User: /contribute

→ Camera capture → Gemini vision OCR → pre-filled form

→ User reviews, corrects, submits

→ POST /api/products/submit (rate: 10/day)

→ INSERT community_products (status: 'pending')

→ Award contribution_in_progress badge candidate
Other users: /validate

→ GET pending community_products

→ User votes approve/reject

→ POST /api/products/correct (validates vote uniqueness)

→ INSERT product_validations

→ UPDATE community_products.validation_count / rejection_count
Promotion check (after each vote):

→ validation_count >= 3 AND rejection_count = 0

→ POST /api/community/promote (admin-only, or auto-trigger)

→ INSERT INTO products (from community_products data)

→ UPDATE community_products.status = 'approved'

→ UPDATE submitted_by user's contributions_count++

→ Badge engine: award 'Contributor' badge if threshold met

---

## Dependency Graph
Pages & Components

└── Hooks (useOffline, custom TanStack hooks)

└── API Routes (26 handlers)

│

├── lib/auth.ts              NextAuth config, requireAuth(), getSession()

├── lib/supabase.ts          Supabase anon client (NEXT_PUBLIC keys, safe client-side)

├── lib/supabaseAdmin.ts     Service role client — SERVER ONLY, never import in components

├── lib/rateLimit.ts         enforceRateLimit() → check_rate_limit() DB function

│

├── lib/scan-helpers.ts      Parsers, formatters, AI estimation, static fallback

│   ├── parseNum / parseSodium / parseList / extractNutrition

│   ├── formatProduct() / cacheProduct() / detectHarmfulAdditives()

│   ├── searchIndianProductWeb() — Tavily Indian product search

│   ├── estimateNutritionFromName() — Groq AI from product name

│   ├── estimateProductWithAI() — Gemini from barcode

│   ├── getCategoryNutrition() — Groq from category name

│   ├── fillNutritionIfMissing() — AI → static fallback wrapper

│   └── estimateStaticNutrition() — keyword-based, no API key needed

│

├── lib/health-engine/

│   ├── index.ts             scoreProduct() entry point

│   ├── scorer.ts            scoreNutrition(), scoreAdditives(), classifyNOVA()

│   └── additives-db.ts      50+ additive records with INS codes

│

├── lib/fssai-checker.ts     checkFSSAICompliance() → fssai-rules.json

├── lib/child-safety-rules.ts evaluateChildSafety() → child-safety-rules.json

├── lib/icmr-rda.ts          getRDA(age, gender, activity) → icmr-rda.json

│

├── lib/groq.ts              Groq analysis client

├── lib/groq-ai.ts           Prompt builders for analysis / alternatives

│

├── lib/curated-alternatives.ts  30+ category alternative mappings

├── lib/shopping-links.ts        Marketplace URL builders + affiliate tags

├── lib/gamification.ts          8 badge definitions

├── lib/badge-engine.ts          checkAndAwardBadges()

│

├── lib/ocr/

│   └── indian-label-parser.ts  FSSAI format OCR parser

│

├── lib/offline-cache.ts     IndexedDB CRUD + sync queue

└── lib/api-auth.ts          x-internal-secret validation

---

## Security Architecture

| Layer | Mechanism | Protects |
|---|---|---|
| Network | Vercel HTTPS | Transit encryption |
| Auth | NextAuth JWT + Google OAuth | Session validity |
| Auth middleware | `middleware.ts` — 15+ protected prefixes | Unauthenticated route access |
| Database | Supabase RLS on all user tables | Cross-user data leakage |
| API auth | `requireAuth()` on every protected handler | Direct API calls bypassing middleware |
| Internal calls | `x-internal-secret` header | welcome-email, promote endpoints |
| Cron | `CRON_SECRET` Bearer token | Cron endpoint hijacking |
| Admin | `ADMIN_EMAILS` env var | Privilege escalation |
| Rate limiting | `rate_limits` table, per-user per-action | API abuse, AI cost overrun |
| Email | HMAC-signed unsubscribe tokens | Unsubscribe link forgery |
| Keys | `service_role` never in client bundle | Database superuser access |

---

## Deployment Topology
Vercel (Global Edge Network)

├── Next.js Application

│   ├── SSR Pages (dashboard, results, profile-setup)

│   ├── Static Pages (landing, signin)

│   ├── API Routes — 26 serverless functions

│   └── Edge Middleware — auth guard

│

├── Cron Job

│   └── Monday 04:30 UTC → POST /api/cron/weekly-report

│

└── Static Assets

├── public/sw.js (Service Worker)

└── public/manifest.json (PWA manifest)
Supabase (ap-south-1 — Mumbai region)

├── PostgreSQL 15 — 12 tables, RLS, functions

├── Auth — Google OAuth provider

├── Storage — product images, avatars

└── Realtime — pending_scans subscription (recommended)
External Services

├── Google Gemini 3.5 Flash-Lite (`gemini-3.5-flash-lite`, `GEMINI_MODEL` override) — vision OCR + text

├── Groq (llama-3.1-8b-instant) — text analysis

├── Open Food Facts — global product catalog

├── UPC Item DB — barcode fallback

├── Tavily — Indian web search

├── Resend — transactional email

├── Google Analytics 4 — usage analytics (consent-gated)

└── Google OAuth 2.0 — authentication

**Region note:** Supabase project should be in `ap-south-1` (Mumbai) for minimum
latency from Indian users. Verify this in the Supabase dashboard.

---

## Known Architectural Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Groq overload | AI analysis fails | Deterministic engine always returns complete score |
| Gemini overload | Vision OCR fails | Fallback to `indian-label-parser.ts` deterministic OCR |
| OFF API rate limit | Lookup chain slows | UPC Item DB + Tavily as immediate fallbacks |
| Vercel serverless cold start | Scan feels slow | Pre-warm with `/api/scan` on app load (options request) |
| pending_scans polling loop | Excessive DB reads | Replace with Supabase Realtime subscription |
| Rate limit table growth | Query slowdown | Cron cleanup of rows older than 24h |
| Large git history (CSV files) | Slow clone | Resolved via `git filter-repo` |


---

## Performance (2026-12-23 pass)

- **No N+1 queries.** Related rows are fetched in one batched,
  de-duplicated `.in('barcode', …)` query (`src/lib/query-helpers.ts`) and
  joined in memory: dashboard, meal/scan history, favorites, leaderboard,
  profile, admin pending queue. Independent queries run in parallel
  (`Promise.all`): history (logs + scan history), leaderboard (product
  scores + profiles), data export (4 tables), account/history deletion.
  The weekly-report cron reads all recipients' logs and scans in two
  chunked (200 user ids), paged (1000-row pages) queries grouped in memory,
  instead of two queries per user; email sending remains sequential to
  respect Resend rate limits.
- **Indexes.** Migration `026_performance_indexes.sql` adds composite
  indexes for the real query shapes — `food_logs(user_id, logged_at DESC)`,
  `food_logs(logged_at DESC, user_id, barcode)` (leaderboard),
  `meal_favorites(user_id, created_at DESC)`,
  `product_corrections(status, created_at DESC)`, a weekly-report recipient
  index, and `pg_trgm` GIN indexes for the ILIKE product search. Earlier
  migrations already index `products(barcode)` (unique),
  `scan_history(user_id, scanned_at DESC)`, `rate_limits(user_id, action,
  created_at DESC)` and single-column `user_id`/`logged_at`. Samad runs 026
  in the Supabase SQL editor; it is idempotent, skips missing
  tables/columns, and no code depends on it.
- **Caching.** Public barcode product results (exact/high confidence only)
  are cached in-memory per warm instance for 1 hour with in-flight request
  de-duplication (`src/lib/product-cache.ts`); estimated/low/not-found
  results are never cached, and product corrections/enrichment invalidate
  the entry. Personal data (profile, history, favorites, leaderboard) is
  never put in this shared cache. The Supabase `products` table remains the
  durable product cache, Open Food Facts search uses Next.js
  `revalidate: 3600`, and React Query uses a 5-minute `staleTime` on the
  client.
- **Lazy loading.** Product thumbnails, avatars and non-hero logos use
  `loading="lazy"` with explicit sizes (landing BIO-YOU logo stays
  `priority`). Results-tab panels (household servings, front-of-pack,
  allergen notices, structured ingredients) and shopping links are
  `next/dynamic` code-split; the scanner already dynamically imports ZXing
  and Tesseract OCR only when needed.
- **Optimistic UI.** Removing a favorite/history entry, settings toggles,
  leaderboard opt-in and save-to-favorites update the UI immediately and
  roll back to the previous cached state if the server request fails, then
  refetch to reconcile. No rank or row is invented optimistically.
