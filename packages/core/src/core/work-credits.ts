import type { StaffWork } from '../api/anilist-staff-works'

export function workCredits(
  work: StaffWork,
  words: Record<string, string>,
  russianName?: (id: number) => string | undefined,
) {
  const credits = work.roles.map((role) => {
    const base = role.split(' (')[0] ?? role
    return words[role] ?? (words[base] ? words[base] + role.slice(base.length) : role)
  })
  if (work.voices.length) {
    const names = work.voices.map((v) => russianName?.(v.id) || v.name)
    credits.unshift('Озвучка · ' + names.join(', '))
  }
  return [...new Set(credits)].join(' · ')
}
