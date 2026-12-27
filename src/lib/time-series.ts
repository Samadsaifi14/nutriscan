// Polyglot persistence — time-series aggregates (Cassandra role), honestly.
//
// Cassandra earns its place for very high write throughput across many
// nodes. NutriScan's writes are one food log / scan row per user action —
// orders of magnitude below that — so food_logs and scan_history stay in
// Postgres as time-series tables: BRIN indexes on the timestamp columns
// (migration 027; tiny, append-friendly), partition-ready layout notes,
// and materialized views for weekly aggregates / leaderboard inputs.
// This module is the code-side fallback that computes the same aggregates
// from raw rows, so weekly reports and the leaderboard are identical
// before migration 027 runs and if a view refresh ever lags.
// See docs/DATABASE_ARCHITECTURE.md.

export interface TimedLog {
  user_id: string
  barcode?: string | null
  logged_at: string
}

export interface WeeklyAggregate {
  userId: string
  weekStart: string // ISO date (Monday, UTC) of the bucket
  logCount: number
  distinctBarcodes: number
}

/** Monday (UTC) of the week containing `date`, as YYYY-MM-DD. */
export function weekStartUtc(date: Date): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  const day = d.getUTCDay() // 0 = Sunday
  const shift = day === 0 ? -6 : 1 - day
  d.setUTCDate(d.getUTCDate() + shift)
  return d.toISOString().slice(0, 10)
}

/**
 * Same shape as the weekly_food_log_aggregates materialized view in
 * migration 027, computed in code from raw food_logs rows.
 */
export function aggregateWeeklyLogs(logs: TimedLog[]): WeeklyAggregate[] {
  const buckets = new Map<string, { userId: string; weekStart: string; count: number; barcodes: Set<string> }>()
  for (const log of logs) {
    const at = new Date(log.logged_at)
    if (Number.isNaN(at.getTime())) continue
    const weekStart = weekStartUtc(at)
    const key = `${log.user_id}|${weekStart}`
    let bucket = buckets.get(key)
    if (!bucket) {
      bucket = { userId: log.user_id, weekStart, count: 0, barcodes: new Set() }
      buckets.set(key, bucket)
    }
    bucket.count++
    if (log.barcode) bucket.barcodes.add(log.barcode)
  }
  return [...buckets.values()]
    .map((b) => ({ userId: b.userId, weekStart: b.weekStart, logCount: b.count, distinctBarcodes: b.barcodes.size }))
    .sort((a, b) => a.weekStart.localeCompare(b.weekStart) || a.userId.localeCompare(b.userId))
}
