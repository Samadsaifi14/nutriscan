-- 025: avatar style choice + leaderboard opt-in.
-- Until this runs, the app stores both inside user_profiles.food_preferences
-- (jsonb) so Profile/Settings toggles still persist; GET merges them back.
-- Leaderboard is opt-in only: default false, nobody is listed without consent.

ALTER TABLE user_profiles
  ADD COLUMN IF NOT EXISTS avatar_style TEXT DEFAULT 'auto',
  ADD COLUMN IF NOT EXISTS leaderboard_opt_in BOOLEAN DEFAULT false;

-- Backfill from the food_preferences fallback used before this migration.
UPDATE user_profiles
SET avatar_style = COALESCE(food_preferences->>'avatar_style', avatar_style),
    leaderboard_opt_in = COALESCE((food_preferences->>'leaderboard_opt_in')::boolean, leaderboard_opt_in)
WHERE food_preferences ? 'avatar_style' OR food_preferences ? 'leaderboard_opt_in';
