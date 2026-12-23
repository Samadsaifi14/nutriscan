import { describe, expect, it } from 'vitest'
import { TtlCache } from '@/lib/product-cache'
import { groupBy, uniqueValues } from '@/lib/query-helpers'

describe('TtlCache (public product data only)', () => {
  it('returns a value before the TTL and misses after it', () => {
    let now = 1_000
    const cache = new TtlCache<{ name: string }>(60_000, 10, () => now)
    cache.set('3017620422003', { name: 'Nutella' })
    expect(cache.get('3017620422003')).toEqual({ name: 'Nutella' })
    now += 60_001
    expect(cache.get('3017620422003')).toBeUndefined()
    expect(cache.size).toBe(0)
  })

  it('never hands out the cached object by reference', () => {
    const cache = new TtlCache<{ name: string }>(60_000, 10)
    const product = { name: 'Nutella' }
    cache.set('x', product)
    product.name = 'Mutated after set'
    const first = cache.get('x')!
    expect(first.name).toBe('Nutella')
    first.name = 'Mutated after get'
    expect(cache.get('x')!.name).toBe('Nutella')
  })

  it('evicts the least-recently-used entry past the size cap', () => {
    const cache = new TtlCache<number>(60_000, 2)
    cache.set('a', 1)
    cache.set('b', 2)
    expect(cache.get('a')).toBe(1) // a is now most-recently used
    cache.set('c', 3)
    expect(cache.get('b')).toBeUndefined()
    expect(cache.get('a')).toBe(1)
    expect(cache.get('c')).toBe(3)
  })

  it('delete invalidates a single barcode (correction/enrichment path)', () => {
    const cache = new TtlCache<number>(60_000, 10)
    cache.set('890123', 1)
    cache.delete('890123')
    expect(cache.get('890123')).toBeUndefined()
  })
})

describe('batched-query helpers', () => {
  it('uniqueValues de-duplicates barcodes and drops empties', () => {
    expect(uniqueValues(['111', '222', '111', null, undefined, '', '333']))
      .toEqual(['111', '222', '333'])
    expect(uniqueValues([])).toEqual([])
  })

  it('groupBy groups rows per user preserving order (cron batching)', () => {
    const rows = [
      { user_id: 'u1', calories: 100 },
      { user_id: 'u2', calories: 200 },
      { user_id: 'u1', calories: 300 },
    ]
    const grouped = groupBy(rows, (r) => r.user_id)
    expect(grouped.get('u1')!.map((r) => r.calories)).toEqual([100, 300])
    expect(grouped.get('u2')!.map((r) => r.calories)).toEqual([200])
    expect(grouped.get('nobody')).toBeUndefined()
  })
})
