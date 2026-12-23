'use client'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { PageShell } from '@/components/PageShell'
import { ProductCard } from '@/components/ProductCard'
import { SkeletonCard } from '@/components/Skeleton'
import { Clock, Trash } from 'lucide-react'
import toast from 'react-hot-toast'

export default function ScanHistory() {
  const router = useRouter()
  const queryClient = useQueryClient()
  async function removeEntry(scan: Record<string, unknown>) {
    if (!scan.id || !scan.source) { toast.error('This entry cannot be removed'); return }
    // Optimistic: remove immediately, roll back if the server delete fails.
    await queryClient.cancelQueries({ queryKey: ['scanHistory'] })
    const previous = queryClient.getQueryData(['scanHistory'])
    queryClient.setQueryData(['scanHistory'], (old: any) => old && {
      ...old,
      scans: (old.scans ?? old.logs ?? []).filter(
        (s: Record<string, unknown>) => !(String(s.id) === String(scan.id) && s.source === scan.source)),
    })
    try {
      const r = await fetch(`/api/log?id=${encodeURIComponent(String(scan.id))}&source=${encodeURIComponent(String(scan.source))}`, { method: 'DELETE' })
      if (!r.ok) throw new Error('delete failed')
      toast.success('Removed from history')
    } catch {
      queryClient.setQueryData(['scanHistory'], previous)
      toast.error('Could not remove entry')
    } finally {
      queryClient.invalidateQueries({ queryKey: ['scanHistory'] })
    }
  }

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['scanHistory'],
    queryFn: async () => {
      const res = await fetch('/api/log')
      if (!res.ok) throw new Error('Failed')
      return res.json()
    },
  })

  const scans = data?.scans ?? data?.logs ?? []

  return (
    <PageShell title="History" showBack>
      {isLoading ? (
        <div className="stack--sm">
          {Array.from({ length: 5 }).map((_, i) => <SkeletonCard key={i} />)}
        </div>
      ) : error ? (
        <div className="empty-state" style={{ minHeight: '60dvh', justifyContent: 'center' }}>
          <p className="text-sm" style={{ fontWeight: 600, color: 'var(--rust)' }}>Failed to load scan history</p>
          <p className="text-xs text-sand">Please try again later</p>
          <button className="btn btn--primary btn--sm" style={{ marginTop: 12 }} onClick={() => refetch()}>Try again</button>
        </div>
      ) : scans.length === 0 ? (
        <div className="empty-state" style={{ minHeight: '60dvh', justifyContent: 'center' }}>
          <div className="empty-state__icon"><Clock size={24} /></div>
          <p className="text-sm" style={{ fontWeight: 600 }}>No scan history</p>
          <p className="text-xs text-sand">Products you scan will appear here</p>
          <button className="btn btn--primary btn--sm" style={{ marginTop: 12 }} onClick={() => router.push('/scan')}>
            Scan Now
          </button>
        </div>
      ) : (
        <div className="stack--sm">
          {scans.map((scan: Record<string, unknown>, i: number) => (
            <div key={(scan.product as { barcode?: string })?.barcode ?? i}>
            {typeof (scan.scanned_at ?? scan.created_at) === 'string' && (
              <p className="text-xs text-muted" style={{ margin: '10px 2px 6px' }}>
                {new Date(String(scan.scanned_at ?? scan.created_at)).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}
                {' · '}
                {new Date(String(scan.scanned_at ?? scan.created_at)).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}
              </p>
            )}
            <div className="row--sm" style={{ alignItems: 'stretch' }}>
            <div className="flex-1" style={{ minWidth: 0 }}>
            <ProductCard
              product={scan.product as { name: string; brand: string; image_url?: string }}
              analysis={scan.analysis as { health_score: number; health_rating: 'healthy' | 'moderate' | 'unhealthy' }}
              onClick={() => {
                const barcode = (scan.product as { barcode?: string })?.barcode;
                const name = (scan.product as { name?: string })?.name;
                if (barcode) router.push(`/results?barcode=${encodeURIComponent(barcode)}`);
                else router.push(name ? `/search` : '/scan');
              }}
            />
            </div>
            <button type="button" aria-label="Remove from history" className="icon-btn"
              style={{ alignSelf: 'center', color: 'var(--rust)' }} onClick={() => removeEntry(scan)}>
              <Trash size={17} />
            </button>
            </div>
            </div>
          ))}
        </div>
      )}
    </PageShell>
  )
}
