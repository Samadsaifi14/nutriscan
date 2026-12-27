# Database architecture — polyglot persistence, right-sized

NutriScan uses a different store type for each workload, the way the
"one database for everything is wrong" reel argues — but every layer runs
on infrastructure that already exists and is free, with a graceful
fallback, so no layer is a database for show. Nothing here needs a paid
plan, a new account, or a key to keep working today.

## Audit of what existed before this pass

| Store | Workload | State found |
|---|---|---|
| Supabase Postgres | `user_profiles`, `food_logs`, `scan_history`, `meal_favorites`, `products`, `community_products`, `product_corrections`, `rate_limits` | System of record; own-row RLS from migration 024; server routes use the service role and filter by `user_id` |
| In-process TTL cache | barcode → product lookup, 1 h, in-flight dedupe | Per-instance only; cold serverless instances start empty |
| Open Food Facts (external) | product catalogue + search | Source of truth for public product data; results cached into `products` |
| JSONB columns | `products.detected_additives/allergens`, `community_products.nutrition`, `user_profiles.food_preferences` (+ avatar/leaderboard fallback until 025) | Present but unindexed |
| Search | `ILIKE '%term%'` on name/brand + OFF search | Substring only; a typo ("nutela") found nothing locally |
| Alternatives | OFF category search, ranked by health score alone | No notion of like-for-like similarity |
| Migrations 024/025/026 | profile/history RLS, avatar/opt-in, performance indexes | Written, pending Samad running them in Supabase; app falls back around each |

## Chosen design (one store type per workload)

### 1. Relational — Postgres (ACID) — *unchanged, system of record*
Profiles, food logs, scan history and favorites are transactional,
relational and personal: Postgres with row-level security is exactly the
right tool. No change needed; migrations 024/025 finish the RLS/opt-in
columns.

### 2. Cache — Redis role — `src/lib/cache-store.ts`
Ephemeral, TTL'd, shared key/value data (barcode lookups, search pages)
is Redis's job. The cache layer is an abstraction with two providers:

- **Upstash Redis over REST** when `UPSTASH_REDIS_REST_URL` +
  `UPSTASH_REDIS_REST_TOKEN` are set (Vercel KV names `KV_REST_API_URL` /
  `KV_REST_API_TOKEN` also accepted). Plain `fetch`, no SDK. Upstash's
  free tier covers this workload; provisioning is optional and Samad's
  choice — nothing is created automatically.
- **In-process TTL cache** otherwise (the previous behaviour): correct,
  free, per-instance.

Wired into barcode lookup (1 h TTL, exact/high-confidence only,
estimated/not-found never cached) and `/api/search` (5 min TTL, complete
pages only). Provider failures degrade to a cache miss, never an error.
Responses label the serving provider (`cache.provider`), and
`GET /api/health/database` reports provider + health. Guardrail: only
`barcode:` / `search:` keys may be cached — personal data is refused by
construction and belongs in Postgres behind RLS.

### 3. Search — Elasticsearch role → Postgres pg_trgm + full-text
Typo-tolerant fuzzy search is Elasticsearch's job at large scale. At
NutriScan's catalogue size, Postgres `pg_trgm` trigram similarity plus
full-text search gives the same user-visible behaviour (typos tolerated,
relevance-ranked) for free on the existing database. Migration 027 adds
trigram/FTS GIN indexes on `products` and `community_products` and a
`search_products_fuzzy()` function; `/api/search` calls it and falls back
to the previous ILIKE search until 027 runs (`sources.fuzzySearch` says
which served). Merged local + Open Food Facts results are re-ranked by
the same trigram similarity in code (`src/lib/fuzzy-search.ts`).
**Elasticsearch/OpenSearch rejected:** a separate search cluster is paid
infrastructure and operational overhead for a corpus Postgres already
searches well; revisit only if the catalogue reaches millions of rows
with faceted-search needs.

