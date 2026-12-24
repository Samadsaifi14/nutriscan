import type { NextAuthOptions } from 'next-auth'
import GoogleProvider from 'next-auth/providers/google'
import { isAuthConfigured } from './auth-config'

/** Google ("Gmail") sign-in guardrail.
 *  Active only when GOOGLE_CLIENT_ID (a real Google OAuth client ID) +
 *  GOOGLE_CLIENT_SECRET + NEXTAUTH_SECRET are set (Vercel env). Placeholder
 *  values, as used by CI, do not activate it. Until then the app keeps its
 *  previous anonymous mode and /auth/signin explains the setup — see
 *  docs/AUTH_SUPABASE_SETUP.md. */
export function authConfigured(): boolean {
  return isAuthConfigured()
}

export const authOptions: NextAuthOptions = {
  providers: authConfigured()
    ? [GoogleProvider({
        clientId: process.env.GOOGLE_CLIENT_ID!,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
        authorization: { params: { prompt: 'select_account' } },
      })]
    : [],
  session: { strategy: 'jwt' },
  pages: { signIn: '/auth/signin' },
  callbacks: {
    async jwt({ token, account }) {
      if (account?.providerAccountId) token.sub = account.providerAccountId
      return token
    },
    async session({ session, token }) {
      if (session.user) (session.user as { id?: string }).id = token.sub
      return session
    },
    async signIn({ user, account }) {
      try {
        if (account?.providerAccountId && process.env.SUPABASE_SERVICE_ROLE_KEY) {
          const { supabaseAdmin } = await import('@/lib/supabaseAdmin')
          await supabaseAdmin.from('user_profiles').upsert({
            user_id: account.providerAccountId,
            email: user.email ?? null,
            name: user.name ?? null,
            avatar_url: user.image ?? null,
            updated_at: new Date().toISOString(),
          }, { onConflict: 'user_id' })
        }
      } catch (err) {
        console.error('Profile upsert on sign-in failed:', (err as Error).message)
      }
      return true
    },
  },
}
