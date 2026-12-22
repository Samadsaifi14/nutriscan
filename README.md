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
- Weekly report: identical in-app preview at `/weekly-report` and Monday email via Resend cron (honest `email_not_configured` state until `RESEND_API_KEY` is set)
- PWA with offline support

## Tech stack

- Next.js 14 (App Router), TypeScript, Tailwind CSS
- Supabase (PostgreSQL), NextAuth (Google)
- Gemini, Groq, Open Food Facts, Resend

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
