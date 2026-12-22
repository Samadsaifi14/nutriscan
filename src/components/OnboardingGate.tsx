'use client'
import { useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'

const EXEMPT = ['/', '/auth/signin', '/profile-setup']
export function OnboardingGate({ children }: { children: React.ReactNode }) {
  const { status } = useSession()
  const pathname = usePathname()
  const router = useRouter()
  useEffect(() => {
    if (status !== 'authenticated') return
    if (EXEMPT.includes(pathname) || pathname.startsWith('/legal')) return
    let cancelled = false
    fetch('/api/profile').then(r => r.json()).then(d => {
      if (!cancelled && d?.success && (!d.data || !d.data.profile_completed)) {
        router.replace('/profile-setup')
      }
    }).catch(() => {})
    return () => { cancelled = true }
  }, [status, pathname, router])
  return <>{children}</>
}
