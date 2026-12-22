'use client'

import { useRouter } from 'next/navigation'
import { signOut, useSession } from 'next-auth/react'
import { PageShell } from '@/components/PageShell'
import { HealthScoreRing } from '@/components/HealthScoreRing'
import { SkeletonDashboard } from '@/components/Skeleton'
import { UserAvatar } from '@/components/UserAvatar'
import { AVATAR_STYLES } from '@/lib/avatar'
import { Settings, User, Award, Download, Trash, ChevronRight, Clock, Heart, Mail, LogOut, Check } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'

export default function Profile() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const { data: session } = useSession()

  const { data: res, isLoading, error, refetch } = useQuery({
    queryKey: ['profile'],
    queryFn: async () => {
      const r = await fetch('/api/profile')
      if (!r.ok) throw new Error('Failed')
      return r.json()
    },
  })
  const profile = res?.data ?? {}
  const name = profile.name || session?.user?.name || 'Your profile'
  const email = profile.email || session?.user?.email || ''
  const avatarUrl = profile.avatar_url || session?.user?.image || null
  const avatarStyle = profile.avatar_style || 'auto'

  async function chooseAvatar(style: string) {
    const r = await fetch('/api/profile', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ avatar_style: style }),
    })
    if (!r.ok) { toast.error('Could not save avatar'); return }
    toast.success('Avatar updated')
    queryClient.invalidateQueries({ queryKey: ['profile'] })
  }

  if (isLoading) return <PageShell title="Profile" showBack><SkeletonDashboard /></PageShell>
  if (error) return (
    <PageShell title="Profile" showBack>
      <div className="empty-state">
        <p className="text-sm" style={{ fontWeight: 600, color: 'var(--rust)' }}>Could not load your profile</p>
        <button className="btn btn--primary btn--sm" style={{ marginTop: 12 }} onClick={() => refetch()}>Try again</button>
      </div>
    </PageShell>
  )

  const metrics = [
    { label: 'BMI', value: profile.bmi },
    { label: 'BMR', value: profile.bmr ? `${profile.bmr} kcal` : null },
    { label: 'TDEE', value: profile.tdee ? `${profile.tdee} kcal` : null },
    { label: 'Daily goal', value: profile.daily_calorie_goal ? `${profile.daily_calorie_goal} kcal` : null },
  ].filter(m => m.value != null && m.value !== '')

  const menuItems = [
    { label: 'Edit profile & personalisation', icon: <User size={16} />, href: '/profile-setup' },
    { label: 'Scan History', icon: <Clock size={16} />, href: '/scan-history' },
    { label: 'Favorites', icon: <Heart size={16} />, href: '/favorites' },
    { label: 'Weekly Report', icon: <Mail size={16} />, href: '/weekly-report' },
    { label: 'Leaderboard', icon: <Award size={16} />, href: '/leaderboard' },
    { label: 'Settings', icon: <Settings size={16} />, href: '/settings' },
    { label: 'Export my data', icon: <Download size={16} />, href: '/settings#data' },
    { label: 'Delete account', icon: <Trash size={16} />, href: '/settings#delete', dangerous: true },
  ]

  return (
    <PageShell title="Profile" showBack>
      <div className="card row--md" style={{ marginBottom: 16 }}>
        <UserAvatar name={name} email={email} imageUrl={avatarUrl} style={avatarStyle} size={64} />
        <div className="stack--xs flex-1" style={{ minWidth: 0 }}>
          <span className="text-body truncate" style={{ fontWeight: 700 }}>{name}</span>
          {email && <span className="text-xs truncate" style={{ color: 'var(--sand)' }}>{email}</span>}
          <span className="chip chip--healthy" style={{ alignSelf: 'flex-start' }}>
            <Check size={12} /> Signed in with Google
          </span>
        </div>
        {profile.overallScore != null
          ? <HealthScoreRing score={profile.overallScore} size="sm" />
          : <div style={{ textAlign: 'center', maxWidth: 76 }}>
              <p className="text-h3">—</p>
              <p className="text-3xs text-sand">Scan to get your score</p>
            </div>}
      </div>

      <div className="card card--sm" style={{ marginBottom: 16 }}>
        <p className="text-sm" style={{ fontWeight: 700, marginBottom: 4 }}>Your avatar</p>
        <p className="text-xs text-sand" style={{ marginBottom: 12 }}>
          {avatarUrl ? 'Auto uses your Google photo. Pick a colour to use initials instead.' : 'Pick a colour for your initials avatar.'}
        </p>
        <div className="row--sm" style={{ flexWrap: 'wrap' }}>
          {AVATAR_STYLES.map(s => (
            <button key={s.key} type="button" onClick={() => chooseAvatar(s.key)}
              aria-pressed={avatarStyle === s.key} aria-label={`Avatar style ${s.label}`}
              style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, padding: 6, borderRadius: 14,
                border: avatarStyle === s.key ? '2px solid var(--clay)' : '2px solid transparent' }}>
              <UserAvatar name={name} email={email} imageUrl={avatarUrl} style={s.key} size={40} />
              <span className="text-3xs">{s.label}</span>
            </button>
          ))}
        </div>
      </div>

      {metrics.length > 0 ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12, marginBottom: 16 }}>
          {metrics.map(m => (
            <div key={m.label} className="card card--sm">
              <p className="text-2xs text-sand">{m.label}</p>
              <p className="text-h3">{String(m.value)}</p>
            </div>
          ))}
        </div>
      ) : (
        <button type="button" className="card card--sm" style={{ width: '100%', textAlign: 'left', marginBottom: 16 }}
          onClick={() => router.push('/profile-setup')}>
          <p className="text-sm" style={{ fontWeight: 700 }}>Complete your profile</p>
          <p className="text-xs text-sand">Add age, weight and goal to see BMI, BMR and your daily calorie target.</p>
        </button>
      )}

      <div className="stack--sm">
        {menuItems.map((item) => (
          <button type="button" key={item.label} className="card card--sm row--md"
            style={{ justifyContent: 'space-between', width: '100%', textAlign: 'left', cursor: 'pointer', borderColor: item.dangerous ? 'rgba(192,64,40,0.3)' : undefined }}
            onClick={() => router.push(item.href)}>
            <div className="row--sm">
              <div className="icon-btn" style={{ width: 36, height: 36, color: item.dangerous ? 'var(--rust)' : 'var(--sand)' }}>{item.icon}</div>
              <span className="text-sm" style={{ fontWeight: 600, color: item.dangerous ? 'var(--rust)' : 'var(--cream)' }}>{item.label}</span>
            </div>
            <ChevronRight size={16} style={{ color: 'var(--muted)' }} />
          </button>
        ))}
        <button type="button" className="card card--sm row--md"
          style={{ justifyContent: 'space-between', width: '100%', textAlign: 'left', cursor: 'pointer' }}
          onClick={() => signOut({ callbackUrl: '/' })}>
          <div className="row--sm">
            <div className="icon-btn" style={{ width: 36, height: 36, color: 'var(--sand)' }}><LogOut size={16} /></div>
            <span className="text-sm" style={{ fontWeight: 600 }}>Sign out</span>
          </div>
          <ChevronRight size={16} style={{ color: 'var(--muted)' }} />
        </button>
      </div>
    </PageShell>
  )
}
