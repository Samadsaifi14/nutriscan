import { describe, it, expect } from 'vitest'
import { calculateBmi, calculateBmr, calculateTdee, computeHealthMetrics } from '@/lib/health-metrics'
import { buildWeeklyReportHtml, summariseWeek, SAMPLE_WEEKLY_REPORT } from '@/lib/weekly-report'

describe('BMI/BMR (Mifflin-St Jeor)', () => {
  it('BMI 70kg 175cm = 22.9', () => expect(calculateBmi(70, 175)).toBe(22.9))
  it('BMR male 70/175/25 = 1674', () => expect(calculateBmr(70, 175, 25, 'male')).toBe(1674))
  it('BMR female 60/165/25 = 1345', () => expect(calculateBmr(60, 165, 25, 'female')).toBe(1345))
  it('TDEE moderate', () => expect(calculateTdee(1674, 'moderate')).toBe(2595))
  it('rejects zero height', () => expect(() => calculateBmi(70, 0)).toThrow())
  it('full metrics with goal clamp', () => {
    const m = computeHealthMetrics({ weight_kg: 70, height_cm: 175, age: 25, gender: 'male', activity_level: 'moderate', weight_goal: 'lose' })
    expect(m.daily_calorie_goal).toBe(2095); expect(m.formula).toContain('Mifflin')
  })
})
describe('Weekly report', () => {
  it('summarises logs', () => {
    const s = summariseWeek([{ calories: 700, protein_g: 30, carbs_g: 80, fat_g: 20, logged_at: '2026-12-21T10:00:00Z' },
      { calories: 700, protein_g: 30, carbs_g: 80, fat_g: 20, logged_at: '2026-12-22T10:00:00Z' }])
    expect(s.totalCalories).toBe(1400); expect(s.daysLogged).toBe(2); expect(s.avgDaily).toBe(200)
  })
  it('renders sample with BMI/BMR, escapes names, labels sample', () => {
    const html = buildWeeklyReportHtml({ ...SAMPLE_WEEKLY_REPORT, firstName: '<b>x</b>' })
    expect(html).toContain('BMI'); expect(html).toContain('sample with example numbers')
    expect(html).not.toContain('<b>x</b>'); expect(html).toContain('Unsubscribe')
  })
})
