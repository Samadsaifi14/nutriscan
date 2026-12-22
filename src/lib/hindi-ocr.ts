/**
 * Hindi (Devanagari) label support for OCR (HealthOX future-scope:
 * multilingual OCR for Hindi/regional wrappers).
 *
 * Tesseract runs with `eng+hin` (see ocr.ts); this module maps common Hindi
 * ingredient/nutrition words in the recognised text to the English terms the
 * existing parser and allergen detection already understand. It is a
 * dictionary for label vocabulary, not machine translation — unknown words
 * are left exactly as recognised, never guessed.
 */

/** Tesseract language string for label photos: English + Hindi. */
export const OCR_LANGUAGES = 'eng+hin'

export const HINDI_LABEL_MAP: Record<string, string> = {
  // Headings
  'सामग्री': 'ingredients',
  'अवयव': 'ingredients',
  'पोषण': 'nutrition',
  'ऊर्जा': 'energy',
  'प्रोटीन': 'protein',
  'कार्बोहाइड्रेट': 'carbohydrate',
  'वसा': 'fat',
  'रेशा': 'fibre',
  'प्रति': 'per',
  // Core ingredients
  'चीनी': 'sugar',
  'शक्कर': 'sugar',
  'गुड़': 'jaggery',
  'नमक': 'salt',
  'तेल': 'oil',
  'मैदा': 'maida (refined wheat flour)',
  'आटा': 'wheat flour',
  'गेहूं': 'wheat',
  'चावल': 'rice',
  'दाल': 'lentil',
  'चना': 'chickpea',
  'दूध': 'milk',
  'मक्खन': 'butter',
  'घी': 'ghee',
  'पनीर': 'paneer (milk)',
  'दही': 'curd (milk)',
  'मूंगफली': 'peanut',
  'सोया': 'soy',
  'अंडा': 'egg',
  'तिल': 'sesame',
  'सरसों': 'mustard',
  'बादाम': 'almond',
  'काजू': 'cashew',
  'अखरोट': 'walnut',
  'मछली': 'fish',
  'झींगा': 'prawn',
  'हल्दी': 'turmeric',
  'मिर्च': 'chilli',
  'प्याज': 'onion',
  'लहसुन': 'garlic',
  'शहद': 'honey',
  'कोको': 'cocoa',
  'चॉकलेट': 'chocolate',
  'पानी': 'water',
}

const DEVANAGARI_DIGITS: Record<string, string> = {
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
  '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
}

/** True when the text contains Devanagari script. */
export function containsDevanagari(text: string): boolean {
  return /[\u0900-\u097F]/.test(text)
}

/**
 * Maps known Hindi label words (and Devanagari digits) to English so the
 * existing nutrition/ingredient parser can read Hindi wrappers. Longest
 * phrases first; unknown Devanagari is preserved untouched.
 */
export function translateHindiLabelText(text: string): string {
  if (!text) return text
  let out = text.replace(/[०-९]/g, (d) => DEVANAGARI_DIGITS[d] ?? d)
  const entries = Object.entries(HINDI_LABEL_MAP).sort((a, b) => b[0].length - a[0].length)
  for (const [hindi, english] of entries) {
    out = out.split(hindi).join(english)
  }
  return out
}
