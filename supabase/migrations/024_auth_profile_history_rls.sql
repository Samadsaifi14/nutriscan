-- 024: Google sign-in guardrail support — BMI/BMR storage, scan history, RLS.
-- user_id stores the Google account id (NextAuth `sub`) as TEXT, matching the
-- existing user_profiles/food_logs design. Server routes use the service role
-- and enforce own-row access in code (requireAuth); the RLS policies below
-- additionally protect direct anon/authenticated Supabase access.

ALTER TABLE user_profiles
  ADD COLUMN IF NOT EXISTS bmr INTEGER,
  ADD COLUMN IF NOT EXISTS tdee INTEGER,
  ADD COLUMN IF NOT EXISTS weekly_report_email BOOLEAN DEFAULT true;

CREATE TABLE IF NOT EXISTS scan_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  barcode TEXT NOT NULL,
  product_name TEXT,
  brand TEXT,
  image_url TEXT,
  health_score DECIMAL(3,1),
  health_rating TEXT,
  source TEXT,
  scanned_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_scan_history_user ON scan_history(user_id, scanned_at DESC);

ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE food_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE scan_history ENABLE ROW LEVEL SECURITY;

-- Own-row only for direct Supabase (anon/authenticated) access.
-- auth.uid() applies when Supabase Auth is used; NextAuth server routes use
-- the service role, which bypasses RLS, and filter by user_id in code.
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['user_profiles','food_logs','scan_history'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', t || '_own_row_select', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', t || '_own_row_write', t);
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR SELECT USING (auth.uid()::text = user_id)',
      t || '_own_row_select', t);
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR ALL USING (auth.uid()::text = user_id) WITH CHECK (auth.uid()::text = user_id)',
      t || '_own_row_write', t);
  END LOOP;
END $$;
