import { NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'
import { z } from 'zod'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { requireAuth } from '@/lib/api-auth'
import { computeHealthMetrics } from '@/lib/health-metrics'
import { isAvatarStyle } from '@/lib/avatar'
import { readPreferenceFlag, readPreferenceString } from '@/lib/account'
import { uniqueValues } from '@/lib/query-helpers'

const ProfileSchema = z.object({
  name: z.string().max(120).optional(),
  age: z.number().int().min(5).max(120),
  gender: z.enum(['male', 'female', 'other']),
  weight_kg: z.number().min(20).max(400),
  height_cm: z.number().min(80).max(250),
  activity_level: z.enum(['sedentary', 'light', 'moderate', 'active', 'very_active']),
  weight_goal: z.enum(['lose', 'maintain', 'gain']),
  // DPDP: under-18 needs parent/lawful-guardian consent declaration
  age_consent: z.boolean(),
  parental_consent: z.boolean().optional(),
  is_diabetic: z.boolean().optional(), has_bp: z.boolean().optional(),
  has_heart_disease: z.boolean().optional(), has_cholesterol: z.boolean().optional(),
  is_vegetarian: z.boolean().optional(), is_vegan: z.boolean().optional(), is_jain: z.boolean().optional(),
  has_thyroid: z.boolean().optional(), has_kidney_disease: z.boolean().optional(),
  has_pcod: z.boolean().optional(), is_pregnant: z.boolean().optional(), is_lactating: z.boolean().optional(),
  ethnicity: z.string().max(80).nullable().optional(),
  region: z.string().max(80).nullable().optional(),
  allergies: z.array(z.string().max(60)).max(30).optional(),
  food_preferences: z.record(z.string(), z.unknown()).optional(),
  weekly_report_email: z.boolean().optional(),
})

export async function POST(req: NextRequest) {
  const auth = await requireAuth()
  if ('response' in auth) return auth.response
  const parsed = ProfileSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: parsed.error.issues.map(i => i.message).join(', ') }, { status: 400 })
  }
  const d = parsed.data
  if (!d.age_consent) {
    return NextResponse.json({ success: false, error: 'Please confirm you are 18 or older, or have parent/guardian consent.' }, { status: 400 })
  }
  if (d.age < 18 && !d.parental_consent) {
    return NextResponse.json({ success: false, error: 'Under-18 profiles need parent/guardian consent.' }, { status: 400 })
  }
  const metrics = computeHealthMetrics(d)
  const { age_consent: _consent, ...fields } = d
  const row = {
    ...fields,
    user_id: auth.userId,
    email: auth.session.email ?? undefined,
    bmi: metrics.bmi, bmr: metrics.bmr, tdee: metrics.tdee,
    daily_calorie_goal: metrics.daily_calorie_goal,
    target_calories: metrics.daily_calorie_goal,
    profile_completed: true,
    updated_at: new Date().toISOString(),
  }
  let { error } = await supabaseAdmin.from('user_profiles').upsert(row, { onConflict: 'user_id' })
  if (error && /bmr|tdee|column/i.test(error.message)) {
    // Migration 024 not applied yet: save everything else, metrics still returned.
    const { bmr: _b, tdee: _t, ...legacyRow } = row
    ;({ error } = await supabaseAdmin.from('user_profiles').upsert(legacyRow, { onConflict: 'user_id' }))
  }
  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  return NextResponse.json({ success: true, ...metrics, weight_goal: d.weight_goal })
}

const PUT_ALLOWLIST = ['name','weekly_report_email','email_unsubscribed','allergies','food_preferences',
  'is_vegetarian','is_vegan','is_jain','ethnicity','region','avatar_style','leaderboard_opt_in'] as const

// Columns added by migrations 024/025. Until Samad runs them, these settings
// are stored inside food_preferences (jsonb, exists since 021) so toggles and
// avatar choice still persist; GET merges them back transparently.
const FALLBACK_KEYS = ['weekly_report_email','avatar_style','leaderboard_opt_in'] as const

