import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { zipSync, strToU8 } from 'fflate'
import { db } from './db'
import { buildExport, mergeExport, parseExport, toCsv, ImportError } from './backup'
import type { Place, Visit } from './types'

const place: Place = { id: 'p1', name: 'Joe, "The" Cafe', lat: 40, lng: -74, category: 'cafe', externalIds: {}, createdAt: 'x' }
const visit: Visit = { id: 'v1', placeId: 'p1', visitedAt: '2020-01-02T10:00:00-05:00', note: 'line1\nline2', companions: ['Ann', 'Bob'], photoIds: ['ph1'], source: 'app', createdAt: 'x' }

beforeEach(async () => { await db.places.clear(); await db.visits.clear(); await db.photos.clear() })

test('csv escapes commas, quotes, newlines', () => {
  const csv = toCsv([place], [visit])
  expect(csv).toContain('"Joe, ""The"" Cafe"')
  expect(csv).toContain('"line1\nline2"')
})

test('export → wipe → import round-trips, incl. photo bytes; re-import is idempotent', async () => {
  await db.places.add(place); await db.visits.add(visit)
  await db.photos.add({ id: 'ph1', visitId: 'v1', blob: new Blob([new Uint8Array([1, 2, 3, 4])]), width: 2, height: 2 })
  const { blob, counts } = await buildExport()
  expect(counts).toEqual({ places: 1, visits: 1, photos: 1 })
  const bytes = new Uint8Array(await new Response(blob).arrayBuffer())

  await db.places.clear(); await db.visits.clear(); await db.photos.clear()
  const { data, photoBytes } = parseExport(bytes)
  const s1 = await mergeExport(data, photoBytes)
  expect(s1).toMatchObject({ places: 1, visits: 1, photos: 1 })
  expect((await db.visits.get('v1'))?.note).toBe('line1\nline2')
  expect(Array.from(photoBytes.get('ph1')!)).toEqual([1, 2, 3, 4])

  const s2 = await mergeExport(data, photoBytes)
  expect(s2).toMatchObject({ places: 0, visits: 0, photos: 0, skippedVisits: 1 })
  expect(await db.visits.count()).toBe(1)
})

test('rejects non-exports and newer schemas', () => {
  expect(() => parseExport(new Uint8Array([1, 2, 3]))).toThrow(ImportError)
  expect(() => parseExport(zipSync({ 'x.txt': strToU8('hi') }))).toThrow(/data.json/)
  const newer = zipSync({ 'data.json': strToU8(JSON.stringify({ app: 'thatoneplace', schemaVersion: 99, places: [], visits: [] })) })
  expect(() => parseExport(newer)).toThrow(/newer/)
})
