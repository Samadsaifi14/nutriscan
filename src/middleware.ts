import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { getToken } from 'next-auth/jwt'

// Gmail guardrail: personal pages require Google sign-in once OAuth env is
// configured. Before that (setup pending) pages stay reachable in the legacy
// anonymous mode so the live site never locks everyone out by accident.
const PROTECTED = ['/dashboard','/profile','/profile-setup','/scan-history','/favorites',
  '/insights','/settings','/weekly-report','/scan','/search','/results','/contribute','/correct-product','/leaderboard']

export async function middleware(req: NextRequest) {
  const configured = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.NEXTAUTH_SECRET)
  if (!configured) return NextResponse.next()
  if (!PROTECTED.some(p => req.nextUrl.pathname === p || req.nextUrl.pathname.startsWith(p + '/'))) {
    return NextResponse.next()
  }
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET })
  if (token) return NextResponse.next()
  const url = req.nextUrl.clone()
  url.pathname = '/auth/signin'
  url.searchParams.set('callbackUrl', req.nextUrl.pathname + req.nextUrl.search)
  return NextResponse.redirect(url)
}

export const config = { matcher: ['/((?!api|_next/static|_next/image|favicon.ico|manifest.json|sw.js|icons|.*\\.(?:png|jpg|svg|ico)$).*)'] }
