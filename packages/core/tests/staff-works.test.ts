import { expect, it, vi } from 'vitest'
import { anilistQuery } from '@/api/anilist'
import { fetchStaffWorks } from '@/api/anilist-staff-works'
import { workCredits } from '@/core/work-credits'

vi.mock('@/api/anilist', () => ({ anilistQuery: vi.fn() }))

it('объединяет должности и озвучку по аниме, сохраняя отдельные роли и возрастные метки', async () => {
  const node = { id: 1, type: 'ANIME', popularity: 30, isAdult: true }
  const voice = { id: 7, name: { full: 'Panda' } }
  vi.mocked(anilistQuery).mockResolvedValue({
    data: {
      Staff: {
        staffMedia: {
          edges: ['Art Director', 'Director', 'Director'].map(staffRole => ({node, staffRole})),
        },
        characterMedia: {
          edges: [
            {node, characters: [voice, null, voice, {id: 8, name: {full: 'Ken'}}]},
            {node: {...node, id:2, popularity: 40}, characters: [voice]},
            {node: {...node, id:3, type:'MANGA'}, characters: [voice]},
            null,
          ],
        },
      },
    },
  })
  const works = await fetchStaffWorks(42)
  expect(works.map(w=>w.mediaId)).toEqual([2,1])
  expect(works[0]?.roles).toEqual([])
  const work = works[1]!
  expect(work.isAdult).toBe(true)
  expect(work.roles).toEqual(['Art Director','Director'])
  expect(workCredits(work, {'Art Director':'Художник', Director:'Режиссёр'}, id=>id===7?'Панда':undefined)).toBe('Озвучка · Панда, Ken · Художник · Режиссёр')
})
