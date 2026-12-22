// Every user gets an avatar: their Google photo when available, otherwise
// deterministic initials on a calm colour derived from name/email. Users can
// pick a preset colour style in Profile/Settings (persisted as avatar_style).

export const AVATAR_STYLES = [
  { key: 'auto', label: 'Auto', bg: null as string | null, fg: '#ffffff' },
  { key: 'moss', label: 'Moss', bg: '#4d8a5a', fg: '#ffffff' },
  { key: 'clay', label: 'Clay', bg: '#c96f4a', fg: '#ffffff' },
  { key: 'cobalt', label: 'River', bg: '#4a7a96', fg: '#ffffff' },
  { key: 'amber', label: 'Amber', bg: '#b97d2a', fg: '#ffffff' },
  { key: 'plum', label: 'Plum', bg: '#7a5a7e', fg: '#ffffff' },
  { key: 'sage', label: 'Sage', bg: '#dfe9d8', fg: '#22392e' },
] as const

export type AvatarStyleKey = (typeof AVATAR_STYLES)[number]['key']

export function isAvatarStyle(v: unknown): v is AvatarStyleKey {
  return typeof v === 'string' && AVATAR_STYLES.some(s => s.key === v)
}

const AUTO_PALETTE = ['#4d8a5a', '#c96f4a', '#4a7a96', '#b97d2a', '#7a5a7e', '#3f7d74', '#a85736']

export function avatarInitials(name?: string | null, email?: string | null): string {
  const source = (name || '').trim() || (email || '').split('@')[0] || ''
  const parts = source.replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return (parts[0] ?? '').slice(0, 2).toUpperCase()
  return ((parts[0]?.[0] ?? '') + (parts[parts.length - 1]?.[0] ?? '')).toUpperCase()
}

export function avatarColors(
  name?: string | null,
  email?: string | null,
  style?: string | null,
): { bg: string; fg: string } {
  const preset = AVATAR_STYLES.find(s => s.key === style)
  if (preset?.bg) return { bg: preset.bg, fg: preset.fg }
  const seed = `${name || ''}|${email || ''}`
  let hash = 0
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0
  return { bg: AUTO_PALETTE[hash % AUTO_PALETTE.length] ?? '#4d8a5a', fg: '#ffffff' }
}

/** Show the Google photo only in auto mode; a chosen preset means initials. */
export function shouldShowPhoto(imageUrl?: string | null, style?: string | null): boolean {
  return Boolean(imageUrl) && (!style || style === 'auto')
}
