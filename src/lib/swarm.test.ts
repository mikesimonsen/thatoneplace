import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { zipSync, strToU8 } from 'fflate'
import { db } from './db'
import { guessCategory, importSwarm, parseSwarm, planSwarm, swarmTime, type Shrink } from './swarm'
import { deleteBatch, importEntries } from './batches'

beforeEach(async () => { await db.places.clear(); await db.visits.clear(); await db.photos.clear() })

const shrink: Shrink = async (blob) => ({ blob, width: 10, height: 10 })
const checkin = (id: string, createdAt: string, lat = 37.77, lng = -122.42, extra: object = {}) =>
  ({ id, createdAt, timeZoneOffset: -420, lat, lng, venue: { id: 'v1', name: 'Zuni Cafe' }, ...extra })
const zip = (items: object[]) => zipSync({
  'checkins1.json': strToU8(JSON.stringify({ items })),
  'photos1.json': strToU8(JSON.stringify({ items: [{ id: 'p1', suffix: '/a.jpg', relatedItemUrl: 'https://www.swarmapp.com/checkin/c1' }] })),
  'pix/a.jpg': new Uint8Array([1, 2, 3]),
  'users.json': strToU8('not even json'),
})
const three = [
  checkin('c1', '2019-03-05 03:30:00.000000', 37.77, -122.42, { shout: 'roast chicken' }),
  checkin('c2', '2019-03-05 04:00:00.000000'),
  checkin('c3', '2020-01-01 20:00:00.000000', 40.7, -74), // checked in from far away
  { id: 'c4', createdAt: '2020-01-02 20:00:00.000000', lat: 1, lng: 1 },
]

test('local time keeps the venue offset', () => {
  expect(swarmTime('2019-03-05 03:30:00.000000', -420)).toBe('2019-03-04T20:30:00-07:00')
  expect(swarmTime('2019-03-05 23:30:00.000000', 330)).toBe('2019-03-06T05:00:00+05:30')
})

test('categories are only guessed from whole words', () => {
  expect([guessCategory('Zuni Cafe'), guessCategory('Parker & Barnes'), guessCategory('Dolores Park')]).toEqual(['cafe', 'other', 'outdoors'])
})

test('imports visits, one place per venue, with notes and photos; venueless skipped', async () => {
  const data = parseSwarm(zip(three))
  expect(data.noVenue).toBe(1)
  expect(await importSwarm(data, 'swarm-1', shrink)).toEqual({ visits: 3, newPlaces: 1, photos: 1, badPhotos: 0 })
  const [place] = await db.places.toArray()
  expect([place.lat, place.externalIds.fsq]).toEqual([37.77, 'v1'])
  expect(await db.visits.get('swarm-c1')).toMatchObject({ note: 'roast chicken', photoIds: ['swarm-p1'], source: 'swarm-import' })
})

test('importing again adds nothing, and the batch can be undone', async () => {
  const data = parseSwarm(zip(three))
  await importSwarm(data, 'swarm-1', shrink)
  expect((await importSwarm(data, 'swarm-2', shrink)).visits).toBe(0)
  expect(await deleteBatch('swarm-1')).toBe(3)
  expect([await db.places.count(), await db.photos.count()]).toEqual([0, 0])
})

test('reuses a CSV place, pins it, and skips the day already entered', async () => {
  await importEntries([{ name: 'Zuni Café', visitedAt: '2019-03-04T12:00:00+00:00', companions: [], place: null }], 'csv-1')
  const data = parseSwarm(zip(three))
  expect(await planSwarm(data)).toMatchObject({ overlap: 2, newPlaces: 0 })
  await importSwarm(data, 'swarm-1', shrink)
  const places = await db.places.toArray()
  expect(places.map((p) => p.lat)).toEqual([37.77])
  expect(await db.visits.count()).toBe(2)
})
