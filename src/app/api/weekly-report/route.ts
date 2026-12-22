import { NextResponse } from 'next/server'
import { requireAuth } from '@/lib/api-auth'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { buildWeeklyReportHtml, summariseWeek, SAMPLE_WEEKLY_REPORT } from '@/lib/weekly-report'
import { createUnsubscribeUrl } from '@/lib/unsubscribe-token'

export const dynamic = 'force-dynamic'
// In-app preview of exactly what the Monday email contains.
export async function GET() {
  const auth = await requireAuth()
  if ('response' in auth) return auth.response
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || 'https://nutriscan-theta.vercel.app'
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString()
  const [profileRes, logsRes, scansRes] = await Promise.all([
    supabaseAdmin.from('user_profiles').select('name,bmi,bmr,daily_calorie_goal').eq('user_id', auth.userId).maybeSingle(),
    supabaseAdmin.from('food_logs').select('*').eq('user_id', auth.userId).gte('logged_at', weekAgo),
    supabaseAdmin.from('scan_history').select('product_name,health_score').eq('user_id', auth.userId)
      .gte('scanned_at', weekAgo).order('health_score', { ascending: true }),
  ])
  const logs = logsRes.data || []
  const scans = scansRes.data || []
  if (logs.length === 0 && scans.length === 0) {
    return NextResponse.json({ success: true, sample: true,
      email_configured: Boolean(process.env.RESEND_API_KEY),
      html: buildWeeklyReportHtml({ ...SAMPLE_WEEKLY_REPORT, baseUrl }) })
  }
  const html = buildWeeklyReportHtml({
    firstName: profileRes.data?.name?.split(' ')[0] || auth.session.name?.split(' ')[0] || 'there',
    ...summariseWeek(logs), totalScans: scans.length,
    bmi: profileRes.data?.bmi, bmr: profileRes.data?.bmr,
    dailyCalorieGoal: profileRes.data?.daily_calorie_goal,
    worstProducts: scans.filter(x => (x.health_score ?? 10) < 4).slice(0, 3),
    bestProducts: [...scans].reverse().filter(x => (x.health_score ?? 0) >= 7).slice(0, 3),
    unsubscribeWeeklyUrl: createUnsubscribeUrl(auth.userId, 'weekly', baseUrl),
    unsubscribeAllUrl: createUnsubscribeUrl(auth.userId, 'all', baseUrl),
    baseUrl,
  })
  return NextResponse.json({ success: true, sample: false,
    email_configured: Boolean(process.env.RESEND_API_KEY), html })
}
