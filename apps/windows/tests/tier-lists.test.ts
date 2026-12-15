import { describe, expect, it, vi } from 'vitest'

import {
  appendToTierTable,
  flushTierLists,
  moveTier,
  placeTierTitle,
  TIER_TABLE,
  tierLists,
  type TierCharacter,
  type TierList,
  type TierTitle,
} from '@/app/screens/tier-lists'

const storage = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn() }))
vi.mock('@/bridge', () => ({ Bridge: { storage } }))

function title(id: number): TierTitle {
  return { id, title: `Тайтл ${id}`, cover: null, isAdult: false, regulated: false }
}

function sample(): TierList {
  return {
    id: 'list',
    name: 'Тест',
    tiers: [
      { id: 's', label: 'S', name: '', tone: 0, titles: [title(1), title(2), title(3)] },
      { id: 'a', label: 'A', name: '', tone: 1, titles: [title(4)] },
    ],
  }
}

describe('тир-листы', () => {
  it('переносит тайтл между уровнями без дубликата и оставляет исходные данные для сохранения', () => {
    const list = sample()
    const moved = placeTierTitle(list, title(2), 'a', 4)
    expect(moved.tiers.map(({ titles }) => titles.map(({ id }) => id))).toEqual([
      [1, 3],
      [2, 4],
    ])
    expect(list.tiers[0]?.titles).toHaveLength(3)

    const reordered = placeTierTitle(moved, title(2), 'a', 4, true)
    expect(reordered.tiers[1]?.titles.map(({ id }) => id)).toEqual([4, 2])
    expect(placeTierTitle(reordered, title(2), 'a', 2)).toBe(reordered)
    expect(placeTierTitle(reordered, title(2), null).tiers[1]?.titles).toEqual([title(4)])
  })

  it('переставляет уровень вместе с тайтлами и проверяет границы', () => {
    const list = sample()
    expect(moveTier(list, 's', 'a', false)).toBe(list)
    expect(moveTier(list, 'a', 's', false).tiers).toEqual([list.tiers[1], list.tiers[0]])
    expect(moveTier(list, 's', 'a', true).tiers).toEqual([list.tiers[1], list.tiers[0]])
    expect(moveTier(list, 's', 'unknown', true)).toBe(list)
  })

  it('сортирует тайтлы на столе и переносит между тремя зонами без дубликатов', () => {
    const list = sample()
    const staged = placeTierTitle(
      placeTierTitle(list, title(5), TIER_TABLE),
      title(2),
      TIER_TABLE,
      5,
    )
    expect(staged.table).toEqual([title(2), title(5)])
    expect(staged.tiers[0]?.titles).toEqual([title(1), title(3)])
    expect(list.table).toBeUndefined()

    const reordered = placeTierTitle(staged, title(2), TIER_TABLE, 5, true)
    expect(reordered.table).toEqual([title(5), title(2)])
    const ranked = placeTierTitle(reordered, title(2), 'a', 4)
    expect(ranked.table).toEqual([title(5)])
    expect(ranked.tiers[1]?.titles).toEqual([title(2), title(4)])

    const returned = placeTierTitle(ranked, title(5), null)
    expect(returned.table).toEqual([])
    expect(placeTierTitle(returned, title(5), null)).toBe(returned)
  })

  it('добавляет выдачу на стол в исходном порядке, пропуская уже размещённые тайтлы', () => {
    const list = { ...sample(), table: [title(5)] }
    const next = appendToTierTable(list, [title(2), title(7), title(5), title(6), title(7)])
    expect(next.table).toEqual([title(5), title(7), title(6)])
    expect(next.tiers).toBe(list.tiers)
    expect(appendToTierTable(next, [title(2), title(6)])).toBe(next)
  })

  it('держит аниме и персонажей в разных списках даже при совпадающем идентификаторе', () => {
    const anime = sample()
    const character: TierCharacter = {
      kind: 'character',
      id: 2,
      title: 'Персонаж 2',
      cover: null,
      anime: title(2),
    }
    const cast: TierList = {
      ...anime,
      kind: 'character',
      tiers: anime.tiers.map((tier) => ({ ...tier, titles: [] })),
    }
    expect(placeTierTitle(anime, character, 'a')).toBe(anime)
    expect(placeTierTitle(cast, character.anime, 'a')).toBe(cast)
    const staged = appendToTierTable(cast, [character.anime, character])
    expect(staged.table).toEqual([character])
    expect(placeTierTitle(staged, character, 'a').tiers[1]?.titles).toEqual([character])
  })

  it('сохраняет независимые списки и не даёт поздней записи перезаписать новые данные', async () => {
    storage.get.mockResolvedValue(null)
    let finishFirst!: () => void
    storage.set
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            finishFirst = resolve
          }),
      )
      .mockResolvedValue(undefined)
    await tierLists.load()

    tierLists.create('Первый')
    const first = tierLists.state.value.lists[0]!
    tierLists.replace(placeTierTitle(placeTierTitle(first, title(1), 'S'), title(2), TIER_TABLE))
    tierLists.create('Второй', 'character')
    await Promise.resolve()
    expect(storage.set).toHaveBeenCalledTimes(1)
    finishFirst()
    await flushTierLists()

    expect(storage.set).toHaveBeenCalledTimes(3)
    const current = tierLists.state.value
    expect(current.lists[0]?.tiers.map(({ name }) => name)).toEqual([
      'Любимое',
      'Сильное',
      'Хорошее',
      'На раз',
      'Не моё',
    ])
    expect(current.lists[1]?.tiers.map(({ label, name }) => [label, name])).toEqual([
      ['S', 'Обожаю'],
      ['A', 'Нравятся'],
      ['B', 'Неплохие'],
      ['C', 'Не зацепили'],
      ['D', 'Не нравятся'],
    ])
    expect(current.lists[0]?.tiers[0]?.titles).toEqual([title(1)])
    expect(current.lists[0]?.table).toEqual([title(2)])
    expect(current.lists[1]?.tiers.every((row) => row.titles.length === 0)).toBe(true)
    expect(current.lists[1]?.kind).toBe('character')
    expect(current.lists[1]?.table ?? []).toEqual([])
    expect(storage.set).toHaveBeenLastCalledWith('desktop.tierLists', current)
  })
})
