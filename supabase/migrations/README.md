# Supabase migrations

Apply migrations in filename order (lexicographic).

**Note:** Two files share prefix `001_`. On a fresh database, run in this order:

1. `001_create_products_and_additives.sql`
2. `001_create_additives_policies_v2.sql`
3. `002` through `014` (numeric order)
4. `015_rate_limits.sql`
5. `016_product_corrections_rls.sql`
6. `017_meal_favorites.sql`

7. `019` through `026` (numeric order). `024`/`025` add profile/history
   columns the app falls back around until they run; `026` adds performance
   indexes only and the app works unchanged before it runs.

Use the Supabase CLI or SQL editor: `supabase db push` or run each file manually.
