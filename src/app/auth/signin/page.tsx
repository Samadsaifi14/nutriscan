'use client'
import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { signIn, useSession } from 'next-auth/react'
import Link from 'next/link'
import { PageShell } from '@/components/PageShell'
import Logo from '@/components/Logo'

function SignInInner() {
  const params = useSearchParams()
  const rawCallback = params.get('callbackUrl') || '/dashboard'
  // Internal paths only — never bounce a signed-in user off-site.
  const callbackUrl = rawCallback.startsWith('/') && !rawCallback.startsWith('//') ? rawCallback : '/dashboard'
  const { status } = useSession()
  const [consent, setConsent] = useState(false)
  const [googleReady, setGoogleReady] = useState<boolean | null>(null)

  useEffect(() => {
    fetch('/api/auth/providers').then(r => r.json())
      .then(p => setGoogleReady(Boolean(p?.google))).catch(() => setGoogleReady(false))
  }, [])
  useEffect(() => { if (status === 'authenticated') window.location.href = callbackUrl }, [status, callbackUrl])

  return (
    <PageShell variant="bare">
      <div className="card" style={{ maxWidth: 440, margin: '48px auto', padding: 32 }}>
        <div style={{display:'flex',justifyContent:'center',marginBottom:16}}><Logo size={84} priority /></div>
        <h1 className="text-h2" style={{ marginBottom: 8 }}>Welcome to NutriScan</h1>
        <p className="text-sm text-sand" style={{ marginBottom: 24 }}>
          Sign in with your Gmail/Google account. Then tell us a little about yourself —
          your BMI, BMR, preferences and scan history stay saved to your account in Supabase,
          visible only to you.
        </p>
        {googleReady === false ? (
          <div className="text-sm" role="status">
            <p style={{ marginBottom: 12 }}>Google sign-in is being set up by the maintainer.
            You can keep exploring in the meantime.</p>
            <Link href={callbackUrl} className="btn btn--primary btn--full">Continue exploring</Link>
          </div>
        ) : (
          <>
            <label className="row--md text-sm" style={{ cursor: 'pointer', marginBottom: 16, alignItems: 'flex-start' }}>
              <input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} style={{ marginTop: 3 }} />
              <span>I confirm I am 18 or older, or I have parent/lawful-guardian consent, and I agree to the{' '}
                <Link href="/legal/terms" style={{ textDecoration: 'underline' }}>Terms</Link> and{' '}
                <Link href="/legal/privacy" style={{ textDecoration: 'underline' }}>Privacy notice</Link>.</span>
            </label>
            <button className="btn btn--primary btn--full" disabled={!consent || googleReady === null}
              style={{ opacity: consent ? 1 : 0.55 }}
              onClick={() => signIn('google', { callbackUrl })}>
              Continue with Google
            </button>
            {!consent && <p className="text-xs text-sand" style={{ marginTop: 10 }}>Tick the confirmation above to enable Google sign-in.</p>}
            <p className="text-xs text-sand" style={{ marginTop: 16 }}>
              Health details you add are estimates for guidance, not medical advice.
              You can export or delete your data anytime from Settings.
            </p>
          </>
        )}
      </div>
    </PageShell>
  )
}
export default function SignIn() {
  return <Suspense><SignInInner /></Suspense>
}
