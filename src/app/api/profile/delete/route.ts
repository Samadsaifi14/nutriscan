import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { requireAuth } from '@/lib/api-auth'
import { isDeleteConfirmed } from '@/lib/account'

export const dynamic = 'force-dynamic'

// Deletes every NutriScan row belonging to the signed-in user. The Google
// account itself is not (and cannot be) deleted by this app; signing in
// again simply creates a fresh, empty profile.
const USER_TABLES = ['scan_history', 'meal_favorites', 'food_logs', 'user_profiles'] as const

async function deleteUserData(userId: string) {
  // Independent tables: delete in parallel, report in USER_TABLES order.
  const results = await Promise.all(
    USER_TABLES.map(async (table) => ({
      table,
      error: (await supabaseAdmin.from(table).delete().eq('user_id', userId)).error,
    })),
  )
  const deleted: string[] = []
  const skipped: string[] = []
  const errors: string[] = []
  for (const { table, error } of results) {
    if (!error) deleted.push(table)
    else if (/relation .* does not exist|schema cache/i.test(error.message)) skipped.push(table)
    else errors.push(`${table}: ${error.message}`)
  }
  return { deleted, skipped, errors }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuth()
  if ('response' in auth) return auth.response
  const body = await req.json().catch(() => null)
  if (!isDeleteConfirmed(body)) {
    return NextResponse.json(
      { success: false, error: 'Type DELETE to confirm account deletion.' },
      { status: 400 },
    )
  }
  const { deleted, skipped, errors } = await deleteUserData(auth.userId)
  if (errors.length > 0) {
    return NextResponse.json({ success: false, error: errors.join('; '), deleted, skipped }, { status: 500 })
  }
  return NextResponse.json({
    success: true,
    deleted,
    skipped,
    note: 'Your NutriScan data is deleted. Your Google account is untouched; signing in again creates a fresh profile.',
  })
}
