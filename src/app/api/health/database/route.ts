import { NextResponse } from 'next/server'
import { getCacheStore } from '@/lib/cache-store'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// Polyglot persistence diagnostics: which cache provider is actually
// serving (Upstash Redis vs in-process fallback) and whether it answers.
// Public data only — no credentials, no user data, no connection strings.
// Postgres/search/vector layers report their configured roles; whether
// migration 027 has run is visible via sources.fuzzySearch on /api/search.
export async function GET() {
  const cache = await getCacheStore().health()
  return NextResponse.json({
    success: true,
    layers: {
      relational: { engine: 'supabase-postgres', role: 'system of record (profiles/logs/history, ACID + RLS)' },
      cache,
      search: { engine: 'postgres pg_trgm + full-text', role: 'fuzzy product search (migration 027, ILIKE fallback)' },
      document: { engine: 'postgres jsonb + gin', role: 'flexible product snapshots (migration 027)' },
      timeSeries: { engine: 'postgres brin + materialized view', role: 'weekly aggregates (migration 027, code fallback)' },
      vector: { engine: 'deterministic nutrient vectors (pgvector-ready)', role: 'healthier-alternative similarity, not AI embeddings' },
      objectStorage: { engine: 'supabase storage (private bucket)', role: 'product label photos (migration 027)' },
    },
  })
}
