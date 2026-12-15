import { expect, it, vi } from 'vitest'

async function setup(owner: number | null) {
  vi.resetModules()
  const { installMockBridge } = await import('./mocks/bridge-module')
  const { bridge } = installMockBridge()
  const collection = await import('@/core/collection')
  const { emptySnapshot, readSnapshot } = await import('@/core/snapshot')
  const { setShellSigned } = await import('@/api/anilist')
  await bridge.storage.set('AM_SNAPSHOT', {
    ...emptySnapshot(),
    userId: owner,
    entries: [collection.blankEntry(101, 1000)],
  })
  return { collection, readSnapshot, setShellSigned, query: vi.spyOn(bridge.anilist, 'query') }
}

function response(data: unknown) {
  return {
    status: 200,
    statusText: 'OK',
    ok: true,
    headers: {},
    text: JSON.stringify({ data }),
    url: 'https://graphql.anilist.co',
  }
}

it('импортирует публичный список по нику без подписи и сохраняет владельца локального списка', async () => {
  const { collection, readSnapshot, setShellSigned, query } = await setup(42)
  setShellSigned(true)
  const entry = {
    mediaId: 102,
    status: 'CURRENT',
    progress: 5,
    score: 8.5,
    updatedAt: 200,
    startedAt: { year: 2026, month: 8, day: 1 },
  }
  query.mockResolvedValue(response({
    MediaListCollection: { lists: [
      { entries: [{ ...entry, progress: 4, updatedAt: 199 }] },
      { entries: [entry] },
    ] },
  }))

  const result = await collection.pullFromAniListByNick('  public-nick  ', 'merge')

  expect(query).toHaveBeenCalledTimes(1)
  const [body, signed] = query.mock.calls[0]!
  expect(signed).toBe(false)
  expect(JSON.parse(body)).toMatchObject({
    query: expect.stringContaining('userName: $userName'),
    variables: { userName: 'public-nick' },
  })
  expect(result).toMatchObject({ added: 1, total: 2 })
  expect(collection.getEntry(102)).toMatchObject({ progress: 5, score10: 8.5, startedAt: '2026-08-01' })
  expect((await readSnapshot()).userId).toBe(42)
})

it('при замене оставляет локальный список на месте, если публичных записей нет', async () => {
  const { collection, readSnapshot, query } = await setup(null)
  query.mockResolvedValue(response({ MediaListCollection: { lists: [] } }))

  await expect(collection.pullFromAniListByNick('private-nick', 'replace')).rejects.toThrow(
    'В открытом списке AniList нет доступных записей.',
  )
  expect(collection.getEntry(101)?.mediaId).toBe(101)
  expect((await readSnapshot()).entries.map((entry) => entry.mediaId)).toEqual([101])

  query.mockResolvedValue(response({ MediaListCollection: { lists: [{ entries: [{ mediaId: 103 }] }] } }))
  await expect(collection.pullFromAniListByNick('public-nick', 'replace')).resolves.toMatchObject({
    mode: 'replace',
    total: 1,
  })
  expect((await readSnapshot()).entries.map((entry) => entry.mediaId)).toEqual([103])
})
