'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { signOut, useSession } from 'next-auth/react'
import { PageShell } from '@/components/PageShell'
import { Toggle, UserAvatar } from '@/components/UserAvatar'
import { Download, Trash, ChevronRight, LogOut, RefreshCw, Check } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'

export default function Settings() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const { data: session } = useSession()
  const [busy, setBusy] = useState<string | null>(null)
  const [confirmText, setConfirmText] = useState('')
  const [showDelete, setShowDelete] = useState(false)
  const [showClearHistory, setShowClearHistory] = useState(false)

  const { data: res, isLoading } = useQuery({
    queryKey: ['profile'],
    queryFn: async () => {
      const r = await fetch('/api/profile')
      if (!r.ok) throw new Error('Failed')
      return r.json()
    },
  })
  const profile = res?.data ?? {}
  const name = profile.name || session?.user?.name || 'Your account'
  const email = profile.email || session?.user?.email || ''

  useEffect(() => {
    if (window.location.hash === '#delete') setShowDelete(true)
  }, [])

  async function save(patch: Record<string, unknown>, label: string) {
    setBusy(label)
    // Optimistic: toggles flip immediately; the cached profile is rolled
    // back to its previous value if the save fails.
    await queryClient.cancelQueries({ queryKey: ['profile'] })
    const previous = queryClient.getQueryData(['profile'])
    queryClient.setQueryData(['profile'], (old: any) => old && {
      ...old, data: { ...(old.data ?? {}), ...patch },
    })
    try {
      const r = await fetch('/api/profile', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.error || 'Could not save')
      toast.success('Saved')
    } catch (e) {
      queryClient.setQueryData(['profile'], previous)
      toast.error(e instanceof Error ? e.message : 'Could not save')
    } finally {
      setBusy(null)
      queryClient.invalidateQueries({ queryKey: ['profile'] })
      queryClient.invalidateQueries({ queryKey: ['leaderboard'] })
    }
  }

  async function handleExport() {
    setBusy('export')
    try {
      const r = await fetch('/api/profile/export')
      if (!r.ok) { toast.error('Export failed'); return }
      const blob = await r.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url; a.download = 'healthox-data.json'; a.click()
      URL.revokeObjectURL(url)
      toast.success('Data exported')
    } catch { toast.error('Export failed') } finally { setBusy(null) }
  }

  async function handleClearHistory() {
    setBusy('history')
    try {
      const r = await fetch('/api/log?all=1', { method: 'DELETE' })
      if (!r.ok) { toast.error('Could not clear history'); return }
      toast.success('Scan history cleared')
      setShowClearHistory(false)
      queryClient.invalidateQueries({ queryKey: ['scanHistory'] })
    } catch { toast.error('Could not clear history') } finally { setBusy(null) }
  }

  async function handleDelete() {
    if (confirmText !== 'DELETE') return
    setBusy('delete')
    try {
      const r = await fetch('/api/profile/delete', {
        method: 'DELETE', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: 'DELETE' }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) { toast.error(j.error || 'Delete failed'); return }
      toast.success('Account deleted')
      await signOut({ callbackUrl: '/' })
    } catch { toast.error('Delete failed') } finally { setBusy(null) }
  }

  const diet = profile.is_vegan ? 'Vegan' : profile.is_jain ? 'Jain' : profile.is_vegetarian ? 'Vegetarian' : 'Non-vegetarian'
  const allergies: string[] = Array.isArray(profile.allergies) ? profile.allergies : []

  function Row({ label, sub, right, onClick, dangerous }: {
    label: string; sub?: string; right?: React.ReactNode; onClick?: () => void; dangerous?: boolean
  }) {
    const inner = (
      <>
        <div className="flex-1" style={{ minWidth: 0 }}>
          <p className="text-sm" style={{ fontWeight: 600, color: dangerous ? 'var(--rust)' : 'var(--cream)' }}>{label}</p>
          {sub && <p className="text-xs text-sand">{sub}</p>}
        </div>
        {right}
      </>
    )
    const style: React.CSSProperties = { justifyContent: 'space-between', width: '100%', textAlign: 'left' }
    return onClick
      ? <button type="button" className="card card--sm row--md" style={{ ...style, cursor: 'pointer' }} onClick={onClick}>{inner}</button>
      : <div className="card card--sm row--md" style={style}>{inner}</div>
  }

  function Section({ title, children, id }: { title: string; children: React.ReactNode; id?: string }) {
    return (
      <div id={id}>
        <span className="text-2xs" style={{ color: 'var(--muted)', marginBottom: 8, display: 'block' }}>{title}</span>
        <div className="stack--sm">{children}</div>
      </div>
    )
  }

  return (
    <PageShell title="Settings" showBack>
      <div className="stack--md">
        <div className="card row--md">
          <UserAvatar name={name} email={email} imageUrl={profile.avatar_url || session?.user?.image}
            style={profile.avatar_style} size={52} />
          <div className="flex-1" style={{ minWidth: 0 }}>
            <p className="text-body truncate" style={{ fontWeight: 700 }}>{name}</p>
            {email && <p className="text-xs text-sand truncate">{email}</p>}
            <p className="text-xs" style={{ color: 'var(--moss)', fontWeight: 650 }}>Signed in with Google</p>
          </div>
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => router.push('/profile')}>Profile</button>
        </div>

        <Section title="Notifications">
          <Row label="Weekly report email"
            sub={email ? `Sent Mondays to ${email}` : 'A Monday summary of your week'}
            right={<Toggle label="Weekly report email" disabled={isLoading || busy === 'weekly'}
              on={profile.weekly_report_email !== false}
              onChange={v => save({ weekly_report_email: v, email_unsubscribed: !v }, 'weekly')} />} />
          <Row label="Preview weekly report" sub="See exactly what the email looks like"
            right={<ChevronRight size={16} style={{ color: 'var(--muted)' }} />}
            onClick={() => router.push('/weekly-report')} />
        </Section>

        <Section title="Privacy">
          <Row label="Show me on the leaderboard"
            sub="Only your name, avatar and average score are shown. Off by default."
            right={<Toggle label="Show me on the leaderboard" disabled={isLoading || busy === 'leaderboard'}
              on={profile.leaderboard_opt_in === true}
              onChange={v => save({ leaderboard_opt_in: v }, 'leaderboard')} />} />
          <Row label="View leaderboard" right={<ChevronRight size={16} style={{ color: 'var(--muted)' }} />}
            onClick={() => router.push('/leaderboard')} />
        </Section>

        <Section title="Preferences">
          <Row label="Diet" sub={diet} right={<ChevronRight size={16} style={{ color: 'var(--muted)' }} />}
            onClick={() => router.push('/profile-setup')} />
          <Row label="Allergies" sub={allergies.length ? allergies.join(', ') : 'None set'}
            right={<ChevronRight size={16} style={{ color: 'var(--muted)' }} />}
            onClick={() => router.push('/profile-setup')} />
          <Row label="Avatar" sub="Google photo or initials colour"
            right={<ChevronRight size={16} style={{ color: 'var(--muted)' }} />}
            onClick={() => router.push('/profile')} />
          <Row label="Body & goals" sub="Age, weight, height, activity, BMI/BMR"
            right={<ChevronRight size={16} style={{ color: 'var(--muted)' }} />}
            onClick={() => router.push('/profile-setup')} />
        </Section>

        <Section title="Your food data">
          <Row label="Scan history" right={<ChevronRight size={16} style={{ color: 'var(--muted)' }} />}
            onClick={() => router.push('/scan-history')} />
          <Row label="Favorites" right={<ChevronRight size={16} style={{ color: 'var(--muted)' }} />}
            onClick={() => router.push('/favorites')} />
        </Section>

        <Section title="Data" id="data">
          <Row label="Export my data" sub="Profile, food logs, scan history and favorites as JSON"
            right={busy === 'export' ? <RefreshCw size={16} className="animate-spin" /> : <Download size={16} style={{ color: 'var(--sand)' }} />}
            onClick={handleExport} />
          <Row label="Delete scan history" sub="Clears scans and meal logs. Favorites stay."
            right={<Trash size={16} style={{ color: 'var(--rust)' }} />}
            onClick={() => setShowClearHistory(true)} />
        </Section>

        <Section title="Legal">
          {([['Privacy Policy', '/legal/privacy'], ['Terms of Service', '/legal/terms'],
             ['Disclaimer', '/legal/disclaimer'], ['Cookies', '/legal/cookies']] as const).map(([label, href]) => (
            <Row key={href} label={label} right={<ChevronRight size={16} style={{ color: 'var(--muted)' }} />}
              onClick={() => router.push(href)} />
          ))}
        </Section>

        <Section title="Account" id="delete">
          <Row label="Sign out" sub={email || undefined}
            right={<LogOut size={16} style={{ color: 'var(--sand)' }} />}
            onClick={() => signOut({ callbackUrl: '/' })} />
          <Row label="Delete account" dangerous
            sub="Permanently deletes your profile, history, logs and favorites"
            right={<Trash size={16} style={{ color: 'var(--rust)' }} />}
            onClick={() => setShowDelete(true)} />
        </Section>
      </div>

      {showClearHistory && (
        <div className="modal-scrim" role="dialog" aria-modal="true" aria-label="Delete scan history">
          <div className="modal-card">
            <p className="text-h3" style={{ marginBottom: 8 }}>Delete scan history?</p>
            <p className="text-sm text-sand" style={{ marginBottom: 16 }}>
              All scans and meal logs will be removed. Your profile and favorites stay. This cannot be undone.
            </p>
            <div className="row--sm">
              <button type="button" className="btn btn--secondary flex-1" onClick={() => setShowClearHistory(false)}>Cancel</button>
              <button type="button" className="btn btn--danger flex-1" disabled={busy === 'history'} onClick={handleClearHistory}>
                {busy === 'history' ? <RefreshCw size={16} className="animate-spin" /> : 'Delete history'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showDelete && (
        <div className="modal-scrim" role="dialog" aria-modal="true" aria-label="Delete account">
          <div className="modal-card">
            <p className="text-h3" style={{ marginBottom: 8 }}>Delete your account?</p>
            <p className="text-sm text-sand" style={{ marginBottom: 8 }}>
              This permanently deletes your NutriScan profile, scan history, meal logs and favorites, then signs you out.
            </p>
            <p className="text-sm text-sand" style={{ marginBottom: 16 }}>
              Your Google account itself is not deleted — signing in again would create a fresh, empty profile.
            </p>
            <label className="text-xs" style={{ fontWeight: 650, display: 'block', marginBottom: 6 }}>
              Type DELETE to confirm
            </label>
            <input value={confirmText} onChange={e => setConfirmText(e.target.value)}
              autoCapitalize="characters" autoComplete="off" placeholder="DELETE"
              className="card card--sm" style={{ width: '100%', marginBottom: 16, fontWeight: 700, letterSpacing: 2 }} />
            <div className="row--sm">
              <button type="button" className="btn btn--secondary flex-1"
                onClick={() => { setShowDelete(false); setConfirmText('') }}>Cancel</button>
              <button type="button" className="btn btn--danger flex-1"
                disabled={confirmText !== 'DELETE' || busy === 'delete'} onClick={handleDelete}>
                {busy === 'delete' ? <RefreshCw size={16} className="animate-spin" /> : <><Check size={16} /> Delete account</>}
              </button>
            </div>
            {confirmText !== 'DELETE' && (
              <p className="text-xs text-sand" style={{ marginTop: 10 }}>The delete button activates once you type DELETE exactly.</p>
            )}
          </div>
        </div>
      )}
    </PageShell>
  )
}
