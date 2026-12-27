// Polyglot persistence — cache layer (Redis role).
//
// Redis is the right tool for ephemeral, TTL'd, shared key/value data:
// barcode -> product lookups and search-result pages, identical for every
// user. NutriScan runs on free tiers, so this layer is an abstraction with
// two providers:
//
//   1. Upstash Redis over its REST API, used only when
//      UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN are set
//      (Vercel KV's KV_REST_API_URL / KV_REST_API_TOKEN are accepted too,
//      since Vercel KV is Upstash-backed). No SDK dependency: plain fetch.
//   2. In-process TTL cache (the previous behaviour) otherwise — correct on
//      a warm serverless instance, empty on a cold one, zero cost, zero
//      setup. This is the default until Samad provisions a free Upstash
//      database and sets the env vars.
//
// Every provider failure degrades to a cache miss / no-op, never an error:
// the cache is an optimisation, Postgres + Open Food Facts stay the truth.
//
// Guardrail: only public product/search data may be cached. Keys must use
// an allowlisted namespace (barcode:, search:) so personal data (profiles,
// history, favorites, sessions) can never be written here by accident.

import { TtlCache } from './product-cache'

export type CacheProvider = 'upstash-redis' | 'in-process'

export interface CacheStore {
  readonly provider: CacheProvider
  get<T>(key: string): Promise<T | undefined>
  set<T>(key: string, value: T, ttlMs: number): Promise<void>
  delete(key: string): Promise<void>
  /** Provider health for diagnostics; never throws. */
  health(): Promise<{ provider: CacheProvider; ok: boolean; detail: string }>
}

export const CACHE_KEY_NAMESPACES = ['barcode:', 'search:'] as const

export function assertCacheableKey(key: string): void {
  if (!CACHE_KEY_NAMESPACES.some((ns) => key.startsWith(ns))) {
    throw new Error(
      `Refusing to cache key "${key}": only public product/search data ` +
        `(${CACHE_KEY_NAMESPACES.join(', ')}) may enter the shared cache. ` +
        'Personal data belongs in Postgres behind RLS, never in Redis.',
    )
  }
}

// ── In-process provider (default, free, no setup) ────────────────────────────

export class MemoryCacheStore implements CacheStore {
  readonly provider = 'in-process' as const
  // One TtlCache per TTL bucket would complicate eviction; entries carry
  // their own expiry wrapper instead and the underlying cache uses the
  // longest TTL we ever set (1h barcode). Shorter-TTL entries expire via
  // the wrapper check on read.
  private inner = new TtlCache<{ value: unknown; expiresAt: number }>(60 * 60 * 1000, 1000)

  constructor(private readonly now: () => number = Date.now) {}

  async get<T>(key: string): Promise<T | undefined> {
    assertCacheableKey(key)
    const entry = this.inner.get(key)
    if (!entry || entry.expiresAt <= this.now()) return undefined
    return entry.value as T
  }

  async set<T>(key: string, value: T, ttlMs: number): Promise<void> {
    assertCacheableKey(key)
    this.inner.set(key, { value, expiresAt: this.now() + ttlMs })
  }

  async delete(key: string): Promise<void> {
    assertCacheableKey(key)
    this.inner.delete(key)
  }

  async health() {
    return { provider: this.provider, ok: true, detail: 'in-process TTL cache (per-instance)' }
  }
}

// ── Upstash Redis REST provider (optional, free tier) ────────────────────────

type FetchFn = typeof fetch

export class UpstashRedisCacheStore implements CacheStore {
  readonly provider = 'upstash-redis' as const

  constructor(
    private readonly url: string,
    private readonly token: string,
    private readonly fetchFn: FetchFn = fetch,
    private readonly timeoutMs = 1500,
  ) {}

  private async command(args: (string | number)[]): Promise<unknown> {
    const res = await this.fetchFn(this.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(this.timeoutMs),
    })
    if (!res.ok) throw new Error(`Upstash REST ${res.status}`)
    const body = (await res.json()) as { result?: unknown; error?: string }
    if (body.error) throw new Error(body.error)
    return body.result
  }

  async get<T>(key: string): Promise<T | undefined> {
    assertCacheableKey(key)
    try {
      const raw = await this.command(['GET', key])
      if (typeof raw !== 'string') return undefined
      return JSON.parse(raw) as T
    } catch {
      return undefined // cache miss, never an error
    }
  }

  async set<T>(key: string, value: T, ttlMs: number): Promise<void> {
    assertCacheableKey(key)
    try {
      // Redis SET with EX = TTL in seconds (the reel's cache/TTL role).
      await this.command(['SET', key, JSON.stringify(value), 'EX', Math.max(1, Math.ceil(ttlMs / 1000))])
    } catch {
      /* best-effort */
    }
  }

  async delete(key: string): Promise<void> {
    assertCacheableKey(key)
    try {
      await this.command(['DEL', key])
    } catch {
      /* best-effort */
    }
  }

  async health() {
    try {
      const pong = await this.command(['PING'])
      return { provider: this.provider, ok: pong === 'PONG', detail: 'Upstash Redis REST reachable' }
    } catch (e) {
      return { provider: this.provider, ok: false, detail: `Upstash unreachable: ${(e as Error).message}` }
    }
  }
}

// ── Provider selection ───────────────────────────────────────────────────────

let cached: CacheStore | null = null

export function getCacheStore(env: Record<string, string | undefined> = process.env): CacheStore {
  if (cached && env === process.env) return cached
  const url = env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL
  const token = env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN
  const store: CacheStore =
    url && token && /^https:\/\//.test(url)
      ? new UpstashRedisCacheStore(url.replace(/\/$/, ''), token)
      : new MemoryCacheStore()
  if (env === process.env) cached = store
  return store
}

/** Test hook: forget the memoised store so env changes take effect. */
export function resetCacheStoreForTests(): void {
  cached = null
}
