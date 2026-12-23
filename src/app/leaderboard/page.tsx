'use client'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { PageShell } from '@/components/PageShell'
import { SkeletonCard } from '@/components/Skeleton'
import { Toggle, UserAvatar } from '@/components/UserAvatar'
import { Award, Trophy, Medal } from 'lucide-react'
import toast from 'react-hot-toast'

const RANK_ICONS = [<Trophy key={0} size={16} color="var(--amber)" />, <Medal key={1} size={16} color="var(--sand)" />, <Medal key={2} size={16} color="var(--muted)" />]

type Row = { rank: number | null; name: string; avatarUrl: string | null; avatarStyle: string | null; score: number; scans: number; isMe: boolean; optIn: boolean }

export default function Leaderboard() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['leaderboard'],
    queryFn: async () => {
      const res = await fetch('/api/leaderboard')
      if (!res.ok) throw new Error('Failed')
      return res.json()
    },
  })

  const users: Row[] = data?.leaderboard ?? []
  const me: Row | null = data?.me ?? null

  async function setOptIn(v: boolean) {
    // Optimistic: flip the toggle (and drop your row when hiding) right
    // away; roll back if saving fails. Turning it on does not invent a
    // rank — the refetch below supplies the real row.
    await queryClient.cancelQueries({ queryKey: ['leaderboard'] })
    const previous = queryClient.getQueryData(['leaderboard'])
    queryClient.setQueryData(['leaderboard'], (old: any) => old && {
      ...old,
      me: old.me ? { ...old.me, optIn: v } : old.me,
      leaderboard: v ? old.leaderboard : (old.leaderboard ?? []).filter((u: Row) => !u.isMe),
    })
    try {
      const r = await fetch('/api/profile', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leaderboard_opt_in: v }),
      })
      if (!r.ok) throw new Error('save failed')
      toast.success(v ? 'You are on the leaderboard' : 'Hidden from the leaderboard')
    } catch {
      queryClient.setQueryData(['leaderboard'], previous)
      toast.error('Could not save')
    } finally {
      queryClient.invalidateQueries({ queryKey: ['leaderboard'] })
      queryClient.invalidateQueries({ queryKey: ['profile'] })
    }
  }

  return (
    <PageShell title="Leaderboard" showBack>
      <p className="text-sm text-sand" style={{ marginBottom: 16 }}>
        Ranked by the average health score of products logged in the last 30 days (minimum 3).
        Only people who opt in are listed — real users only, nobody invented.
      </p>

      {me && (
        <div className="card row--md" style={{ marginBottom: 16, borderColor: 'var(--clay-dim)' }}>
          <UserAvatar name={me.name} imageUrl={me.avatarUrl} style={me.avatarStyle} size={48} />
          <div className="flex-1" style={{ minWidth: 0 }}>
            <p className="text-sm truncate" style={{ fontWeight: 700 }}>
              You{me.rank ? ` · #${me.rank}` : ''}
            </p>
            <p className="text-xs text-sand">
              {me.scans >= 3
                ? `Average score ${me.score}/10 from ${me.scans} logged products`
                : `${me.scans}/3 logged products — log ${3 - me.scans} more to qualify`}
            </p>
            <p className="text-xs text-sand">{me.optIn ? 'Visible on the leaderboard' : 'Hidden — only you can see this'}</p>
          </div>
          <Toggle label="Show me on the leaderboard" on={me.optIn} onChange={setOptIn} />
        </div>
      )}

      {isLoading ? (
        <div className="stack--sm">{Array.from({ length: 5 }).map((_, i) => <SkeletonCard key={i} />)}</div>
      ) : error ? (
        <div className="empty-state">
          <p className="text-sm" style={{ fontWeight: 600, color: 'var(--rust)' }}>Failed to load leaderboard</p>
          <button className="btn btn--primary btn--sm" style={{ marginTop: 12 }} onClick={() => refetch()}>Try again</button>
        </div>
      ) : users.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state__icon"><Award size={24} /></div>
          <p className="text-sm" style={{ fontWeight: 600 }}>No one is ranked yet</p>
          <p className="text-xs text-sand">
            Be the first: log 3 products and turn on “Show me on the leaderboard” above.
          </p>
          <button className="btn btn--primary btn--sm" style={{ marginTop: 12 }} onClick={() => router.push('/scan')}>Scan a product</button>
        </div>
      ) : (
        <div className="stack--sm">
          {users.map((u, i) => (
            <div key={`${u.rank}-${u.name}`} className="card card--sm row--md"
              style={{ justifyContent: 'space-between', borderColor: u.isMe ? 'var(--clay-dim)' : undefined }}>
              <div className="row--md" style={{ minWidth: 0 }}>
                <div style={{ width: 28, textAlign: 'center', fontSize: 13, fontWeight: 700 }}>
                  {RANK_ICONS[i] ?? <span style={{ color: 'var(--muted)' }}>{u.rank}</span>}
                </div>
                <UserAvatar name={u.name} imageUrl={u.avatarUrl} style={u.avatarStyle} size={36} />
                <div style={{ minWidth: 0 }}>
                  <p className="text-sm truncate" style={{ fontWeight: 600 }}>{u.name}{u.isMe ? ' (you)' : ''}</p>
                  <p className="text-xs text-sand">{u.scans} logged · last 30 days</p>
                </div>
              </div>
              <span className="text-sm text-mono" style={{ fontWeight: 700, color: 'var(--clay)' }}>{u.score}/10</span>
            </div>
          ))}
        </div>
      )}
    </PageShell>
  )
}
