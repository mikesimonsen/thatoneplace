import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { db } from './db'
import { deleteBatch, importEntries, listBatches, type ImportEntry } from './batches'
import { addVisit } from './visits'

beforeEach(async () => { await db.places.clear(); await db.visits.clear(); await db.photos.clear() })

const cand = { name: 'Zuni Cafe', lat: 37.77, lng: -122.42, category: 'restaurant' as const, osmId: 'node/1', city: 'San Francisco' }
const e = (visitedAt: string, place: ImportEntry['place'] = cand, name = 'Zuni Cafe'): ImportEntry =>
  ({ name, visitedAt, companions: [], place })

test('imports, groups repeat visits onto one place, skips same-day duplicates', async () => {
  const r = await importEntries([e('2018-01-01T12:00:00+00:00'), e('2019-05-05T12:00:00+00:00'), e('2019-05-05T12:00:00+00:00')], 'b1')
  expect(r).toEqual({ visits: 2, newPlaces: 1, duplicates: 1 })
  expect(await db.places.count()).toBe(1)
})

test('unmatched rows import without a location', async () => {
  await importEntries([e('2018-01-01T12:00:00+00:00', null, 'Mystery Diner')], 'b1')
  const p = (await db.places.toArray())[0]
  expect([p.name, p.lat, p.lng]).toEqual(['Mystery Diner', 0, 0])
})

test('deleting a batch removes its visits and orphaned places but keeps real check-ins', async () => {
  const real = await addVisit({ place: cand, visitedAt: '2024-01-01T10:00:00-08:00', companions: [], photos: [] })
  await importEntries([e('2018-01-01T12:00:00+00:00'), e('2017-01-01T12:00:00+00:00', { ...cand, name: 'Other', osmId: 'node/2', lat: 40, lng: -74 }, 'Other')], 'b1')
  expect((await listBatches())[0]).toMatchObject({ id: 'b1', count: 2 })
  expect(await deleteBatch('b1')).toBe(2)
  expect(await db.visits.count()).toBe(1)
  expect((await db.visits.toArray())[0].id).toBe(real.id)
  expect(await db.places.count()).toBe(1) // 'Other' was orphaned and removed; Zuni stays (real visit)
  expect(await listBatches()).toEqual([])
})

test('neighborhood is saved on new places', async () => {
  await importEntries([{ ...e('2018-01-01T12:00:00+00:00', null, 'Castro Cafe'), neighborhood: 'Castro', city: 'San Francisco' }], 'b1')
  expect((await db.places.toArray())[0]).toMatchObject({ neighborhood: 'Castro', city: 'San Francisco' })
})
