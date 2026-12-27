import { expect, test } from 'vitest'
import { buildPins } from './mapdata'
import type { Place, Visit } from './types'

const place = (id: string, category: Place['category'], lat = 40, lng = -74): Place =>
  ({ id, name: id, lat, lng, category, externalIds: {}, createdAt: '' })
const visit = (id: string, placeId: string, visitedAt: string): Visit =>
  ({ id, placeId, visitedAt, companions: [], photoIds: [], source: 'app', createdAt: '' })

const places = [place('a', 'restaurant'), place('b', 'hotel'), place('c', 'cafe', 0, 0)]
const visits = [
  visit('1', 'a', '2015-05-01T12:00:00-04:00'), visit('2', 'a', '2022-01-01T12:00:00-05:00'),
  visit('3', 'b', '2019-07-01T12:00:00+02:00'), visit('4', 'c', '2020-01-01T12:00:00Z'),
]

test('one pin per place with count and latest date; skips places without location', () => {
  const pins = buildPins(places, visits, { categories: new Set() })
  expect(pins.map((p) => p.properties.placeId).sort()).toEqual(['a', 'b'])
  const a = pins.find((p) => p.properties.placeId === 'a')!
  expect(a.properties.count).toBe(2)
  expect(a.properties.last).toBe('2022-01-01T12:00:00-05:00')
})
test('category and year filters', () => {
  expect(buildPins(places, visits, { categories: new Set(['hotel']) }).length).toBe(1)
  const f = buildPins(places, visits, { categories: new Set(), fromYear: 2018 })
  expect(f.find((p) => p.properties.placeId === 'a')!.properties.count).toBe(1)
  expect(buildPins(places, visits, { categories: new Set(), toYear: 2016 }).map((p) => p.properties.placeId)).toEqual(['a'])
})
