import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { ANONYMOUS_USER_ID } from '@/lib/config'
import { authConfigured, authOptions } from '@/lib/auth'
import { checkRateLimit } from '@/lib/rateLimit'

export type AuthSession = { userId: string; email?: string | null; name?: string | null; image?: string | null }

/** Real Google session when auth is configured; legacy anonymous session
 *  only while OAuth env vars are not yet set (see docs/AUTH_SUPABASE_SETUP.md). */
export async function getAuthSession(): Promise<AuthSession | null> {
  if (!authConfigured()) return { userId: ANONYMOUS_USER_ID }
  const session = await getServerSession(authOptions)
  const id = (session?.user as { id?: string } | undefined)?.id
  if (!id) return null
  return { userId: id, email: session?.user?.email, name: session?.user?.name, image: session?.user?.image }
}

export function getUserId(session: AuthSession | null): string {
  return session?.userId ?? ANONYMOUS_USER_ID
}

export async function requireAuth(): Promise<
  { session: AuthSession; userId: string } | { response: NextResponse }
> {
  const session = await getAuthSession()
  if (!session) {
    return { response: NextResponse.json(
      { success: false, error: 'Please sign in with Google to continue.', reason: 'auth_required' },
      { status: 401 }) }
  }
  return { session, userId: session.userId }
}

export function getRateLimitKey(req: NextRequest, _userId: string | null): string {
  const forwarded = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  const verifiedProxyIp = req.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim()
  const realIp = req.headers.get('x-real-ip')?.trim()
  const ip = verifiedProxyIp || realIp || forwarded || 'unknown'
  return `ip:${ip.slice(0, 80)}`
}

export async function enforceRateLimit(
  _userId: string,
  action: Parameters<typeof checkRateLimit>[1],
  req?: NextRequest
): Promise<{ ok: true } | { response: NextResponse }> {
  const key = req ? getRateLimitKey(req, _userId) : _userId
  const rateCheck = await checkRateLimit(key, action)
  if (!rateCheck.allowed) {
    return {
      response: NextResponse.json(
        { success: false, error: 'Too many requests. Please slow down.' },
        { status: 429, headers: { 'Retry-After': String(rateCheck.resetIn * 60) } }
      ),
    }
  }
  return { ok: true }
}

export function verifyInternalSecret(req: NextRequest): boolean {
  const secret = process.env.INTERNAL_API_SECRET || process.env.CRON_SECRET
  if (!secret) return false
  const header = req.headers.get('x-internal-secret')
  return header === secret
}

export async function requireAuthOrInternal(
  req: NextRequest
): Promise<{ userId: string } | { response: NextResponse }> {
  if (verifyInternalSecret(req)) return { userId: 'internal' }
  const auth = await requireAuth()
  if ('response' in auth) return auth
  return { userId: auth.userId }
}
