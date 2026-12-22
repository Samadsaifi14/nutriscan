/**
 * Front-of-pack benchmark comparison (HealthOX future-scope).
 *
 * Traffic-light bands use the UK Food Standards Agency (FSA) front-of-pack
 * thresholds for foods, per 100 g. India/FSSAI has proposed front-of-pack
 * labelling (a health-star style rating in draft regulations) but does not
 * mandate UK-style traffic lights, and Nutri-Score is a separate European
 * algorithm. This panel is therefore a *benchmark comparison* to help users
 * see where the HealthOX score agrees or differs — it is NOT an official
 * FSSAI, FSA or Nutri-Score rating, and the UI must say so.
 *
 * UK FSA thresholds (food, per 100 g):
 *   fat            green ≤3 g    amber ≤17.5 g   red >17.5 g
 *   saturated fat  green ≤1.5 g  amber ≤5 g      red >5 g
 *   total sugars   green ≤5 g    amber ≤22.5 g   red >22.5 g
 *   salt           green ≤0.3 g  amber ≤1.5 g    red >1.5 g
 * Salt is derived from label sodium: salt (g) ≈ sodium (mg) × 2.5 / 1000,
 * so the salt bands correspond to sodium ≤120 mg / ≤600 mg / >600 mg.
 * Drink thresholds differ in the FSA scheme; values here are the food basis
 * and the UI labels them "per 100 g/ml (food basis)".
 */
import type { Per100Nutrition } from './household-servings'

export type TrafficBand = 'green' | 'amber' | 'red' | 'unknown'

export interface TrafficLightItem {
  nutrient: 'sugar' | 'sodium' | 'saturated_fat' | 'fat'
  label: string
  /** Display value per 100 g/ml, or null when the label does not declare it. */
  value: number | null
  unit: string
  band: TrafficBand
  /** Human-readable band edges, e.g. "green ≤5 g · red >22.5 g per 100 g". */
  thresholds: string
}

const RULES: Array<{
  nutrient: TrafficLightItem['nutrient']
  label: string
  unit: string
  greenMax: number
  amberMax: number
  thresholds: string
  read: (n: Per100Nutrition) => number | null | undefined
}> = [
  { nutrient: 'sugar', label: 'Sugar', unit: 'g', greenMax: 5, amberMax: 22.5, thresholds: 'green ≤5 g · amber ≤22.5 g · red >22.5 g per 100 g', read: (n) => n.sugar },
  { nutrient: 'sodium', label: 'Sodium (as salt)', unit: 'mg', greenMax: 120, amberMax: 600, thresholds: 'green ≤120 mg · amber ≤600 mg · red >600 mg sodium per 100 g (≈0.3/1.5 g salt)', read: (n) => n.sodium },
  { nutrient: 'saturated_fat', label: 'Saturated fat', unit: 'g', greenMax: 1.5, amberMax: 5, thresholds: 'green ≤1.5 g · amber ≤5 g · red >5 g per 100 g', read: (n) => n.saturated_fat },
  { nutrient: 'fat', label: 'Total fat', unit: 'g', greenMax: 3, amberMax: 17.5, thresholds: 'green ≤3 g · amber ≤17.5 g · red >17.5 g per 100 g', read: (n) => n.fat },
]

export function trafficBand(value: number | null | undefined, greenMax: number, amberMax: number): TrafficBand {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 'unknown'
  if (value <= greenMax) return 'green'
  if (value <= amberMax) return 'amber'
  return 'red'
}

export function frontOfPackBenchmark(nutrition: Per100Nutrition): TrafficLightItem[] {
  return RULES.map((rule) => {
    const raw = rule.read(nutrition)
    const value = typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 ? raw : null
    return {
      nutrient: rule.nutrient,
      label: rule.label,
      value,
      unit: rule.unit,
      band: trafficBand(value, rule.greenMax, rule.amberMax),
      thresholds: rule.thresholds,
    }
  })
}

/**
 * One-line agreement summary between the HealthOX 0–10 score and the
 * traffic-light benchmark. Deliberately descriptive, not a validation claim:
 * agreement with a benchmark is not expert/nutritionist validation.
 */
export function benchmarkAgreement(healthScore: number | null | undefined, items: TrafficLightItem[]): string {
  const known = items.filter((i) => i.band !== 'unknown')
  if (!known.length || typeof healthScore !== 'number' || !Number.isFinite(healthScore)) {
    return 'Not enough declared nutrition to compare the HealthOX score with the traffic-light benchmark.'
  }
  const reds = known.filter((i) => i.band === 'red').length
  const greens = known.filter((i) => i.band === 'green').length
  if (healthScore < 4 && reds > 0) return `Broadly agrees: HealthOX scores this ${healthScore}/10 and the benchmark flags ${reds} red nutrient${reds === 1 ? '' : 's'}.`
  if (healthScore >= 7 && reds === 0) return `Broadly agrees: HealthOX scores this ${healthScore}/10 with no red benchmark nutrients (${greens} green).`
  if (healthScore >= 7 && reds > 0) return `Worth a second look: HealthOX scores this ${healthScore}/10, yet the benchmark flags ${reds} red nutrient${reds === 1 ? '' : 's'} — check the portion you actually eat.`
  if (healthScore < 4 && reds === 0) return `Differs: HealthOX scores this ${healthScore}/10 mainly for ingredients/processing, while sugar, sodium and fats are not in the red band.`
  return `Mixed picture: HealthOX ${healthScore}/10 against ${reds} red, ${known.filter((i) => i.band === 'amber').length} amber and ${greens} green benchmark nutrients.`
}
