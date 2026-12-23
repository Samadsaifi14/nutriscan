import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { createUnsubscribeUrl } from '@/lib/unsubscribe-token'
import { buildWeeklyReportHtml, summariseWeek } from '@/lib/weekly-report'
import { groupBy } from '@/lib/query-helpers'

export async function GET(req: NextRequest) {
  // Security — only Vercel cron can call this
  const authHeader = req.headers.get('authorization')
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    console.log('Unauthorized cron attempt')
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  if (!process.env.RESEND_API_KEY) {
    // Honest state: report generation works (see /weekly-report preview),
    // but no email can be sent until RESEND_API_KEY is set in Vercel env.
    return NextResponse.json({ success: false, status: 'email_not_configured',
      message: 'RESEND_API_KEY is not set — weekly reports are generated in-app but not emailed yet.' })
  }
  console.log('🕐 Running weekly report cron job...')

  // Clean up rate_limits table rows older than 24 hours
  try {
    const twentyFourHoursAgo = new Date()
    twentyFourHoursAgo.setHours(twentyFourHoursAgo.getHours() - 24)

    const { error: cleanupError } = await supabaseAdmin
      .from('rate_limits')
      .delete()
      .lt('created_at', twentyFourHoursAgo.toISOString())

    if (cleanupError) {
      console.error('Error cleaning up rate limits:', cleanupError.message)
    } else {
      console.log('✅ Cleaned up rate limit entries older than 24 hours')
    }
  } catch (err: any) {
    console.error('Failed to run rate limit cleanup:', err.message)
  }

  // Get ALL users who want weekly reports and have NOT unsubscribed
  // Also handle users who have null values (newly created profiles)
  let { data: users, error: usersError } = await supabaseAdmin
    .from('user_profiles')
    .select('user_id, email, name, weekly_report_email, email_unsubscribed, bmi, bmr, daily_calorie_goal')
    .neq('email', null)
    .or('weekly_report_email.is.null,weekly_report_email.eq.true')
    .not('email_unsubscribed', 'eq', true)

  if (usersError && /bmr|column/i.test(usersError.message)) {
    // Migration 024 not applied yet
    ;({ data: users, error: usersError } = await supabaseAdmin
      .from('user_profiles')
      .select('user_id, email, name, weekly_report_email, email_unsubscribed, bmi, daily_calorie_goal')
      .neq('email', null)
      .or('weekly_report_email.is.null,weekly_report_email.eq.true')
      .not('email_unsubscribed', 'eq', true) as never)
  }
  if (usersError) {
    console.log('Error fetching users:', usersError.message)
    return NextResponse.json({ error: usersError.message }, { status: 500 })
  }

  if (!users || users.length === 0) {
    console.log('No users to send weekly reports to')
    return NextResponse.json({ message: 'No users opted in' })
  }

  console.log(`📧 Sending weekly reports to ${users.length} users`)

  const results = []
  const weekAgo = new Date()
  weekAgo.setDate(weekAgo.getDate() - 7)
  const weekAgoIso = weekAgo.toISOString()

  // Batch, don't N+1: two queries for ALL users (chunked .in() lists so the
  // request URL stays bounded), grouped in memory below. Previously this
  // loop ran two Supabase queries per user.
  const userIds = users.map((u) => u.user_id).filter(Boolean) as string[]
  const chunks: string[][] = []
  for (let i = 0; i < userIds.length; i += 200) chunks.push(userIds.slice(i, i + 200))
  // PostgREST caps a response at ~1000 rows, so page through each chunk
  // instead of silently truncating a busy week. Queries stay proportional
  // to rows/1000, not to the number of users.
  const PAGE = 1000
  async function fetchAllPages<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null }>): Promise<T[]> {
    const rows: T[] = []
    for (let from = 0; ; from += PAGE) {
      const { data } = await build(from, from + PAGE - 1)
      rows.push(...(data || []))
      if (!data || data.length < PAGE) return rows
    }
  }
  const [allLogs, allScans] = await Promise.all([
    Promise.all(chunks.map((ids) => fetchAllPages((from, to) => supabaseAdmin
      .from('food_logs')
      .select('user_id, calories, protein_g, carbs_g, fat_g, logged_at')
      .in('user_id', ids)
      .gte('logged_at', weekAgoIso)
      .order('logged_at', { ascending: true })
      .range(from, to)))).then((parts) => parts.flat()),
    Promise.all(chunks.map((ids) => fetchAllPages((from, to) => supabaseAdmin
      .from('scan_history')
      .select('user_id, product_name, health_score')
      .in('user_id', ids)
      .gte('scanned_at', weekAgoIso)
      .order('health_score', { ascending: true })
      .range(from, to)))).then((parts) => parts.flat()),
  ])
  const logsByUser = groupBy(allLogs, (l) => l.user_id)
  const scansByUser = groupBy(allScans, (x) => x.user_id)

  // Email sending stays sequential on purpose: it respects Resend rate
  // limits and keeps per-user results in order. Only the database reads
  // above were the N+1 problem.
  for (const user of users) {
    try {
      // Skip if no email
      if (!user.email) {
        console.log('Skipping user with no email:', user.user_id)
        continue
      }

      const logs = logsByUser.get(user.user_id) || []
      if (logs.length === 0) {
        console.log('No logs this week for:', user.email)
        continue
      }

      const scans = scansByUser.get(user.user_id) || []
      const worstProducts = scans.filter(x => (x.health_score ?? 10) < 4).slice(0, 3)
      const bestProducts = [...scans].reverse().filter(x => (x.health_score ?? 0) >= 7).slice(0, 3)

      // Calculate stats
      const totalCalories = Math.round(logs.reduce((s, l) => s + (l.calories || 0), 0))
      const avgDaily = Math.round(totalCalories / 7)
      const totalProtein = Math.round(logs.reduce((s, l) => s + (l.protein_g || 0), 0))
      const totalCarbs = Math.round(logs.reduce((s, l) => s + (l.carbs_g || 0), 0))
      const totalFat = Math.round(logs.reduce((s, l) => s + (l.fat_g || 0), 0))
      const daysLogged = new Set(logs.map((l: any) => l.logged_at.split('T')[0])).size
      const firstName = user.name?.split(' ')[0] || 'there'

      const baseUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || 'http://localhost:3000'
      const unsubscribeWeeklyUrl = createUnsubscribeUrl(user.user_id, 'weekly', baseUrl)
      const unsubscribeAllUrl = createUnsubscribeUrl(user.user_id, 'all', baseUrl)

      const html = buildWeeklyReportHtml({
        firstName,
        totalCalories,
        avgDaily,
        totalProtein,
        totalCarbs,
        totalFat,
        daysLogged,
        totalMeals: logs.length,
        worstProducts, bestProducts, totalScans: (scans || []).length,
        bmi: user.bmi, bmr: user.bmr, dailyCalorieGoal: user.daily_calorie_goal,
        unsubscribeWeeklyUrl,
        unsubscribeAllUrl,
        baseUrl,
      })

      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${process.env.RESEND_API_KEY}`
        },
        body: JSON.stringify({
          from: process.env.RESEND_FROM || 'NutriScan <onboarding@resend.dev>',
          to: [user.email],
          subject: `${firstName}, here is your weekly NutriScan nutrition report 📊`,
          html,
        })
      })

      const resData = await res.json()

      if (res.ok) {
        console.log('✅ Weekly report sent to:', user.email)
        results.push({ email: user.email, status: 'sent', messageId: resData.id })
      } else {
        console.log('❌ Failed for:', user.email, JSON.stringify(resData))
        results.push({ email: user.email, status: 'failed', error: resData })
      }

    } catch (err: any) {
      console.log('❌ Exception for:', user.email, err.message)
      results.push({ email: user.email, status: 'error', error: err.message })
    }
  }

  const sent = results.filter(r => r.status === 'sent').length
  const failed = results.filter(r => r.status !== 'sent').length

  console.log(`✅ Weekly report done: ${sent} sent, ${failed} failed`)
  return NextResponse.json({ success: true, sent, failed, results })
}

