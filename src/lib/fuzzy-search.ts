// Polyglot persistence — fuzzy search (Elasticsearch role), honestly.
//
// Elasticsearch earns its place for typo-tolerant full-text search over a
// large corpus. NutriScan's corpus is the Supabase `products` cache plus
// Open Food Facts, so the right-sized equivalent is Postgres itself:
// pg_trgm trigram similarity + full-text search (migration 027 exposes
// search_products_fuzzy()), which is free and already provisioned. A
// separate Elasticsearch/OpenSearch cluster would be paid infrastructure
// for show at this scale. See docs/DATABASE_ARCHITECTURE.md.
//
// This module is the code-side half: trigram similarity in TypeScript,
// mirroring pg_trgm, used to (a) re-rank merged local + Open Food Facts
// results so typo'd queries still surface the intended product first, and
// (b) keep search typo-tolerant before migration 027 has run.

/** pg_trgm-style trigrams: two leading spaces, one trailing, lowercased. */
export function trigrams(text: string): Set<string> {
  const padded = `  ${text.toLowerCase().trim()} `
  const grams = new Set<string>()
  for (let i = 0; i + 3 <= padded.length; i++) grams.add(padded.slice(i, i + 3))
  return grams
}

/** Jaccard similarity over trigram sets — same definition as pg_trgm similarity(). */
export function trigramSimilarity(a: string, b: string): number {
  const ga = trigrams(a)
  const gb = trigrams(b)
  if (ga.size === 0 || gb.size === 0) return 0
  let shared = 0
  for (const g of ga) if (gb.has(g)) shared++
  return shared / (ga.size + gb.size - shared)
}

/**
 * Best similarity of the query against a product's name or brand, also
 * checking each word of the name so "nutela" matches "Nutella Hazelnut
 * Spread" strongly instead of being diluted by the extra words.
 */
export function productMatchScore(query: string, name: string, brand?: string | null): number {
  const q = query.toLowerCase().trim()
  if (!q) return 0
  const candidates = [name, brand || '', ...name.split(/\s+/)]
  let best = 0
  for (const c of candidates) {
    if (!c) continue
    const lower = c.toLowerCase()
    if (lower === q) return 1
    if (lower.startsWith(q)) best = Math.max(best, 0.9)
    else if (lower.includes(q)) best = Math.max(best, 0.8)
    best = Math.max(best, trigramSimilarity(q, lower))
  }
  return best
}

/** Stable re-rank: match score desc, original order preserved on ties. */
export function rankByFuzzyMatch<T extends { name: string; brand?: string | null }>(
  query: string,
  items: T[],
): T[] {
  return items
    .map((item, index) => ({ item, index, score: productMatchScore(query, item.name, item.brand) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((r) => r.item)
}
