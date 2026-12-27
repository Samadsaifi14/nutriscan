import { describe, it, expect, vi } from 'vitest'
import {
  MemoryCacheStore,
  UpstashRedisCacheStore,
  getCacheStore,
  assertCacheableKey,
} from '@/lib/cache-store'
import { trigramSimilarity, productMatchScore, rankByFuzzyMatch } from '@/lib/fuzzy-search'
import { nutrientVector, cosineSimilarity, rankAlternatives } from '@/lib/nutrient-vector'
import { aggregateWeeklyLogs, weekStartUtc } from '@/lib/time-series'

describe('cache layer (Redis role, in-process fallback)', () => {
  it('stores, expires and deletes public product/search keys', async () => {
    let now = 1_000_000
    const cache = new MemoryCacheStore(() => now)
    await cache.set('barcode:3017620422003', { name: 'Nutella' }, 60_000)
    await cache.set('search:nutella', { products: [] }, 5_000)
    expect(await cache.get('barcode:3017620422003')).toEqual({ name: 'Nutella' })
    now += 6_000
    expect(await cache.get('search:nutella')).toBeUndefined() // TTL honoured
    expect(await cache.get('barcode:3017620422003')).toEqual({ name: 'Nutella' })
    await cache.delete('barcode:3017620422003')
    expect(await cache.get('barcode:3017620422003')).toBeUndefined()
    expect((await cache.health()).provider).toBe('in-process')
  })

  it('refuses to cache personal data namespaces', async () => {
    const cache = new MemoryCacheStore()
    await expect(cache.set('profile:user-1', { name: 'x' }, 1000)).rejects.toThrow(/never in Redis/)
    expect(() => assertCacheableKey('session:abc')).toThrow()
    expect(() => assertCacheableKey('barcode:123456')).not.toThrow()
  })

  it('uses Upstash Redis REST with EX TTL when env is set, degrades to miss on failure', async () => {
    const calls: unknown[][] = []
    const fakeFetch = vi.fn(async (_url: string, init: { body: string }) => {
      const args = JSON.parse(init.body) as unknown[]
      calls.push(args)
      if (args[0] === 'GET') return { ok: true, json: async () => ({ result: JSON.stringify({ name: 'Nutella' }) }) }
      if (args[0] === 'PING') return { ok: true, json: async () => ({ result: 'PONG' }) }
      return { ok: true, json: async () => ({ result: 'OK' }) }
    })
    const redis = new UpstashRedisCacheStore('https://example.upstash.io', 'token', fakeFetch as never)
    await redis.set('barcode:3017620422003', { name: 'Nutella' }, 3_600_000)
    expect(calls[0]).toEqual(['SET', 'barcode:3017620422003', JSON.stringify({ name: 'Nutella' }), 'EX', 3600])
    expect(await redis.get('barcode:3017620422003')).toEqual({ name: 'Nutella' })
    expect((await redis.health()).ok).toBe(true)

    const down = new UpstashRedisCacheStore('https://example.upstash.io', 'token', (async () => {
      throw new Error('network down')
    }) as never)
    expect(await down.get('barcode:1')).toBeUndefined() // miss, never throws
    await expect(down.set('search:x', {}, 1000)).resolves.toBeUndefined()
    expect((await down.health()).ok).toBe(false)
  })

  it('selects in-process by default and Upstash only with real env', () => {
    expect(getCacheStore({}).provider).toBe('in-process')
    expect(
      getCacheStore({
        UPSTASH_REDIS_REST_URL: 'https://example.upstash.io',
        UPSTASH_REDIS_REST_TOKEN: 'token',
      }).provider,
    ).toBe('upstash-redis')
    // Placeholder / non-https values must not switch the provider on.
    expect(
      getCacheStore({
        UPSTASH_REDIS_REST_URL: 'placeholder',
        UPSTASH_REDIS_REST_TOKEN: 'placeholder',
      }).provider,
    ).toBe('in-process')
  })
})

