import type { FranchiseWork } from './franchise'

export interface StoryGroup {
  key: string
  label: string
  works: FranchiseWork[]
}

const relations: Record<string, string> = {
  side_story: 'Побочная история',
  spin_off: 'Спин-офф',
  summary: 'Пересказ',
}

// Вход уже отсортирован по дате и прошёл возрастные фильтры.
export function franchiseLines(rows: readonly FranchiseWork[]) {
  const nodes = new Map<number, FranchiseWork[]>()
  for (const work of rows) {
    if (work.malId === null) continue
    const list = nodes.get(work.malId) ?? []
    list.push(work)
    nodes.set(work.malId, list)
  }
  const next = new Map<number, Set<number>>()
  const prev = new Map<number, Set<number>>()
  const related = new Map<number, { parent: number; label: string }[]>()
  function add(map: Map<number, Set<number>>, a: number, b: number) {
    const set = map.get(a) ?? new Set<number>()
    set.add(b)
    map.set(a, set)
  }
  for (const [id, parts] of nodes) {
    for (const { target, relation } of parts[0]?.links ?? []) {
      if (!nodes.has(target) || id === target) continue
      if (relation === 'sequel' || relation === 'prequel') {
        const [from, to] = relation === 'sequel' ? [id, target] : [target, id]
        add(next, from, to)
        add(prev, to, from)
      } else if (['side_story', 'spin_off', 'summary', 'parent_story'].includes(relation)) {
        const child = relation === 'parent_story' ? id : target
        const parent = child === id ? target : id
        const list = related.get(child) ?? []
        list.push({
          parent,
          label: relation === 'parent_story' ? 'Побочная история' : (relations[relation] ?? ''),
        })
        related.set(child, list)
      }
    }
  }

  // Не соединяем взаимоисключающие продолжения и не зацикливаемся на ошибочных связях.
  const lines: StoryGroup[] = []
  const owner = new Map<number, StoryGroup>()
  for (const [root, parts] of nodes) {
    if (prev.has(root) || owner.has(root)) continue
    const ids: number[] = []
    const seen = new Set<number>()
    let id: number | undefined = root
    while (id !== undefined && !seen.has(id)) {
      ids.push(id)
      seen.add(id)
      const choices = next.get(id)
      const child: number | undefined =
        choices?.size === 1 ? choices.values().next().value : undefined
      id = child !== undefined && prev.get(child)?.size === 1 ? child : undefined
    }
    if (ids.length === 1 && parts.length === 1) continue
    const works = ids.flatMap((key) => nodes.get(key) ?? [])
    const line = { key: 'story-' + root, label: 'Сюжет', works }
    lines.push(line)
    for (const key of ids) owner.set(key, line)
  }
  // У веток нет названий в API. Именованные циклы привязаны к корневому MAL,
  // порядок и состав каждой ветки всегда берутся из графа.
  const names: Record<number, string> = { 30: 'Оригинал', 2759: 'Rebuild' }
  for (const [i, line] of lines.entries()) {
    if (lines.length === 1) break
    const year = line.works[0]?.year
    line.label = names[line.works[0]?.malId ?? 0] ?? 'Линия ' + (i + 1) + (year ? ' · ' + year : '')
  }
  const extras: StoryGroup[] = []
  const labels = new Map<FranchiseWork, string>()
  for (const work of rows) {
    if (work.malId !== null && owner.has(work.malId)) continue
    const relation = related.get(work.malId ?? 0)?.find((edge) => owner.has(edge.parent))
    const parent = relation && owner.get(relation.parent)
    const key = parent?.key ?? 'other'
    let group = extras.find((item) => item.key === key)
    if (!group) {
      group = {
        key,
        label: parent
          ? lines.length === 1
            ? 'Дополнения к сюжету'
            : parent.label
          : 'Другие связи',
        works: [],
      }
      extras.push(group)
    }
    group.works.push(work)
    if (relation) labels.set(work, relation.label)
  }
  extras.sort((a, b) => Number(a.key === 'other') - Number(b.key === 'other'))
  return { lines, extras, labels }
}
