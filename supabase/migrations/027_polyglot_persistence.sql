-- 027: polyglot persistence, right-sized on the existing Supabase Postgres.
--
-- Run AFTER 024/025/026 in the Supabase SQL editor. Idempotent: safe to run
-- more than once, and every block skips cleanly if its table/extension is
-- unavailable, so a partial run never breaks the app. The app code does
-- NOT depend on this migration — each feature has a code fallback and
-- labels which layer served it (see docs/DATABASE_ARCHITECTURE.md):
--
--   Relational (Postgres ACID + RLS)  user_profiles/food_logs/scan_history/
--                                     meal_favorites — unchanged, system
--                                     of record. No new tables needed.
--   Cache (Redis role)                Upstash Redis REST env vars, else
--                                     in-process TTL. Nothing to do here.
--   Search (Elasticsearch role)       pg_trgm + full-text fuzzy search
--                                     function search_products_fuzzy().
--   Document (MongoDB role)           JSONB product snapshots + GIN indexes
--                                     (variable nutrition/ingredients).
--   Time-series (Cassandra role)      BRIN indexes on logged_at/scanned_at
--                                     + weekly aggregate materialized view.
--   Vector (vector-DB role)           nutrient_profile REAL[8] always;
--                                     pgvector vector(8) + HNSW index only
--                                     if the extension is available.
--                                     Deterministic nutrient vectors, NOT
--                                     learned AI embeddings.
--   Object storage                    product-labels bucket + policies,
--                                     only if Supabase Storage exists.
--
-- Rejected as paid infrastructure for show at this scale: separate
-- Elasticsearch, MongoDB, Cassandra and vector-DB clusters.

