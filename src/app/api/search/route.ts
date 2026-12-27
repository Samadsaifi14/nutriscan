import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { estimateHealthScore, transformProductToCard } from '@/lib/frontend-transform'
import { escapeIlike } from '@/lib/utils'
import { enforceRateLimit } from '@/lib/api-auth'
import { getCacheStore } from '@/lib/cache-store'
import { rankByFuzzyMatch } from '@/lib/fuzzy-search'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const OFF_FIELDS = [
  'code', 'product_name', 'brands', 'image_front_small_url', 'image_front_url',
  'nutriments', 'ingredients_text', 'categories',
].join(',')

function numberOrUndefined(value: unknown): number | undefined {
  const number = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(number) && number >= 0 ? number : undefined
}

function transformOpenFoodFactsProduct(item: any) {
  const n = item?.nutriments || {}
  const sodiumGrams = numberOrUndefined(n.sodium_100g)
  const nutrition = {
    calories: numberOrUndefined(n['energy-kcal_100g']),
    protein: numberOrUndefined(n.proteins_100g),
    carbohydrates: numberOrUndefined(n.carbohydrates_100g),
    total_fat: numberOrUndefined(n.fat_100g),
    saturated_fat: numberOrUndefined(n['saturated-fat_100g']),
    sugar: numberOrUndefined(n.sugars_100g),
    sodium: sodiumGrams !== undefined ? sodiumGrams * 1000 : undefined,
    fiber: numberOrUndefined(n.fiber_100g),
  }
  const healthScore = estimateHealthScore(nutrition) ?? 5
  return transformProductToCard({
    barcode: String(item?.code || ''),
    name: item?.product_name || 'Unnamed product',
    brand: item?.brands || '',
    image_url: item?.image_front_small_url || item?.image_front_url || null,
    health_score: healthScore,
  })
}

export async function GET(req: NextRequest) {
  const rate = await enforceRateLimit('anonymous', 'search', req)
  if ('response' in rate) return rate.response

  const q = req.nextUrl.searchParams.get('q')?.trim()
  if (!q || q.length < 2) {
    return NextResponse.json({ success: false, error: 'Enter at least 2 characters.' }, { status: 400 })
  }
  if (q.length > 80) {
    return NextResponse.json({ success: false, error: 'Search is too long.' }, { status: 400 })
  }

  // Cache layer (Redis role): identical public search pages, 5-minute TTL.
  // Provider is Upstash Redis when configured, in-process otherwise, and
  // is reported in the response so the serving layer is never mislabelled.
  const cache = getCacheStore()
  const cacheKey = `search:${q.toLowerCase()}`
  const cachedPage = await cache.get<{ products: unknown[]; sources: unknown; partial: boolean }>(cacheKey)
  if (cachedPage) {
    return NextResponse.json(
      { success: true, ...cachedPage, cache: { provider: cache.provider, hit: true } },
      { headers: { 'Cache-Control': 'private, max-age=60, stale-while-revalidate=300' } },
    )
  }

  const safe = escapeIlike(q)
  const pattern = `%${safe}%`

  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), 8000)

  try {
    // Fuzzy search (Elasticsearch role, right-sized): Postgres pg_trgm +
    // full-text via search_products_fuzzy() once migration 027 has run —
    // typo-tolerant ("nutela" finds Nutella). Before 027 the RPC errors
    // and we fall back to the previous ILIKE substring search unchanged.
    const dbPromise = (async () => {
      const rpc = await supabaseAdmin
        .rpc('search_products_fuzzy', { query_text: q, max_results: 15 })
        .abortSignal(controller.signal)
      if (!rpc.error && Array.isArray(rpc.data)) return { data: rpc.data, fuzzy: true }
      const ilike = await supabaseAdmin
        .from('products')
        .select('barcode, name, brand, image_url, health_score')
        .or(`name.ilike.${pattern},brand.ilike.${pattern}`)
        .limit(15)
        .abortSignal(controller.signal)
      if (ilike.error) throw ilike.error
      return { data: ilike.data || [], fuzzy: false }
    })()

    const offUrl = new URL('https://world.openfoodfacts.org/cgi/search.pl')
    offUrl.searchParams.set('search_terms', q)
    offUrl.searchParams.set('search_simple', '1')
    offUrl.searchParams.set('action', 'process')
    offUrl.searchParams.set('json', '1')
    offUrl.searchParams.set('page_size', '15')
    offUrl.searchParams.set('fields', OFF_FIELDS)
    const offPromise = fetch(offUrl, {
      signal: controller.signal,
      headers: { 'User-Agent': 'NutriScan/1.0 (product research; contact via repository)' },
      next: { revalidate: 3600 },
    }).then(async (response) => {
      if (!response.ok) throw new Error(`Open Food Facts returned ${response.status}`)
      return response.json()
    })

    const [dbResult, offResult] = await Promise.allSettled([dbPromise, offPromise])
    const databaseProducts = dbResult.status === 'fulfilled'
      ? (dbResult.value.data || []).map((product: any) => transformProductToCard(product))
      : []
    const fuzzySearch = dbResult.status === 'fulfilled' ? dbResult.value.fuzzy : false
    const offProducts = offResult.status === 'fulfilled'
      ? (offResult.value.products || []).filter((product: any) => product?.code && product?.product_name).map(transformOpenFoodFactsProduct)
      : []

    const seen = new Set<string>()
    const deduped = [...databaseProducts, ...offProducts].filter((item) => {
      const barcode = item.product.barcode
      if (!barcode || seen.has(barcode)) return false
      seen.add(barcode)
      return true
    })
    // Typo-tolerant re-rank of the merged page (trigram similarity,
    // mirroring pg_trgm) so the intended product surfaces first even
    // when Open Food Facts returned it for a misspelled query.
    const products = rankByFuzzyMatch(
      q,
      deduped.map((item) => ({ ...item, name: item.product.name || '', brand: item.product.brand || null })),
    ).slice(0, 20).map(({ name: _name, brand: _brand, ...item }) => item)

    const page = {
      products,
      sources: {
        localDatabase: dbResult.status === 'fulfilled',
        openFoodFacts: offResult.status === 'fulfilled',
        fuzzySearch,
      },
      partial: dbResult.status === 'rejected' || offResult.status === 'rejected',
    }
    // Only cache complete pages; a partial page must not mask a recovered
    // source for the next five minutes.
    if (!page.partial) void cache.set(cacheKey, page, 5 * 60 * 1000)

    return NextResponse.json(
      { success: true, ...page, cache: { provider: cache.provider, hit: false } },
      { headers: { 'Cache-Control': 'private, max-age=60, stale-while-revalidate=300' } },
    )
  } catch (error) {
    console.error('Search failed:', error)
    return NextResponse.json({ success: false, error: 'Search is temporarily unavailable. Please try again.' }, { status: 503 })
  } finally {
    clearTimeout(timeoutId)
  }
}
