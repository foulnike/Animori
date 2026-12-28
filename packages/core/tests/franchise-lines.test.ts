import { describe, it, expect } from 'vitest'
import type { FranchiseWork } from '@/core/franchise'
import { franchiseLines } from '@/core/franchise-lines'

function work(id: number, next?: number, other?: [number, string]): FranchiseWork {
  return {
    mediaId: id,
    malId: id,
    type: 'ANIME',
    name: String(id),
    title: null,
    kind: null,
    year: null,
    date: null,
    stage: null,
    cover: null,
    isAdult: false,
    regulated: false,
    links: [
      ...(next ? [{ target: next, relation: 'sequel' }] : []),
      ...(other ? [{ target: other[0], relation: other[1] }] : []),
    ],
  }
}
function ids(parts: FranchiseWork[]) {
  return parts.map((w) => w.mediaId)
}
describe('Линии сюжета', () => {
  it('Евангелион: альтернативная версия образует отдельную линию', () => {
    const result = franchiseLines([
      work(30, 32, [2759, 'alternative_version']),
      work(31),
      work(32, undefined, [30, 'prequel']),
      work(2759, 3784),
      work(3784, 3785),
      work(3785, 3786),
      work(3786),
    ])
    expect(result.lines.map((g) => ids(g.works))).toEqual([
      [30, 32],
      [2759, 3784, 3785, 3786],
    ])
    expect(ids(result.extras.flatMap((g) => g.works))).toEqual([31])
  })
  it('Коносуба: фильм в основной линии, спин-офф и OVA в дополнениях', () => {
    const result = franchiseLines([
      work(30831, 32937, [51958, 'spin_off']),
      work(32937, 38040, [34626, 'side_story']),
      work(34626),
      work(38040, 49458),
      work(51958),
      work(49458, 61203),
      work(61203),
    ])
    expect(ids(result.lines[0]!.works)).toEqual([30831, 32937, 38040, 49458, 61203])
    expect(ids(result.extras[0]!.works)).toEqual([34626, 51958])
  })
  it('не строит ложную цепочку через скрытый узел, развилку или цикл', () => {
    expect(franchiseLines([work(1, 2), work(3, undefined, [2, 'prequel'])]).lines).toEqual([])
    expect(franchiseLines([work(1, 2, [3, 'sequel']), work(2), work(3)]).lines).toEqual([])
    expect(franchiseLines([work(1, 2), work(2, 1)]).lines).toEqual([])
  })
  it('сохраняет все 201 части и порядок этапов внутри одного MAL', () => {
    const rows = Array.from({ length: 200 }, (_, i) => work(i + 1, i + 2))
    rows.splice(1, 0, { ...work(1), mediaId: 501 })
    expect(ids(franchiseLines(rows).lines[0]!.works)).toEqual(ids(rows))
  })
})
