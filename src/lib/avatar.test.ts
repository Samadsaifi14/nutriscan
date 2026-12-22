import { describe, expect, it } from 'vitest'
import { avatarColors, avatarInitials, isAvatarStyle, shouldShowPhoto } from './avatar'
import { isDeleteConfirmed, rankLeaderboard, readPreferenceFlag } from './account'

describe('avatar', () => {
  it('derives initials from name, then email', () => {
    expect(avatarInitials('Samad Saifi')).toBe('SS')
    expect(avatarInitials(null, 'samad.saifi@example.com')).toBe('SS')
    expect(avatarInitials('')).toBe('?')
  })
  it('is deterministic and honours presets', () => {
    expect(avatarColors('Samad', 'a@b.c')).toEqual(avatarColors('Samad', 'a@b.c'))
    expect(avatarColors('Samad', 'a@b.c', 'moss').bg).toBe('#4d8a5a')
    expect(isAvatarStyle('moss')).toBe(true)
    expect(isAvatarStyle('nope')).toBe(false)
  })
  it('shows Google photo only in auto mode', () => {
    expect(shouldShowPhoto('https://x/y.jpg', 'auto')).toBe(true)
    expect(shouldShowPhoto('https://x/y.jpg', 'clay')).toBe(false)
    expect(shouldShowPhoto(null, 'auto')).toBe(false)
  })
})

describe('account helpers', () => {
  it('requires exact DELETE confirmation', () => {
    expect(isDeleteConfirmed({ confirm: 'DELETE' })).toBe(true)
    expect(isDeleteConfirmed({ confirm: 'delete' })).toBe(false)
    expect(isDeleteConfirmed(null)).toBe(false)
  })
  it('lists only opted-in users, always reports own standing', () => {
    const rows = [
      { userId: 'a', name: 'A', avatarUrl: null, avatarStyle: null, score: 8, scans: 5, optIn: true, isMe: false },
      { userId: 'b', name: 'B', avatarUrl: null, avatarStyle: null, score: 9, scans: 5, optIn: false, isMe: true },
      { userId: 'c', name: 'C', avatarUrl: null, avatarStyle: null, score: 10, scans: 2, optIn: true, isMe: false },
    ]
    const { leaderboard, me } = rankLeaderboard(rows, 'b')
    expect(leaderboard.map(r => r.userId)).toEqual(['a'])
    expect(me?.userId).toBe('b')
    expect(me?.rank).toBeNull()
  })
  it('reads flags from column or food_preferences fallback', () => {
    expect(readPreferenceFlag({ leaderboard_opt_in: true }, 'leaderboard_opt_in')).toBe(true)
    expect(readPreferenceFlag({ food_preferences: { leaderboard_opt_in: false } }, 'leaderboard_opt_in')).toBe(false)
    expect(readPreferenceFlag({}, 'leaderboard_opt_in')).toBeNull()
  })
})
