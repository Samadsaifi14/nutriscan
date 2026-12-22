/**
 * Structured ingredient parsing (HealthOX future-scope).
 *
 * Turns a free-text label list into structured rows: cleaned name, declared
 * percentage/quantity when printed, INS/E additive codes (including
 * subscripts such as INS 500(ii) and INS 322(i)), and sub-ingredients from
 * parentheses. Nothing is inferred: a missing percentage stays null rather
 * than being estimated from list order.
 */
import { splitIngredients } from './ingredient-report'

export interface StructuredIngredient {
  /** Ingredient name with codes/percentages stripped, as written otherwise. */
  name: string
  /** Original label fragment, untouched. */
  raw: string
  /** Declared percentage (e.g. 12 for "Sugar (12%)"), or null if not printed. */
  percent: number | null
  /** Declared quantity text (e.g. "2.5 g"), or null if not printed. */
  quantity: string | null
  /** Normalised additive codes, e.g. ["INS 500(ii)", "E322"]. */
  additiveCodes: string[]
  /** Sub-ingredients declared in parentheses, excluding additive codes. */
  subIngredients: string[]
}

// INS 500(ii) / INS500 / E 322(i) / E-621 — roman-numeral subscript optional.
const CODE_RE = /\b(INS|E)\s*-?\s*(\d{3,4})\s*(?:\(\s*([ivx]{1,4})\s*\))?/gi
const PERCENT_RE = /(\d+(?:\.\d+)?)\s*%/
const QUANTITY_RE = /\b(\d+(?:\.\d+)?)\s*(mg|kg|ml|g|l)\b/i

export function extractAdditiveCodes(text: string): string[] {
  const codes: string[] = []
  for (const match of text.matchAll(CODE_RE)) {
    const prefix = match[1]!.toUpperCase()
    const subscript = match[3] ? `(${match[3].toLowerCase()})` : ''
    const code = prefix === 'INS' ? `INS ${match[2]}${subscript}` : `E${match[2]}${subscript}`
    if (!codes.includes(code)) codes.push(code)
  }
  return codes
}

export function parseStructuredIngredient(raw: string): StructuredIngredient {
  const additiveCodes = extractAdditiveCodes(raw)
  const percentMatch = raw.match(PERCENT_RE)
  const percent = percentMatch ? Number(percentMatch[1]) : null
  const quantityMatch = raw.replace(PERCENT_RE, '').match(QUANTITY_RE)
  const quantity = quantityMatch ? `${quantityMatch[1]} ${quantityMatch[2]!.toLowerCase()}` : null

  const subIngredients: string[] = []
  // Strip additive codes first so nested "(INS 500(ii))" cannot leak "(ii".
  for (const group of raw.replace(CODE_RE, ' ').matchAll(/\(([^)]*)\)/g)) {
    const inner = group[1]!.trim()
    if (!inner || /^[ivx]{1,4}$/i.test(inner)) continue // INS subscript, not a sub-list
    if (PERCENT_RE.test(inner) && inner.replace(PERCENT_RE, '').trim() === '') continue
    for (const part of splitIngredients(inner)) {
      const cleaned = part.replace(CODE_RE, '').replace(PERCENT_RE, '').replace(/\s+/g, ' ').trim()
      if (cleaned) subIngredients.push(cleaned)
    }
  }

  const name = raw
    .replace(/\([^)]*\)/g, ' ')
    .replace(CODE_RE, ' ')
    .replace(PERCENT_RE, ' ')
    .replace(QUANTITY_RE, ' ')
    .replace(/[()\[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,;:–-]+|[\s,;:–-]+$/g, '')
    .trim()

  return { name: name || raw.trim(), raw: raw.trim(), percent, quantity, additiveCodes, subIngredients }
}

export function parseStructuredIngredients(text: string | null | undefined): StructuredIngredient[] {
  return splitIngredients(text).map(parseStructuredIngredient)
}
