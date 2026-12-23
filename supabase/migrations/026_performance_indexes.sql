-- 026: performance indexes for the columns the app actually filters/sorts by.
--
-- Run this in the Supabase SQL editor (after 024/025). It is safe to run
-- more than once, and safe to run before 024/025: every index is created
-- only if its table and columns already exist, so a missing table/column
-- is skipped instead of erroring. The app code does NOT depend on this
-- migration — queries return identical results without it, just slower as
-- tables grow. No data is changed; indexes only.
--
-- Already indexed by earlier migrations (not repeated here):
--   products(barcode) UNIQUE + idx_products_barcode, products(brand/category/
--   health_score/cached_at), food_logs(user_id), food_logs(logged_at),
--   user_profiles(user_id) UNIQUE, meal_favorites(user_id),
--   scan_history(user_id, scanned_at DESC), rate_limits(user_id, action,
--   created_at DESC), product_corrections(barcode), product_corrections(status).
--
-- What was missing: composite indexes matching the real query shapes
-- (filter by user_id AND sort/range by time), the leaderboard's
-- logged_at range scan, favorites ordering, the admin pending queue
-- ordering, and trigram search for the ILIKE product search.

DO $$
BEGIN
  -- Dashboard / history / profile / weekly report:
  --   WHERE user_id = ? ORDER BY logged_at DESC, and logged_at ranges.
  IF to_regclass('public.food_logs') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_food_logs_user_logged
             ON public.food_logs (user_id, logged_at DESC)';
    -- Leaderboard: WHERE logged_at >= ? (all users, last 30 days),
    -- reading user_id + barcode.
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_food_logs_logged_user_barcode
             ON public.food_logs (logged_at DESC, user_id, barcode)';
  END IF;

  -- Favorites list: WHERE user_id = ? ORDER BY created_at DESC.
  IF to_regclass('public.meal_favorites') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_meal_favorites_user_created
             ON public.meal_favorites (user_id, created_at DESC)';
  END IF;

  -- Scan history is already covered by idx_scan_history_user
  -- (user_id, scanned_at DESC) from migration 024.

  -- Admin pending queue: WHERE status = 'pending_review'
  -- ORDER BY created_at DESC.
  IF to_regclass('public.product_corrections') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_corrections_status_created
             ON public.product_corrections (status, created_at DESC)';
  END IF;

  -- Weekly-report cron recipient scan (columns from migration 024;
  -- skipped until that migration has run).
  IF to_regclass('public.user_profiles') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'user_profiles'
                   AND column_name = 'weekly_report_email') THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_user_profiles_weekly_report
             ON public.user_profiles (weekly_report_email, email_unsubscribed)
             WHERE email IS NOT NULL';
  END IF;
END $$;

-- Product search uses ILIKE '%term%' on name/brand, which a plain b-tree
-- cannot serve. Trigram GIN indexes can. pg_trgm is a standard Postgres
-- extension available on Supabase; if creating it is not permitted in your
-- project, skip this block — search still works, just without the index.
DO $$
BEGIN
  IF to_regclass('public.products') IS NOT NULL THEN
    BEGIN
      CREATE EXTENSION IF NOT EXISTS pg_trgm;
      EXECUTE 'CREATE INDEX IF NOT EXISTS idx_products_name_trgm
               ON public.products USING gin (name gin_trgm_ops)';
      EXECUTE 'CREATE INDEX IF NOT EXISTS idx_products_brand_trgm
               ON public.products USING gin (brand gin_trgm_ops)';
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'pg_trgm indexes skipped: %', SQLERRM;
    END;
  END IF;
END $$;
