// Pure helpers for account deletion + leaderboard privacy/ranking.

export function isDeleteConfirmed(body: unknown): boolean {
  return Boolean(
    body && typeof body === 'object' &&
    (body as { confirm?: unknown }).confirm === 'DELETE',
  )
}

export interface LeaderboardEntry {
  userId: string
  name: string
  avatarUrl: string | null
  avatarStyle: string | null
  score: number
  scans: number
  optIn: boolean
  isMe: boolean
}

/** Only opted-in users are listed; the signed-in user always sees their own
 *  standing (marked isMe) even before opting in. No fabricated rows. */
export function rankLeaderboard(
  entries: LeaderboardEntry[],
  meId: string,
): { leaderboard: (LeaderboardEntry & { rank: number })[]; me: (LeaderboardEntry & { rank: number | null }) | null } {
  const eligible = entries
    .filter(e => e.scans >= 3)
    .sort((a, b) => b.score - a.score || b.scans - a.scans)
  const listed = eligible.filter(e => e.optIn)
  const leaderboard = listed.map((e, i) => ({ ...e, rank: i + 1 }))
  const mine = eligible.find(e => e.userId === meId) ?? entries.find(e => e.userId === meId) ?? null
  const me = mine
    ? { ...mine, rank: mine.optIn ? leaderboard.findIndex(e => e.userId === meId) + 1 || null : null }
    : null
  return { leaderboard, me }
}

export function readPreferenceFlag(
  profile: Record<string, unknown> | null | undefined,
  column: string,
): boolean | null {
  if (!profile) return null
  if (typeof profile[column] === 'boolean') return profile[column] as boolean
  const prefs = profile.food_preferences as Record<string, unknown> | null | undefined
  if (prefs && typeof prefs[column] === 'boolean') return prefs[column] as boolean
  return null
}

export function readPreferenceString(
  profile: Record<string, unknown> | null | undefined,
  column: string,
): string | null {
  if (!profile) return null
  if (typeof profile[column] === 'string') return profile[column] as string
  const prefs = profile.food_preferences as Record<string, unknown> | null | undefined
  if (prefs && typeof prefs[column] === 'string') return prefs[column] as string
  return null
}
