import { describe, expect, it } from 'vitest'
import { isAuthConfigured } from '@/lib/auth-config'

const REAL = {
  GOOGLE_CLIENT_ID: '123456789012-abcdefghijklmnopqrstuvwx.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'GOCSPX-example-secret-value',
  NEXTAUTH_SECRET: 'a-long-random-secret-value-0123456789',
}

describe('isAuthConfigured (sign-in guardrail activation)', () => {
  it('activates for a real Google OAuth client ID with both secrets', () => {
    expect(isAuthConfigured(REAL)).toBe(true)
  })

  it('does not activate for CI placeholder env', () => {
    // Exact placeholder shape used by .github/workflows/ci.yml; activating
    // here redirected /scan to sign-in and hung the mobile smoke test.
    expect(
      isAuthConfigured({
        GOOGLE_CLIENT_ID: 'placeholder',
        GOOGLE_CLIENT_SECRET: 'placeholder',
        NEXTAUTH_SECRET: 'ci-build-secret-min-32-chars-long',
      }),
    ).toBe(false)
  })

  it('does not activate when any variable is missing or empty', () => {
    expect(isAuthConfigured({})).toBe(false)
    expect(isAuthConfigured({ ...REAL, GOOGLE_CLIENT_ID: undefined })).toBe(false)
    expect(isAuthConfigured({ ...REAL, GOOGLE_CLIENT_ID: '' })).toBe(false)
    expect(isAuthConfigured({ ...REAL, GOOGLE_CLIENT_SECRET: undefined })).toBe(false)
    expect(isAuthConfigured({ ...REAL, NEXTAUTH_SECRET: undefined })).toBe(false)
  })

  it('does not activate for a mistyped client ID without the Google suffix', () => {
    expect(
      isAuthConfigured({ ...REAL, GOOGLE_CLIENT_ID: '123456789012-abcdefghijklmnopqrstuvwx' }),
    ).toBe(false)
    expect(
      isAuthConfigured({ ...REAL, GOOGLE_CLIENT_ID: 'example.apps.googleusercontent.com.evil.test' }),
    ).toBe(false)
  })
})
