import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { requireAuth } from '@/lib/api-auth'
import { rankLeaderboard, readPreferenceFlag, readPreferenceString, type LeaderboardEntry } from '@/lib/account'

export const dynamic = 'force-dynamic'

// Real data only: average health score of products logged in the last
// 30 days, minimum 3 logs. Only users who opted in (Settings →
// Leaderboard visibility) are listed with name/avatar; everyone signed in
// still sees their own standing. No fabricated rows.
export async function GET() {
  const auth = await requireAuth()
  if ('response' in auth) return auth.response

  const since = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString()
  const { data: logs, error } = await supabaseAdmin
    .from('food_logs')
    .select('user_id, barcode')
    .gte('logged_at', since)
    .limit(5000)
  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 })

  const byUser = new Map<string, string[]>()
  for (const l of logs || []) {
    if (!l.barcode) continue
    const arr = byUser.get(l.user_id) || []
    arr.push(l.barcode)
    byUser.set(l.user_id, arr)
  }
  // Always include the signed-in user so their standing is reported.
  if (!byUser.has(auth.userId)) byUser.set(auth.userId, [])

  const barcodes = [...new Set([...byUser.values()].flat())]
  const userIds = [...byUser.keys()]

  // Product scores and profiles both depend only on the logs above, so
  // fetch them in parallel (two batched queries, never one per user).
  const fetchProfiles = async (): Promise<Record<string, unknown>[]> => {
    const full = await supabaseAdmin.from('user_profiles')
      .select('user_id, name, email, avatar_url, avatar_style, leaderboard_opt_in, food_preferences')
      .in('user_id', userIds)
    if (!full.error) return (full.data || []) as Record<string, unknown>[]
    // Migration 025 not run yet: opt-in/avatar style live in food_preferences.
    const legacy = await supabaseAdmin.from('user_profiles')
      .select('user_id, name, email, avatar_url, food_preferences')
      .in('user_id', userIds)
    return (legacy.data || []) as Record<string, unknown>[]
  }
  const [productsResult, profiles] = await Promise.all([
    barcodes.length > 0
      ? supabaseAdmin.from('products').select('barcode, health_score').in('barcode', barcodes)
      : Promise.resolve({ data: [] as { barcode: string; health_score: number | null }[] }),
    fetchProfiles(),
  ])
  const scoreByBarcode = new Map<string, number>()
  for (const p of productsResult.data || []) {
    if (p.health_score != null) scoreByBarcode.set(p.barcode, p.health_score)
  }
  const profileById = new Map(profiles.map(p => [String(p.user_id), p]))

  const entries: LeaderboardEntry[] = userIds.map(userId => {
    const codes = byUser.get(userId) || []
    const scores = codes.map(c => scoreByBarcode.get(c)).filter((s): s is number => s != null)
    const profile = profileById.get(userId)
    const isMe = userId === auth.userId
    return {
      userId,
      name: (profile?.name as string) || (isMe ? auth.session.name || 'You' : 'NutriScan user'),
      avatarUrl: (profile?.avatar_url as string) || (isMe ? auth.session.image ?? null : null),
      avatarStyle: readPreferenceString(profile, 'avatar_style'),
      score: scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : 0,
      scans: codes.length,
      optIn: readPreferenceFlag(profile, 'leaderboard_opt_in') ?? false,
      isMe,
    }
  })

  const { leaderboard, me } = rankLeaderboard(entries, auth.userId)
  const strip = (e: LeaderboardEntry & { rank: number | null }) => ({
    rank: e.rank, name: e.name, avatarUrl: e.avatarUrl, avatarStyle: e.avatarStyle,
    score: e.score, scans: e.scans, isMe: e.isMe, optIn: e.optIn,
  })
  return NextResponse.json({
    success: true,
    leaderboard: leaderboard.map(strip),
    me: me ? strip(me) : null,
    windowDays: 30,
    minScans: 3,
  })
}
