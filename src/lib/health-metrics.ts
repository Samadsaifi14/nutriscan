// BMI / BMR / TDEE estimates. These are population-formula estimates,
// not medical measurements or diagnosis.
export type Sex = 'male' | 'female' | 'other'
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active'
export type WeightGoal = 'lose' | 'maintain' | 'gain'

export const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725, very_active: 1.9,
}

export function calculateBmi(weightKg: number, heightCm: number): number {
  if (!(weightKg > 0) || !(heightCm > 0)) throw new Error('Weight and height must be greater than 0')
  const m = heightCm / 100
  return Math.round((weightKg / (m * m)) * 10) / 10
}

export function bmiCategory(bmi: number): string {
  if (bmi < 18.5) return 'Below the usual range'
  if (bmi < 25) return 'Within the usual range'
  if (bmi < 30) return 'Above the usual range'
  return 'Well above the usual range'
}

/** Mifflin-St Jeor: men 10W+6.25H-5A+5; women 10W+6.25H-5A-161.
 *  For 'other'/unspecified we use the midpoint (-78) and label it an estimate. */
export function calculateBmr(weightKg: number, heightCm: number, age: number, sex: Sex): number {
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age
  const offset = sex === 'male' ? 5 : sex === 'female' ? -161 : -78
  return Math.round(base + offset)
}

export function calculateTdee(bmr: number, activity: ActivityLevel): number {
  return Math.round(bmr * (ACTIVITY_MULTIPLIERS[activity] ?? 1.55))
}

export function dailyCalorieGoal(tdee: number, goal: WeightGoal): number {
  const adjusted = goal === 'lose' ? tdee - 500 : goal === 'gain' ? tdee + 300 : tdee
  return Math.max(1200, Math.min(4000, adjusted))
}

export function computeHealthMetrics(input: {
  weight_kg: number; height_cm: number; age: number; gender: Sex
  activity_level: ActivityLevel; weight_goal: WeightGoal
}) {
  const bmi = calculateBmi(input.weight_kg, input.height_cm)
  const bmr = calculateBmr(input.weight_kg, input.height_cm, input.age, input.gender)
  const tdee = calculateTdee(bmr, input.activity_level)
  return {
    bmi, bmi_category: bmiCategory(bmi), bmr, tdee,
    daily_calorie_goal: dailyCalorieGoal(tdee, input.weight_goal),
    formula: 'BMI = weight(kg) / height(m)^2 · BMR by Mifflin-St Jeor · TDEE = BMR × activity multiplier. Estimates only, not medical advice.',
  }
}
