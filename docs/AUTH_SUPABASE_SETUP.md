# Google sign-in, Supabase profile/history, weekly email — setup

Implemented 2026-12-22. The guardrail activates automatically once the env
vars below exist with real values (`GOOGLE_CLIENT_ID` must be a genuine
Google OAuth client ID, ending in `.apps.googleusercontent.com` — see
`src/lib/auth-config.ts`); until then, and for placeholder values such as
CI's dummy env, the site stays in its previous anonymous mode and
`/auth/signin` says setup is pending (no lock-out).

## 1. Google OAuth (Gmail sign-in)
1. Google Cloud Console → APIs & Services → Credentials → Create OAuth client ID (Web).
2. Authorised redirect URI: `https://nutriscan-theta.vercel.app/api/auth/callback/google`
   (add `http://localhost:3000/api/auth/callback/google` for local dev).
3. In Vercel → nutriscan project → Settings → Environment Variables (Production):
   `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
   `NEXTAUTH_SECRET` (generate: `openssl rand -base64 32`),
   `NEXTAUTH_URL=https://nutriscan-theta.vercel.app`,
   `NEXT_PUBLIC_APP_URL=https://nutriscan-theta.vercel.app`.
4. Redeploy. Personal pages now redirect to `/auth/signin`; after Google
   sign-in, users without a completed profile go to `/profile-setup`
   (age/sex/height/weight/activity/goal → BMI + BMR (Mifflin-St Jeor) + TDEE,
   diet, conditions, allergies, preferences — stored in `user_profiles`).

## 2. Supabase
1. SQL Editor → run `supabase/migrations/024_auth_profile_history_rls.sql`
   (adds `bmr`/`tdee`, `scan_history` table, own-row RLS policies), then
   `supabase/migrations/025_avatar_leaderboard_opt_in.sql` (adds
   `avatar_style`, `leaderboard_opt_in`). Until 025 runs, avatar choice and
   leaderboard opt-in persist inside `food_preferences` jsonb and are merged
   back by the API, so nothing breaks.
   Then run `supabase/migrations/026_performance_indexes.sql` (composite
   `user_id` + time indexes, leaderboard range index, trigram product-search
   indexes). It only adds indexes, is safe to re-run, skips tables/columns
   that do not exist yet, and the app returns identical results before it
   runs — queries just stay on the older, narrower indexes.
2. Env vars (already used by the app): `NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_ANON_KEY` (public, RLS-constrained),
   `SUPABASE_SERVICE_ROLE_KEY` (server only — never expose client-side).
3. Every barcode scan/search result a signed-in user opens is stored in
   `scan_history`; meals in `food_logs`; both are per-user and included in
   data export/delete.

## 3. Weekly report email (Mondays 09:00 UTC via vercel.json cron)
1. Resend → create API key; verify a sending domain (or use onboarding@resend.dev for testing).
2. Vercel env: `RESEND_API_KEY`, optional `RESEND_FROM="NutriScan <reports@yourdomain>"`,
   `CRON_SECRET` (Vercel sends it as Bearer to the cron route).
3. Until `RESEND_API_KEY` is set, the cron returns `email_not_configured` and
   no email is claimed sent; users still see the identical report at
   `/weekly-report` in the app.

Health figures are formula estimates for guidance, not medical advice.
Under-18 use requires parent/lawful-guardian consent (DPDP-aware declaration
at sign-in and profile setup).