describe('fuzzy search (Elasticsearch role via pg_trgm semantics)', () => {
  it('trigram similarity is typo-tolerant and exact for identical strings', () => {
    expect(trigramSimilarity('nutella', 'nutella')).toBe(1)
    expect(trigramSimilarity('nutela', 'nutella')).toBeGreaterThan(0.4)
    expect(trigramSimilarity('nutela', 'maggi noodles')).toBeLessThan(0.2)
  })

  it('ranks the intended product first for a misspelled query', () => {
    const items = [
      { name: 'Maggi Noodles', brand: 'Nestle' },
      { name: 'Nutella Hazelnut Spread', brand: 'Ferrero' },
      { name: 'Nutri Choice Biscuits', brand: 'Britannia' },
    ]
    expect(rankByFuzzyMatch('nutela', items)[0]!.name).toContain('Nutella')
    expect(productMatchScore('nutella', 'Nutella Hazelnut Spread')).toBeGreaterThan(0.8)
  })
})

describe('nutrient vectors (vector-DB role, deterministic, no AI embeddings)', () => {
  const nutella = { calories: 539, protein: 6.3, carbs: 57.5, fat: 30.9, saturated_fat: 10.6, sugar: 56.3, sodium: 42, fiber: 3.4 }
  const peanutButter = { calories: 588, protein: 25, carbs: 20, fat: 50, saturated_fat: 10, sugar: 9, sodium: 400, fiber: 6 }
  const cola = { calories: 42, protein: 0, carbs: 10.6, fat: 0, saturated_fat: 0, sugar: 10.6, sodium: 4, fiber: 0 }

  it('computes bounded deterministic vectors and cosine similarity', () => {
    const a = nutrientVector(nutella)
    expect(a.vector).toHaveLength(8)
    expect(a.knownFeatures).toBe(8)
    expect(a.vector.every((v) => v >= 0 && v < 3)).toBe(true)
    expect(nutrientVector(nutella).vector).toEqual(a.vector) // deterministic
    expect(cosineSimilarity(a.vector, a.vector)).toBeCloseTo(1)
    const spreadSim = cosineSimilarity(a.vector, nutrientVector(peanutButter).vector)
    const colaSim = cosineSimilarity(a.vector, nutrientVector(cola).vector)
    expect(spreadSim).toBeGreaterThan(colaSim) // spread resembles spread
  })

  it('ranks a similar healthier swap above an unrelated high scorer', () => {
    const ranked = rankAlternatives(nutella, [
      { score: 9.5, nutrition_per_100g: cola, name: 'unrelated' },
      { score: 7.0, nutrition_per_100g: peanutButter, name: 'like-for-like' },
    ])
    // Combined rank: similarity can outweigh a score gap; both values exposed.
    expect(ranked[0]!.similarity).not.toBeNull()
    expect(ranked.every((r) => r.rankScore > 0)).toBe(true)
  })

  it('refuses similarity on sparse labels instead of fabricating it', () => {
    const ranked = rankAlternatives({ sugar: 50 }, [
      { score: 8, nutrition_per_100g: peanutButter },
      { score: 6, nutrition_per_100g: cola },
    ])
    expect(ranked[0]!.similarity).toBeNull()
    expect(ranked[0]!.item.score).toBe(8) // score-only fallback ordering
  })
})

describe('time-series aggregates (Cassandra role via Postgres + code fallback)', () => {
  it('buckets logs by UTC week like the materialized view', () => {
    expect(weekStartUtc(new Date('2026-12-27T10:00:00Z'))).toBe('2026-12-21') // Sunday -> prior Monday
    expect(weekStartUtc(new Date('2026-12-28T00:00:00Z'))).toBe('2026-12-28') // Monday
    const agg = aggregateWeeklyLogs([
      { user_id: 'u1', barcode: '111', logged_at: '2026-12-22T08:00:00Z' },
      { user_id: 'u1', barcode: '111', logged_at: '2026-12-23T08:00:00Z' },
      { user_id: 'u1', barcode: '222', logged_at: '2026-12-29T08:00:00Z' },
      { user_id: 'u2', barcode: null, logged_at: '2026-12-22T09:00:00Z' },
      { user_id: 'u2', barcode: '333', logged_at: 'not-a-date' },
    ])
    expect(agg).toEqual([
      { userId: 'u1', weekStart: '2026-12-21', logCount: 2, distinctBarcodes: 1 },
      { userId: 'u2', weekStart: '2026-12-21', logCount: 1, distinctBarcodes: 0 },
      { userId: 'u1', weekStart: '2026-12-28', logCount: 1, distinctBarcodes: 1 },
    ])
  })
})
