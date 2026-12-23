'use client'

import { useState } from 'react'
import { avatarColors, avatarInitials, shouldShowPhoto } from '@/lib/avatar'

export function UserAvatar({
  name, email, imageUrl, style, size = 44,
}: {
  name?: string | null
  email?: string | null
  imageUrl?: string | null
  style?: string | null
  size?: number
}) {
  const [imgFailed, setImgFailed] = useState(false)
  const { bg, fg } = avatarColors(name, email, style)
  const common: React.CSSProperties = {
    width: size, height: size, borderRadius: '50%', flexShrink: 0,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontWeight: 750, fontSize: Math.round(size * 0.36), overflow: 'hidden',
  }
  if (shouldShowPhoto(imageUrl, style) && !imgFailed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={imageUrl!}
        alt={name ? `${name}'s avatar` : 'Your avatar'}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        style={{ ...common, objectFit: 'cover' }}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
      />
    )
  }
  return (
    <span aria-hidden="true" style={{ ...common, background: bg, color: fg }}>
      {avatarInitials(name, email)}
    </span>
  )
}

export function Toggle({
  on, onChange, label, disabled,
}: {
  on: boolean
  onChange: (v: boolean) => void
  label: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      className={`toggle${on ? ' toggle--on' : ''}`}
      style={{ opacity: disabled ? 0.5 : 1, flexShrink: 0 }}
      onClick={() => onChange(!on)}
    >
      <span className="toggle__knob" />
    </button>
  )
}
