import { NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { requireAuth } from '@/lib/api-auth'

export async function GET(req: NextRequest) {
  const auth = await requireAuth()
    if ('response' in auth) return auth.response
    const userId = auth.userId

  // All four tables are independent: one parallel round-trip, not four
  // sequential waits.
  const [profileRes, foodLogsRes, scanHistoryRes, favoritesRes] = await Promise.all([
    supabaseAdmin.from('user_profiles').select('*').eq('user_id', userId).single(),
    supabaseAdmin.from('food_logs').select('*').eq('user_id', userId)
      .order('logged_at', { ascending: false }),
    supabaseAdmin.from('scan_history').select('*').eq('user_id', userId)
      .order('scanned_at', { ascending: false }),
    supabaseAdmin.from('meal_favorites').select('*').eq('user_id', userId),
  ])

  const exportData = {
    exported_at: new Date().toISOString(),
    app: 'NutriScan',
    operator: 'Samad Saifi, New Delhi, Delhi, India',
    data: {
      profile: profileRes.data || null,
      food_logs: foodLogsRes.data || [],
      scan_history: scanHistoryRes.data || [],
      favorites: favoritesRes.data || [],
    },
  }

  return new NextResponse(JSON.stringify(exportData, null, 2), {
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="healthox-export-${Date.now()}.json"`,
    },
  })
}
