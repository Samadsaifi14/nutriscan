'use client'

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { PageShell } from '@/components/PageShell'
import { ProductCard } from '@/components/ProductCard'
import { SkeletonCard } from '@/components/Skeleton'
import { Heart, Trash } from 'lucide-react'
import toast from 'react-hot-toast'

export default function Favorites() {
  const router = useRouter()
  const queryClient = useQueryClient()
  async function removeFavorite(item: Record<string, unknown>) {
    if (!item.id) { toast.error('This favorite cannot be removed'); return }
    // Optimistic: remove from the list immediately, roll back if the
    // server delete fails.
    await queryClient.cancelQueries({ queryKey: ['favorites'] })
    const previous = queryClient.getQueryData(['favorites'])
    queryClient.setQueryData(['favorites'], (old: any) => old && {
      ...old,
      favorites: (old.favorites ?? old.products ?? []).filter(
        (f: Record<string, unknown>) => String(f.id) !== String(item.id)),
    })
    try {
      const r = await fetch(`/api/favorites?id=${encodeURIComponent(String(item.id))}`, { method: 'DELETE' })
      if (!r.ok) throw new Error('delete failed')
      toast.success('Removed from favorites')
    } catch {
      queryClient.setQueryData(['favorites'], previous)
      toast.error('Could not remove favorite')
    } finally {
      queryClient.invalidateQueries({ queryKey: ['favorites'] })
    }
  }

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['favorites'],
    queryFn: async () => {
      const res = await fetch('/api/favorites')
      if (!res.ok) throw new Error('Failed')
      return res.json()
    },
  })

  const items = data?.favorites ?? data?.products ?? []

  return (
    <PageShell title="Favorites" showBack>
      {isLoading ? (
        <div className="stack--sm">{Array.from({ length: 3 }).map((_, i) => <SkeletonCard key={i} />)}</div>
      ) : error ? (
        <div className="empty-state" style={{ minHeight: '60dvh', justifyContent: 'center' }}>
          <p className="text-sm" style={{ fontWeight: 600, color: 'var(--rust)' }}>Failed to load favorites</p>
          <p className="text-xs text-sand">Please try again later</p>
          <button className="btn btn--primary btn--sm" style={{ marginTop: 12 }} onClick={() => refetch()}>Try again</button>
        </div>
      ) : items.length === 0 ? (
        <div className="empty-state" style={{ minHeight: '60dvh', justifyContent: 'center' }}>
          <div className="empty-state__icon"><Heart size={24} /></div>
          <p className="text-sm" style={{ fontWeight: 600 }}>No favorites yet</p>
          <p className="text-xs text-sand">Save products you love for quick access</p>
          <button className="btn btn--primary btn--sm" style={{ marginTop: 12 }} onClick={() => router.push('/search')}>
            Browse Products
          </button>
        </div>
      ) : (
        <div className="stack--sm">
          {items.map((item: Record<string, unknown>, i: number) => (
            <div key={(item.product as { barcode?: string })?.barcode ?? i} className="row--sm" style={{ alignItems: 'stretch' }}>
            <div className="flex-1" style={{ minWidth: 0 }}>
            <ProductCard
              product={item.product as { name: string; brand: string; image_url?: string }}
              analysis={item.analysis as { health_score: number; health_rating: 'healthy' | 'moderate' | 'unhealthy' }}
              onClick={() => {
                const barcode = (item.product as { barcode?: string })?.barcode;
                if (barcode) router.push(`/results?barcode=${encodeURIComponent(barcode)}`);
                else router.push('/search');
              }}
            />
            </div>
            <button type="button" aria-label="Remove from favorites" className="icon-btn"
              style={{ alignSelf: 'center', color: 'var(--rust)' }} onClick={() => removeFavorite(item)}>
              <Trash size={17} />
            </button>
            </div>
          ))}
        </div>
      )}
    </PageShell>
  )
}
