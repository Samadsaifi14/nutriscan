import { NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { requireAuth } from '@/lib/api-auth'

export async function GET(req: NextRequest) {
  const auth = await requireAuth()
    if ('response' in auth) return auth.response
    const userId = auth.userId

  // Fetch profile
  const { data: profile } = await supabaseAdmin
    .from('user_profiles')
    .select('*')
    .eq('user_id', userId)
    .single()

  // Fetch food logs
  const { data: foodLogs } = await supabaseAdmin
    .from('food_logs')
    .select('*')
    .eq('user_id', userId)
    .order('logged_at', { ascending: false })

  const exportData = {
    exported_at: new Date().toISOString(),
    app: 'NutriScan',
    operator: 'Samad Saifi, New Delhi, Delhi, India',
    data: {
      profile: profile || null,
      food_logs: foodLogs || [],
      scan_history: (await supabaseAdmin.from('scan_history').select('*').eq('user_id', userId).order('scanned_at', { ascending: false })).data || [],
      favorites: (await supabaseAdmin.from('meal_favorites').select('*').eq('user_id', userId)).data || [],
    },
  }

  return new NextResponse(JSON.stringify(exportData, null, 2), {
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="healthox-export-${Date.now()}.json"`,
    },
  })
}
