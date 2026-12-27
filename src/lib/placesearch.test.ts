import { expect, test } from 'vitest'
import { nameRegex } from './osm'
import { cityCenters, dedupeCandidates, nameTier, rankCandidates, searchSaved } from './placesearch'
import type { Place, PlaceCandidate, Visit } from './types'

const place = (id: string, name: string, extra: Partial<Place> = {}): Place =>
  ({ id, name, lat: 37.77, lng: -122.42, category: 'restaurant', externalIds: {}, createdAt: '2020-01-01', ...extra })
const visit = (id: string, placeId: string, visitedAt: string): Visit =>
  ({ id, placeId, visitedAt, companions: [], photoIds: [], source: 'app', createdAt: '' })
const cand = (name: string, extra: Partial<PlaceCandidate> = {}): PlaceCandidate => ({ name, lat: 37.77, lng: -122.42, category: 'restaurant', ...extra })

test('nameTier orders exact < prefix < word-prefix < contains', () => {
  expect(nameTier('canela', 'Canela')).toBe(0)
  expect(nameTier('canela', 'Canela Bistro')).toBe(1)
  expect(nameTier('bistro', 'Canela Bistro')).toBe(2)
  expect(nameTier('anel', 'Canela Bistro')).toBe(3)
  expect(nameTier('canel', 'Canéla')).toBe(1) // accents ignored
  expect(nameTier('zzz', 'Canela')).toBe(9)
})

test('partial "canela" ranks nearer Canela above a faraway exact one only within same tier', () => {
  const r = rankCandidates('canela', [
    cand('Canela Cantina', { distanceM: 9000 }), cand('Canela Bistro', { distanceM: 500 }), cand('Canela', { distanceM: 8000000 }), cand('Pancanela Foods', { distanceM: 10 }),
  ])
  expect(r.map((c) => c.name)).toEqual(['Canela', 'Canela Bistro', 'Canela Cantina', 'Pancanela Foods'])
})

test('rankCandidates keeps everything when nothing matches the text', () => {
  expect(rankCandidates('xyz', [cand('A'), cand('B')]).length).toBe(2)
})

test('searchSaved finds your own places instantly, with visit counts', () => {
  const places = [place('1', 'Canela Bistro', { city: 'San Francisco' }), place('2', 'Zuni')]
  const r = searchSaved('canel', places, [visit('a', '1', '2019-01-01'), visit('b', '1', '2021-05-05')])
  expect(r).toHaveLength(1)
  expect(r[0].saved).toMatchObject({ placeId: '1', visits: 2, last: '2021-05-05' })
})

test('dedupe by osm id or same name nearby', () => {
  const r = dedupeCandidates([cand('Canela', { osmId: 'node/1' }), cand('Canela', { osmId: 'node/1' }), cand('Canela', { lat: 37.7701 }), cand('Canela', { lat: 40 })])
  expect(r).toHaveLength(2)
})

test('cityCenters: most recently visited city first', () => {
  const places = [place('1', 'A', { city: 'Lisbon', lat: 38.7, lng: -9.1 }), place('2', 'B', { city: 'San Francisco' }), place('3', 'C', { city: 'Lisbon', lat: 38.71, lng: -9.12 })]
  const c = cityCenters(places, [visit('a', '1', '2022-01-01'), visit('b', '2', '2024-01-01'), visit('c', '3', '2022-02-01')])
  expect(c.map((x) => x.city)).toEqual(['San Francisco', 'Lisbon'])
  expect(c[1].visits).toBe(2)
})

test('nameRegex is partial and accent tolerant', () => {
  const re = new RegExp(nameRegex('canel'), 'i')
  expect(re.test('Canéla Bistro')).toBe(true)
  expect(re.test('Pancanela')).toBe(true)
  expect(re.test('Zuni')).toBe(false)
  expect(new RegExp(nameRegex('joes pizza'), 'i').test("Joe's Pizza")).toBe(true)
})
