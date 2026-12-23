// In-memory cache for public, rarely-changing product data only.
//
// Scope guardrail: this cache must NEVER hold personal data (profiles,
// history, favorites, leaderboard rows, sessions). Its only caller caches
// barcode -> product label data, which is identical for every user. The
// Supabase `products` table remains the durable cache; this layer simply
// avoids re-querying it for the same barcode within the TTL on a warm
// serverless instance. A cold instance starts empty, which is fine.

export const PRODUCT_CACHE_TTL_MS = 60 * 60 * 1000 // 1 hour
export const PRODUCT_CACHE_MAX_ENTRIES = 500

interface Entry<V> {
  value: V
  expiresAt: number
}

function clone<V>(value: V): V {
  // Callers may mutate the returned product (formatting/enrichment), so the
  // cached copy must never be handed out by reference.
  if (typeof structuredClone === 'function') return structuredClone(value)
  return JSON.parse(JSON.stringify(value)) as V
}

/** Bounded TTL cache with least-recently-used eviction. */
export class TtlCache<V> {
  private entries = new Map<string, Entry<V>>()

  constructor(
    private readonly ttlMs: number = PRODUCT_CACHE_TTL_MS,
    private readonly maxEntries: number = PRODUCT_CACHE_MAX_ENTRIES,
    private readonly now: () => number = Date.now,
  ) {}

  get(key: string): V | undefined {
    const entry = this.entries.get(key)
    if (!entry) return undefined
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(key)
      return undefined
    }
    // Refresh recency for LRU eviction.
    this.entries.delete(key)
    this.entries.set(key, entry)
    return clone(entry.value)
  }

  set(key: string, value: V): void {
    this.entries.delete(key)
    this.entries.set(key, { value: clone(value), expiresAt: this.now() + this.ttlMs })
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value
      if (oldest === undefined) break
      this.entries.delete(oldest)
    }
  }

  delete(key: string): void {
    this.entries.delete(key)
  }

  clear(): void {
    this.entries.clear()
  }

  get size(): number {
    return this.entries.size
  }
}
