/**
 * Whether Google ("Gmail") sign-in is genuinely configured.
 *
 * The guardrail (src/middleware.ts, src/lib/auth.ts) must activate only for
 * real OAuth credentials. Placeholder values — e.g. the dummy env CI uses
 * for its build/mobile-smoke/Lighthouse steps — must keep the app in its
 * legacy anonymous mode; otherwise protected routes redirect to
 * /auth/signin and the unauthenticated smoke test can never reach the
 * scanner. A real Google web OAuth client ID always ends with
 * ".apps.googleusercontent.com", so requiring that shape cannot disable a
 * correctly configured production deployment, while a placeholder or
 * mistyped ID falls back to anonymous mode instead of locking everyone
 * out (the guardrail's original no-lock-out design).
 */
export interface AuthEnv {
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
  NEXTAUTH_SECRET?: string
}

export function isAuthConfigured(env: AuthEnv = process.env): boolean {
  const clientId = env.GOOGLE_CLIENT_ID?.trim()
  return Boolean(
    clientId &&
      clientId.endsWith('.apps.googleusercontent.com') &&
      env.GOOGLE_CLIENT_SECRET &&
      env.NEXTAUTH_SECRET,
  )
}