export async function PUT(req: NextRequest) {
  const auth = await requireAuth()
  if ('response' in auth) return auth.response
  const body = await req.json().catch(() => ({}))
  if ('avatar_style' in body && !isAvatarStyle(body.avatar_style)) {
    return NextResponse.json({ success: false, error: 'Unknown avatar style' }, { status: 400 })
  }
  if ('leaderboard_opt_in' in body && typeof body.leaderboard_opt_in !== 'boolean') {
    return NextResponse.json({ success: false, error: 'leaderboard_opt_in must be true or false' }, { status: 400 })
  }
  if ('weekly_report_email' in body && typeof body.weekly_report_email !== 'boolean') {
    return NextResponse.json({ success: false, error: 'weekly_report_email must be true or false' }, { status: 400 })
  }
  const update: Record<string, unknown> = { updated_at: new Date().toISOString() }
  for (const key of PUT_ALLOWLIST) if (key in body) update[key] = body[key]
  if (Object.keys(update).length === 1) {
    return NextResponse.json({ success: false, error: 'Nothing to update' }, { status: 400 })
  }
  // Ensure a profile row exists (signed-in user who skipped setup).
  await supabaseAdmin.from('user_profiles').upsert(
    { user_id: auth.userId, email: auth.session.email ?? undefined, name: auth.session.name ?? undefined },
    { onConflict: 'user_id', ignoreDuplicates: true },
  )
  let { error } = await supabaseAdmin.from('user_profiles').update(update).eq('user_id', auth.userId)
  if (error && /column|schema cache/i.test(error.message)) {
    const { data: existing } = await supabaseAdmin.from('user_profiles')
      .select('food_preferences').eq('user_id', auth.userId).maybeSingle()
    const prefs = { ...((existing?.food_preferences as Record<string, unknown>) || {}) }
    const legacy: Record<string, unknown> = { updated_at: update.updated_at }
    for (const [k, v] of Object.entries(update)) {
      if ((FALLBACK_KEYS as readonly string[]).includes(k)) prefs[k] = v
      else if (k !== 'updated_at') legacy[k] = v
    }
    if (update.food_preferences && typeof update.food_preferences === 'object') {
      Object.assign(prefs, update.food_preferences as Record<string, unknown>)
    }
    legacy.food_preferences = prefs
    ;({ error } = await supabaseAdmin.from('user_profiles').update(legacy).eq('user_id', auth.userId))
  }
  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  return NextResponse.json({ success: true })
}

export async function GET() {
  const auth = await requireAuth()
  if ('response' in auth) return auth.response
  const [profileRes, scoreRes] = await Promise.all([
    supabaseAdmin.from('user_profiles').select('*').eq('user_id', auth.userId).maybeSingle(),
    supabaseAdmin.from('food_logs').select('barcode, logged_at').eq('user_id', auth.userId)
      .order('logged_at', { ascending: false }).limit(50),
  ])
  if (profileRes.error) return NextResponse.json({ success: false, error: profileRes.error.message }, { status: 500 })
  if (!profileRes.data) {
    return NextResponse.json({ success: true, profile_completed: false, data: {
      name: auth.session.name ?? null, email: auth.session.email ?? null,
      avatar_url: auth.session.image ?? null, avatar_style: 'auto', leaderboard_opt_in: false,
      weekly_report_email: true, profile_completed: false, overallScore: null,
    } })
  }
  const barcodes = uniqueValues((scoreRes.data || []).map(l => l.barcode))
  let overallScore: number | null = null
  if (barcodes.length > 0) {
    const { data: products } = await supabaseAdmin.from('products').select('health_score').in('barcode', barcodes)
    const scores = (products || []).map(p => p.health_score).filter((s): s is number => s != null)
    if (scores.length > 0) overallScore = Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10
  }
  const d = profileRes.data as Record<string, unknown>
  return NextResponse.json({ success: true, data: {
    ...d,
    name: d.name ?? auth.session.name ?? null,
    email: d.email ?? auth.session.email ?? null,
    avatar_url: d.avatar_url ?? auth.session.image ?? null,
    avatar_style: readPreferenceString(d, 'avatar_style') ?? 'auto',
    leaderboard_opt_in: readPreferenceFlag(d, 'leaderboard_opt_in') ?? false,
    weekly_report_email: readPreferenceFlag(d, 'weekly_report_email') ?? true,
    overallScore,
  } })
}
