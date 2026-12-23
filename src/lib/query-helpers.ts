// Helpers for batched Supabase queries.
//
// The anti-pattern these prevent: one query per row (N+1), or one
// `.in('barcode', [...])` query whose list repeats the same barcode for
// every log/favorite row. Collect the ids once, de-duplicate, then fetch
// the related rows in a single query and join in memory.

/** De-duplicated, non-empty string values, in first-seen order. */
export function uniqueValues(values: Array<string | null | undefined>): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const value of values) {
    if (!value || seen.has(value)) continue
    seen.add(value)
    out.push(value)
  }
  return out
}

/** Group rows by a key, preserving row order inside each group. */
export function groupBy<T>(rows: readonly T[], key: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const k = key(row)
    const group = groups.get(k)
    if (group) group.push(row)
    else groups.set(k, [row])
  }
  return groups
}
