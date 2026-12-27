// Polyglot persistence — vector similarity (vector-DB role), honestly.
//
// A vector database earns its place for nearest-neighbour similarity. For
// NutriScan the honest version is NOT learned AI embeddings (there is no
// trained model and we do not claim one): each product gets a deterministic
// nutrient-profile vector computed from its per-100g label values, and
// "healthier alternatives" are ranked by cosine similarity of that vector
// combined with the deterministic health score. Same input, same vector,
// fully explainable feature by feature.
//
// Storage: migration 027 adds a pgvector-ready column
// (products.nutrient_embedding vector(8)) when the extension is available,
// plus a plain REAL[] fallback column that works everywhere. The app
// computes vectors in code either way, so nothing depends on pgvector
// being enabled; at NutriScan's catalogue size an in-code cosine over the
// candidate set is exact, while a dedicated vector DB (Pinecone/Qdrant)
// would be paid infrastructure for show. See docs/DATABASE_ARCHITECTURE.md.

export interface NutrientProfile {
  calories?: number
  protein?: number
  carbs?: number
  fat?: number
  saturated_fat?: number
  sugar?: number
  sodium?: number // mg per 100g
  fiber?: number
}

/** Feature order is part of the stored-vector contract; never reorder. */
export const NUTRIENT_VECTOR_FEATURES = [
  'calories', 'protein', 'carbs', 'fat', 'saturated_fat', 'sugar', 'sodium', 'fiber',
] as const

// Per-feature scale (typical upper range per 100g) so no single feature
// dominates the cosine: calories in hundreds and sodium in thousands would
// otherwise swamp protein/fiber in single digits.
const FEATURE_SCALE: Record<(typeof NUTRIENT_VECTOR_FEATURES)[number], number> = {
  calories: 900,
  protein: 40,
  carbs: 100,
  fat: 100,
  saturated_fat: 60,
  sugar: 100,
  sodium: 3000,
  fiber: 30,
}

/**
 * Deterministic nutrient-profile vector: each feature is scale-normalised
 * then log-compressed (log1p(10 * value/scale)), so multiplicative
 * differences matter and no feature dominates by unit size. A plain
 * linear squash was tested and rejected: it rated cola more similar to
 * Nutella than peanut butter, because both are sugar/carb-led; the log
 * form correctly ranks spread-vs-spread higher (covered by tests).
 * Missing label values become 0 and are reported via `knownFeatures` so
 * callers can refuse to compare near-empty profiles.
 */
export function nutrientVector(profile: NutrientProfile): { vector: number[]; knownFeatures: number } {
  let known = 0
  const vector = NUTRIENT_VECTOR_FEATURES.map((f) => {
    const raw = profile[f]
    if (raw === undefined || raw === null || !Number.isFinite(raw) || raw < 0) return 0
    known++
    return Math.log1p(10 * (raw / FEATURE_SCALE[f]))
  })
  return { vector, knownFeatures: known }
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0
  let dot = 0
  let normA = 0
  let normB = 0
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!
    normA += a[i]! * a[i]!
    normB += b[i]! * b[i]!
  }
  if (normA === 0 || normB === 0) return 0
  return dot / (Math.sqrt(normA) * Math.sqrt(normB))
}

/** Minimum known label features before a similarity claim is meaningful. */
export const MIN_KNOWN_FEATURES = 3

export interface RankableAlternative {
  score: number // deterministic health score 0-10
  nutrition_per_100g: NutrientProfile
}

export interface RankedAlternative<T> {
  item: T
  /** Cosine similarity to the current product, or null when not computable. */
  similarity: number | null
  /** Combined ranking key actually used (higher is better). */
  rankScore: number
}

/**
 * Rank healthier alternatives: a like-for-like swap (similar nutrient
 * profile) that is also healthier beats an unrelated product that merely
 * scores high. rankScore = 0.5 * (score/10) + 0.5 * similarity. When
 * either profile is too sparse to compare, similarity is null and ranking
 * falls back to health score alone — labelled, never fabricated.
 */
export function rankAlternatives<T extends RankableAlternative>(
  current: NutrientProfile,
  candidates: T[],
): RankedAlternative<T>[] {
  const currentVec = nutrientVector(current)
  return candidates
    .map((item) => {
      const candVec = nutrientVector(item.nutrition_per_100g)
      const similarity =
        currentVec.knownFeatures >= MIN_KNOWN_FEATURES && candVec.knownFeatures >= MIN_KNOWN_FEATURES
          ? cosineSimilarity(currentVec.vector, candVec.vector)
          : null
      const rankScore =
        similarity === null ? item.score / 10 : 0.5 * (item.score / 10) + 0.5 * similarity
      return { item, similarity, rankScore }
    })
    .sort((a, b) => b.rankScore - a.rankScore || b.item.score - a.item.score)
}
