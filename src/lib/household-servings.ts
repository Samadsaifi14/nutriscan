/**
 * Household serving presets (HealthOX future-scope: katori / teaspoon UX).
 *
 * Converts per-100 g/ml label nutrition into the amount in a familiar Indian
 * household measure. Gram equivalents are approximations: 1 ml ≈ 1 g only for
 * water-like foods, and a katori/handful varies by home and food density, so
 * the UI must label these as estimates, never as weighed amounts.
 */
export interface HouseholdPreset {
  id: string
  label: string
  /** Approximate grams (or ml-equivalent) in one measure. */
  grams: number
  hint: string
}

export const HOUSEHOLD_PRESETS: HouseholdPreset[] = [
  { id: 'teaspoon', label: '1 teaspoon', grams: 5, hint: '≈5 g — sugar, salt, oil, spreads' },
  { id: 'tablespoon', label: '1 tablespoon', grams: 15, hint: '≈15 g — 3 teaspoons' },
  { id: 'handful', label: '1 handful', grams: 30, hint: '≈30 g — nuts, namkeen, dry snacks' },
  { id: 'small-katori', label: '1 small katori', grams: 100, hint: '≈100 g/ml — small bowl' },
  { id: 'katori', label: '1 katori', grams: 150, hint: '≈150 g/ml — standard Indian bowl' },
  { id: 'glass', label: '1 glass', grams: 200, hint: '≈200 ml — drinks, milk, juice' },
  { id: 'cup', label: '1 cup', grams: 240, hint: '≈240 ml — measuring cup' },
]

export interface Per100Nutrition {
  calories?: number | null
  protein?: number | null
  carbs?: number | null
  fat?: number | null
  saturated_fat?: number | null
  sugar?: number | null
  sodium?: number | null // mg per 100 g/ml
  fiber?: number | null
}

export interface PortionNutrition {
  preset: HouseholdPreset
  grams: number
  calories: number | null
  sugar: number | null
  sodium: number | null // mg in the portion
  saturatedFat: number | null
  protein: number | null
  fiber: number | null
}

function scale(value: number | null | undefined, grams: number, digits: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null
  const factor = 10 ** digits
  return Math.round(((value * grams) / 100) * factor) / factor
}

/** Nutrition in one household measure, scaled from per-100 g/ml label values. */
export function portionNutrition(nutrition: Per100Nutrition, preset: HouseholdPreset): PortionNutrition {
  return {
    preset,
    grams: preset.grams,
    calories: scale(nutrition.calories, preset.grams, 0),
    sugar: scale(nutrition.sugar, preset.grams, 1),
    sodium: scale(nutrition.sodium, preset.grams, 0),
    saturatedFat: scale(nutrition.saturated_fat, preset.grams, 1),
    protein: scale(nutrition.protein, preset.grams, 1),
    fiber: scale(nutrition.fiber, preset.grams, 1),
  }
}

export function presetById(id: string): HouseholdPreset {
  return HOUSEHOLD_PRESETS.find((p) => p.id === id) ?? HOUSEHOLD_PRESETS[4]! // katori
}

/** Plain-language portion sentence, e.g. "1 katori (≈150 g) has about 210 kcal, 12 g sugar and 450 mg sodium." */
export function describePortion(portion: PortionNutrition): string {
  const parts: string[] = []
  if (portion.calories != null) parts.push(`${portion.calories} kcal`)
  if (portion.sugar != null) parts.push(`${portion.sugar} g sugar`)
  if (portion.sodium != null) parts.push(`${portion.sodium} mg sodium`)
  if (!parts.length) return `${portion.preset.label} (≈${portion.grams} g) — label nutrition is incomplete, so a portion estimate is not shown.`
  return `${portion.preset.label} (≈${portion.grams} g) has about ${parts.join(', ')}. Household measures are estimates; weigh the food for an exact amount.`
}