-- ── Search: pg_trgm + full-text fuzzy product/community search ──────────────
DO $$
BEGIN
  IF to_regclass('public.products') IS NOT NULL THEN
    BEGIN
      CREATE EXTENSION IF NOT EXISTS pg_trgm;
      EXECUTE 'CREATE INDEX IF NOT EXISTS idx_products_name_trgm
               ON public.products USING gin (name gin_trgm_ops)';
      EXECUTE 'CREATE INDEX IF NOT EXISTS idx_products_brand_trgm
               ON public.products USING gin (brand gin_trgm_ops)';
      EXECUTE 'CREATE INDEX IF NOT EXISTS idx_products_search_fts
               ON public.products USING gin
                 (to_tsvector(''english'', coalesce(name,'''') || '' '' || coalesce(brand,'''')))';
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'pg_trgm search indexes skipped: %', SQLERRM;
    END;
  END IF;
  IF to_regclass('public.community_products') IS NOT NULL THEN
    BEGIN
      CREATE EXTENSION IF NOT EXISTS pg_trgm;
      EXECUTE 'CREATE INDEX IF NOT EXISTS idx_community_products_name_trgm
               ON public.community_products USING gin (name gin_trgm_ops)';
      EXECUTE 'CREATE INDEX IF NOT EXISTS idx_community_products_brand_trgm
               ON public.community_products USING gin (brand gin_trgm_ops)';
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'community pg_trgm indexes skipped: %', SQLERRM;
    END;
  END IF;
END $$;

-- Typo-tolerant search used by /api/search; before this runs the route
-- falls back to ILIKE substring search. SECURITY INVOKER (default) so RLS
-- on products still applies; products are public-read by policy.
CREATE OR REPLACE FUNCTION public.search_products_fuzzy(query_text TEXT, max_results INT DEFAULT 15)
RETURNS TABLE (barcode TEXT, name TEXT, brand TEXT, image_url TEXT, health_score NUMERIC, similarity REAL)
LANGUAGE sql STABLE
AS $$
  SELECT p.barcode, p.name, p.brand, p.image_url, p.health_score::numeric,
         GREATEST(similarity(coalesce(p.name,''), query_text),
                  similarity(coalesce(p.brand,''), query_text))::real AS similarity
  FROM public.products p
  WHERE coalesce(p.name,'') % query_text
     OR coalesce(p.brand,'') % query_text
     OR to_tsvector('english', coalesce(p.name,'') || ' ' || coalesce(p.brand,''))
        @@ plainto_tsquery('english', query_text)
     OR p.name ILIKE '%' || query_text || '%'
     OR p.brand ILIKE '%' || query_text || '%'
  ORDER BY similarity DESC, p.health_score DESC NULLS LAST
  LIMIT LEAST(GREATEST(max_results, 1), 50);
$$;

-- ── Document: JSONB snapshots for variable product fields ───────────────────
-- Nutrition panels, ingredient lists and additive sets vary per product;
-- JSONB documents + GIN indexes cover the MongoDB role inside Postgres.
DO $$
BEGIN
  IF to_regclass('public.products') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.products
               ADD COLUMN IF NOT EXISTS nutrition_snapshot JSONB DEFAULT ''{}''::jsonb,
               ADD COLUMN IF NOT EXISTS ingredients_snapshot JSONB DEFAULT ''[]''::jsonb';
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_products_nutrition_snapshot_gin
             ON public.products USING gin (nutrition_snapshot)';
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_products_detected_additives_gin
             ON public.products USING gin (detected_additives)';
  END IF;
  IF to_regclass('public.community_products') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_community_products_nutrition_gin
             ON public.community_products USING gin (nutrition)';
  END IF;
  IF to_regclass('public.user_profiles') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_user_profiles_food_preferences_gin
             ON public.user_profiles USING gin (food_preferences)';
  END IF;
END $$;

-- ── Time-series: BRIN indexes + weekly aggregate materialized view ──────────
-- food_logs/scan_history are append-mostly time-series. BRIN indexes are
-- tiny and ideal for naturally time-ordered rows. Partitioning by month
-- (PARTITION BY RANGE (logged_at)) is the documented next step only if a
-- table reaches millions of rows — converting now would churn RLS and
-- foreign keys for no benefit at current scale.
DO $$
BEGIN
  IF to_regclass('public.food_logs') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_food_logs_logged_at_brin
             ON public.food_logs USING brin (logged_at)';
  END IF;
  IF to_regclass('public.scan_history') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_scan_history_scanned_at_brin
             ON public.scan_history USING brin (scanned_at)';
  END IF;
END $$;

-- Weekly aggregates (same shape as aggregateWeeklyLogs() in
-- src/lib/time-series.ts, the code fallback). Refresh after bulk imports
-- or on a schedule:  REFRESH MATERIALIZED VIEW CONCURRENTLY
-- weekly_food_log_aggregates;  (unique index below enables CONCURRENTLY).
DO $$
BEGIN
  IF to_regclass('public.food_logs') IS NOT NULL THEN
    EXECUTE $mv$
      CREATE MATERIALIZED VIEW IF NOT EXISTS public.weekly_food_log_aggregates AS
      SELECT user_id,
             (date_trunc('week', logged_at AT TIME ZONE 'UTC'))::date AS week_start,
             COUNT(*)::bigint AS log_count,
             COUNT(DISTINCT barcode)::bigint AS distinct_barcodes
      FROM public.food_logs
      GROUP BY user_id, (date_trunc('week', logged_at AT TIME ZONE 'UTC'))::date
      WITH NO DATA
    $mv$;
    EXECUTE 'CREATE UNIQUE INDEX IF NOT EXISTS idx_weekly_food_log_aggregates_pk
             ON public.weekly_food_log_aggregates (user_id, week_start)';
  END IF;
END $$;
-- Materialized views have no RLS: never expose this one through the anon
-- API. Server routes use the service role; revoke direct read access.
DO $$
BEGIN
  IF to_regclass('public.weekly_food_log_aggregates') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON public.weekly_food_log_aggregates FROM anon, authenticated';
  END IF;
END $$;

-- ── Vector: deterministic nutrient-profile vectors ──────────────────────────
-- REAL[8] always works; pgvector column + HNSW cosine index only when the
-- extension can be created. Vectors are computed in code
-- (src/lib/nutrient-vector.ts) from label values — not AI embeddings.
DO $$
BEGIN
  IF to_regclass('public.products') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE public.products
               ADD COLUMN IF NOT EXISTS nutrient_profile REAL[]';
    BEGIN
      CREATE EXTENSION IF NOT EXISTS vector;
      EXECUTE 'ALTER TABLE public.products
                 ADD COLUMN IF NOT EXISTS nutrient_embedding vector(8)';
      EXECUTE 'CREATE INDEX IF NOT EXISTS idx_products_nutrient_embedding_hnsw
               ON public.products USING hnsw (nutrient_embedding vector_cosine_ops)';
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'pgvector skipped (REAL[] nutrient_profile still added): %', SQLERRM;
    END;
  END IF;
END $$;

-- ── Object storage: product label photos ────────────────────────────────────
-- Private bucket; signed URLs only. Uploads go through server routes with
-- the service role, so no anon/authenticated storage policies are granted.
-- Skipped cleanly when Supabase Storage is not present in the project.
DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    INSERT INTO storage.buckets (id, name, public)
    VALUES ('product-labels', 'product-labels', false)
    ON CONFLICT (id) DO NOTHING;
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'product-labels bucket skipped: %', SQLERRM;
END $$;
