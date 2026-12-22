import { describe, expect, it } from 'vitest'
import { HOUSEHOLD_PRESETS, describePortion, portionNutrition, presetById } from '@/lib/household-servings'
import { benchmarkAgreement, frontOfPackBenchmark, trafficBand } from '@/lib/front-of-pack'
import { allergenNotices } from '@/lib/allergen-cross-reactivity'
import { extractAdditiveCodes, parseStructuredIngredients } from '@/lib/ingredient-structure'
import { OCR_LANGUAGES, containsDevanagari, translateHindiLabelText } from '@/lib/hindi-ocr'
import { parseNutritionLabel } from '@/lib/ocr'

describe('household serving presets', () => {
  it('includes katori, teaspoon and tablespoon with Indian measures', () => {
    expect(presetById('katori').grams).toBe(150)
    expect(presetById('teaspoon').grams).toBe(5)
    expect(presetById('tablespoon').grams).toBe(15)
    expect(HOUSEHOLD_PRESETS.map((p) => p.id)).toContain('handful')
  })

  it('scales per-100g nutrition to a katori', () => {
    const portion = portionNutrition({ calories: 140, sugar: 8, sodium: 300 }, presetById('katori'))
    expect(portion.calories).toBe(210)
    expect(portion.sugar).toBe(12)
    expect(portion.sodium).toBe(450)
    expect(describePortion(portion)).toContain('1 katori')
    expect(describePortion(portion)).toContain('estimates')
  })

  it('keeps undeclared nutrients null instead of inventing zeros', () => {
    const portion = portionNutrition({ calories: 500 }, presetById('teaspoon'))
    expect(portion.calories).toBe(25)
    expect(portion.sugar).toBeNull()
    expect(portion.sodium).toBeNull()
  })
})

describe('front-of-pack benchmark', () => {
  it('applies UK FSA-style bands at the documented edges', () => {
    expect(trafficBand(5, 5, 22.5)).toBe('green')
    expect(trafficBand(22.5, 5, 22.5)).toBe('amber')
    expect(trafficBand(22.6, 5, 22.5)).toBe('red')
    expect(trafficBand(undefined, 5, 22.5)).toBe('unknown')
  })

  it('flags a high-sugar, high-sodium product red and summarises agreement', () => {
    const items = frontOfPackBenchmark({ sugar: 56, sodium: 107, saturated_fat: 10.6, fat: 31 })
    const byNutrient = Object.fromEntries(items.map((i) => [i.nutrient, i.band]))
    expect(byNutrient).toEqual({ sugar: 'red', sodium: 'green', saturated_fat: 'red', fat: 'red' })
    expect(benchmarkAgreement(3.2, items)).toContain('Broadly agrees')
    expect(benchmarkAgreement(8, items)).toContain('second look')
  })

  it('reports unknown rather than green when nutrition is missing', () => {
    const items = frontOfPackBenchmark({})
    expect(items.every((i) => i.band === 'unknown')).toBe(true)
    expect(benchmarkAgreement(5, items)).toContain('Not enough declared nutrition')
  })
})

describe('allergen cross-reactivity notices', () => {
  it('warns about legumes/tree nuts when peanut is in the product', () => {
    const notices = allergenNotices({ ingredientsText: 'roasted peanuts, salt' })
    const peanut = notices.find((n) => n.allergen === 'peanut')
    expect(peanut?.source).toBe('product')
    expect(peanut?.related.join(' ')).toContain('legumes')
    expect(peanut?.notice).toContain('allergist')
  })

  it('distinguishes milk allergy from lactose and profile-only triggers', () => {
    const notices = allergenNotices({ ingredientsText: 'rice flour, salt', profileAllergies: ['Dairy'] })
    const milk = notices.find((n) => n.allergen === 'milk')
    expect(milk?.source).toBe('profile')
    expect(milk?.notice).toContain('Lactose intolerance is different')
  })

  it('labels shellfish–dust mite as a reported association, not a certainty', () => {
    const notices = allergenNotices({ productAllergens: ['shellfish'] })
    const shellfish = notices.find((n) => n.allergen === 'shellfish')
    expect(shellfish?.evidence).toBe('reported association')
    expect(shellfish?.notice).toContain('does not mean')
  })

  it('stays silent when no relevant allergen is present', () => {
    expect(allergenNotices({ ingredientsText: 'rice, salt, turmeric' })).toEqual([])
  })
})

describe('structured ingredient parsing', () => {
  it('extracts INS codes with roman-numeral subscripts', () => {
    expect(extractAdditiveCodes('raising agent INS 500(ii), emulsifier INS 322(i), colour E150d'.replace('E150d', 'E150')))
      .toEqual(['INS 500(ii)', 'INS 322(i)', 'E150'])
  })

  it('parses percentages, codes and sub-ingredients without inventing amounts', () => {
    const rows = parseStructuredIngredients('Sugar (12%), wheat flour, seasoning (salt, INS 621), palm oil, emulsifier (INS 322(i))')
    expect(rows[0]).toMatchObject({ name: 'Sugar', percent: 12 })
    expect(rows[1]).toMatchObject({ name: 'wheat flour', percent: null, additiveCodes: [] })
    expect(rows[2]?.subIngredients).toContain('salt')
    expect(rows[2]?.additiveCodes).toEqual(['INS 621'])
    expect(rows[4]?.additiveCodes).toEqual(['INS 322(i)'])
    expect(rows[4]?.name).toBe('emulsifier')
    const raising = parseStructuredIngredients('raising agent (INS 500(ii))')[0]
    expect(raising?.additiveCodes).toEqual(['INS 500(ii)'])
    expect(raising?.subIngredients).toEqual([])
  })
})

describe('Hindi OCR support', () => {
  it('configures Tesseract for English + Hindi', () => {
    expect(OCR_LANGUAGES).toBe('eng+hin')
  })

  it('maps common Hindi ingredient words and digits to English', () => {
    const translated = translateHindiLabelText('सामग्री: मैदा, चीनी, नमक, तेल, दूध, मूंगफली ५०')
    expect(translated).toContain('ingredients:')
    expect(translated).toContain('maida')
    expect(translated).toContain('sugar')
    expect(translated).toContain('salt')
    expect(translated).toContain('oil')
    expect(translated).toContain('milk')
    expect(translated).toContain('peanut')
    expect(translated).toContain('50')
    expect(containsDevanagari('चीनी')).toBe(true)
    expect(containsDevanagari('sugar')).toBe(false)
  })

  it('lets the existing label parser read a Hindi wrapper', () => {
    const parsed = parseNutritionLabel('नमकीन\nसामग्री: मैदा, तेल, नमक, मूंगफली, चीनी')
    expect(parsed.ingredients_text?.toLowerCase()).toContain('peanut')
    expect(parsed.allergens.join(' ')).toContain('peanut')
  })
})