### 4. Document — MongoDB role → Postgres JSONB + GIN
Product nutrition panels, ingredient lists and additive sets are
variable-shaped documents. JSONB columns with GIN indexes
(`products.nutrition_snapshot`, `ingredients_snapshot`,
`detected_additives`, `community_products.nutrition`,
`user_profiles.food_preferences`, migration 027) cover that role inside
the same ACID database, joinable with the relational data.
**MongoDB rejected:** JSONB suffices; a second database would split
product data from the rows that reference it and add a paid/hosted
dependency for no query NutriScan actually runs.

### 5. Time-series — Cassandra role → Postgres BRIN + materialized view
`food_logs` and `scan_history` are append-mostly time-series.
Cassandra's high-write, multi-node design solves a throughput problem
NutriScan does not have (one row per user action). Migration 027 adds
BRIN indexes on `logged_at`/`scanned_at` (tiny, append-friendly) and a
`weekly_food_log_aggregates` materialized view for weekly-report /
leaderboard inputs, with direct anon/authenticated access revoked
(materialized views have no RLS; server routes use the service role).
`src/lib/time-series.ts` computes the identical aggregates in code, so
results are the same before 027 runs. Monthly range partitioning is the
documented next step only at millions of rows.
**Cassandra rejected:** scale mismatch; it would also lose joins, RLS
and transactions the app relies on.

### 6. Vector — vector-DB role → deterministic nutrient vectors, pgvector-ready
Nearest-neighbour similarity is a vector database's job. The honest
NutriScan version is **not** learned AI embeddings — there is no trained
model and none is claimed. Each product gets a deterministic 8-feature
nutrient-profile vector (calories, protein, carbs, fat, saturated fat,
sugar, sodium, fiber per 100 g, scale-normalised and log-compressed) computed in
`src/lib/nutrient-vector.ts`; healthier alternatives are ranked by
cosine similarity combined with the deterministic health score, so a
like-for-like swap beats an unrelated high scorer. Sparse labels
(< 3 known features) return `nutrient_similarity: null` and fall back to
score-only ranking — never a fabricated similarity. Migration 027 adds
`products.nutrient_profile REAL[]` always and, only if the extension is
available, `nutrient_embedding vector(8)` with an HNSW cosine index
(pgvector on the existing Supabase project).
**Dedicated vector DB (Pinecone/Qdrant/Weaviate) rejected:** paid
infrastructure for show; exact in-code cosine over the candidate set is
correct at this scale and pgvector is ready if the catalogue grows.

### 7. Object storage — Supabase Storage
Product/label photos are blobs, not rows. Migration 027 creates a
private `product-labels` bucket if Supabase Storage exists in the
project (skips cleanly otherwise); uploads go through server routes with
the service role and reads use signed URLs — no public/anon policies.
Until 027 runs, image URLs continue to point at Open Food Facts, as
today.

## Migration order and what Samad runs

In the Supabase SQL editor, in order (each idempotent):

1. `024_auth_profile_history_rls.sql` (already pending)
2. `025_avatar_leaderboard_opt_in.sql` (already pending)
3. `026_performance_indexes.sql` (already pending)
4. `027_polyglot_persistence.sql` (new) — then optionally
   `REFRESH MATERIALIZED VIEW CONCURRENTLY weekly_food_log_aggregates;`
   to populate the weekly view (code fallback covers it until then).

Optional, only if Samad wants the shared Redis cache: create a free
Upstash Redis database and set `UPSTASH_REDIS_REST_URL` +
`UPSTASH_REDIS_REST_TOKEN` in Vercel (see `.env.local.example`). Without
them the in-process cache serves, labelled as such.

## Cost

₹0. Postgres/JSONB/pg_trgm/BRIN/materialized views/pgvector/Storage all
run inside the existing Supabase project; the cache defaults to
in-process; Upstash is optional free-tier only. No paid provisioning, no
new keys required.

## Honesty notes

- Health scoring is unchanged deterministic rules (0.40 nutrition +
  0.30 additives + 0.30 NOVA). Nutrient vectors are computed label
  features, not AI/ANN embeddings, and are labelled that way in code and
  API (`nutrient_similarity`).
- Every layer labels what actually served the request
  (`cache.provider`, `sources.fuzzySearch`, `/api/health/database`), so a
  fallback is never presented as the real provider.
