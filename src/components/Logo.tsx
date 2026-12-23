import Image from 'next/image'
import Link from 'next/link'

type LogoProps = {
  size?: number
  className?: string
  priority?: boolean
  linked?: boolean
}

/** Samad's original BIO-YOU logo (public/logo.png) — restored 2026-12-22. */
export default function Logo({ size = 44, className = '', priority = false, linked = true }: LogoProps) {
  const img = (
    <Image
      src="/logo.png"
      alt="HealthOX / NutriScan — Scan. Know. Choose Better"
      width={size}
      height={size}
      priority={priority}
      loading={priority ? undefined : 'lazy'}
      sizes={`${size}px`}
      className={`rounded-full object-cover ${className}`}
      style={{ width: size, height: size }}
    />
  )
  if (!linked) return img
  return (
    <Link href="/" aria-label="HealthOX home" style={{ display: 'inline-flex', flexShrink: 0 }}>
      {img}
    </Link>
  )
}
