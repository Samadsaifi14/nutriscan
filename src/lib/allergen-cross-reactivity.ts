/**
 * Allergen cross-reactivity notices (HealthOX future-scope).
 *
 * Conservative, general-information notices shown when a relevant allergen is
 * declared on the product or saved in the user's profile. These are NOT
 * medical advice and never state that a related food is safe or unsafe for a
 * specific person — wording is "some people … may also react … discuss with
 * your clinician/allergist". `evidence` labels how established the link is.
 */
export type AllergenId = 'peanut' | 'tree_nut' | 'milk' | 'gluten' | 'soy' | 'shellfish' | 'sesame' | 'egg'

export interface AllergenNotice {
  allergen: AllergenId
  title: string
  /** Where the trigger came from. */
  source: 'product' | 'profile' | 'both'
  related: string[]
  notice: string
  evidence: 'well-established' | 'reported association'
}

interface AllergenRule {
  id: AllergenId
  label: string
  /** Matches declared allergens / ingredient text / profile allergy names. */
  pattern: RegExp
  related: string[]
  notice: string
  evidence: AllergenNotice['evidence']
}

export const ALLERGEN_RULES: AllergenRule[] = [
  {
    id: 'peanut', label: 'Peanut',
    pattern: /\b(peanuts?|groundnuts?|moongphali|मूंगफली)\b/i,
    related: ['other legumes (soy, chickpea, lentil, pea)', 'tree nuts'],
    notice: 'Peanut is a legume. Some people with peanut allergy also react to other legumes, and peanut and tree-nut allergies often occur together. Check labels for these too, and discuss testing with your allergist rather than avoiding whole food groups on your own.',
    evidence: 'well-established',
  },
  {
    id: 'tree_nut', label: 'Tree nut',
    pattern: /\b(tree ?nut|almond|walnut|cashew|pistachio|hazelnut|pecan|nuts?)\b/i,
    related: ['other tree nuts', 'peanut (often co-occurs)'],
    notice: 'Allergy to one tree nut can come with reactions to others. "May contain nuts" warnings and shared equipment matter — verify the full label, and ask your allergist which nuts you personally must avoid.',
    evidence: 'well-established',
  },
  {
    id: 'milk', label: 'Milk',
    pattern: /\b(milk|dairy|whey|casein|lactose|butter|cheese|paneer|ghee|दूध)\b/i,
    related: ['goat/sheep milk', 'lactose (a different issue)'],
    notice: 'Cow’s-milk allergy commonly cross-reacts with goat and sheep milk. Lactose intolerance is different from milk allergy: lactose-free milk still contains milk protein. If you are unsure which you have, confirm with your clinician.',
    evidence: 'well-established',
  },
  {
    id: 'gluten', label: 'Gluten / wheat',
    pattern: /\b(gluten|wheat|maida|atta|barley|rye|semolina|suji|गेहूं|मैदा)\b/i,
    related: ['barley', 'rye', 'oats (often cross-contaminated)'],
    notice: 'Gluten occurs in wheat, barley and rye; oats are frequently cross-contaminated during processing unless certified gluten-free. Wheat allergy and coeliac disease are different conditions — follow the advice given for your diagnosis.',
    evidence: 'well-established',
  },
  {
    id: 'soy', label: 'Soy',
    pattern: /\b(soy|soya|tofu|सोया)\b/i,
    related: ['peanut and other legumes'],
    notice: 'Soy and peanut are both legumes, so a small number of people react to both. Most people with one tolerate the other — do not cut out legumes without medical advice.',
    evidence: 'reported association',
  },
  {
    id: 'shellfish', label: 'Shellfish',
    pattern: /\b(shellfish|prawns?|shrimps?|crabs?|lobsters?|झींगा)\b/i,
    related: ['other crustaceans', 'house dust mite (tropomyosin)'],
    notice: 'Crustacean allergy often extends across prawn, crab and lobster. The same protein family (tropomyosin) occurs in house dust mites, which is a reported association — it does not mean dust-mite allergy alone requires avoiding shellfish. Discuss your case with your allergist.',
    evidence: 'reported association',
  },
  {
    id: 'sesame', label: 'Sesame',
    pattern: /\b(sesame|til|tahini|तिल)\b/i,
    related: ['peanut', 'tree nuts'],
    notice: 'Sesame allergy is increasingly recognised and can co-occur with peanut and tree-nut allergy. Sesame hides in spice mixes, bakery toppings and "natural flavours" — check the full ingredient list.',
    evidence: 'reported association',
  },
  {
    id: 'egg', label: 'Egg',
    pattern: /\b(eggs?|albumin|अंडा)\b/i,
    related: ['other bird eggs', 'egg in baked goods (sometimes tolerated)'],
    notice: 'Egg allergy usually covers hen’s egg in all forms, though some children tolerate thoroughly baked egg under medical supervision. Do not test this at home — ask your allergist.',
    evidence: 'well-established',
  },
]

function matchesAny(rule: AllergenRule, values: string[]): boolean {
  return values.some((v) => rule.pattern.test(v))
}

/**
 * Notices for allergens declared on the product (allergens list + ingredient
 * text) and/or saved in the user profile. Profile-only triggers are labelled
 * as such so the UI never implies the allergen is in this product.
 */
export function allergenNotices(input: {
  productAllergens?: string[] | null
  ingredientsText?: string | null
  profileAllergies?: string[] | null
}): AllergenNotice[] {
  const productValues = [...(input.productAllergens ?? []), input.ingredientsText ?? '']
  const profileValues = input.profileAllergies ?? []
  const notices: AllergenNotice[] = []
  for (const rule of ALLERGEN_RULES) {
    // "nuts" in a profile should not double-trigger peanut via tree_nut pattern etc.;
    // each rule is independent and patterns are word-bounded.
    const inProduct = matchesAny(rule, productValues)
    const inProfile = matchesAny(rule, profileValues)
    if (!inProduct && !inProfile) continue
    notices.push({
      allergen: rule.id,
      title: `${rule.label} — related allergens to be aware of`,
      source: inProduct && inProfile ? 'both' : inProduct ? 'product' : 'profile',
      related: rule.related,
      notice: rule.notice,
      evidence: rule.evidence,
    })
  }
  return notices
}
