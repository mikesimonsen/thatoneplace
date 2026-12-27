import { expect, test } from 'vitest'
import { levenshtein, parseQuery, search, termMatch } from './search'
import type { Place, Visit } from './types'

const NOW = new Date('2026-12-26T12:00:00')
const place = (id: string, name: string, extra: Partial<Place> = {}): Place =>
  ({ id, name, lat: 1, lng: 1, category: 'restaurant', externalIds: {}, createdAt: '', ...extra })
const visit = (id: string, placeId: string, visitedAt: string, extra: Partial<Visit> = {}): Visit =>
  ({ id, placeId, visitedAt, companions: [], photoIds: [], source: 'app', createdAt: '', ...extra })

const places = [
  place('a', 'Zuni Café', { city: 'San Francisco', category: 'restaurant' }),
  place('b', 'Blue Bottle Coffee', { city: 'Oakland', category: 'cafe' }),
  place('c', 'Hotel Chelsea', { city: 'New York', neighborhood: 'Chelsea', category: 'hotel' }),
  place('d', 'Tartine', { city: 'San Francisco', category: 'cafe', tags: ['bakery', 'vegetarian'] }),
  place('e', 'Trattoria Roma', { city: 'Boston', tags: ['italian', 'pizza'] }),
]
const visits = [
  visit('1', 'a', '2018-06-10T19:00:00-07:00', { note: 'amazing roast chicken and bread salad', companions: ['Dana'] }),
  visit('2', 'b', '2023-03-02T09:00:00-08:00', { note: 'worked here all morning' }),
  visit('3', 'c', '2015-08-15T20:00:00-04:00', { companions: ['Priya', 'Sam'] }),
  visit('4', 'd', '2019-12-20T10:00:00-08:00'),
  visit('5', 'e', '2014-04-04T20:00:00-04:00'),
]
const names = (q: string) => search(q, places, visits, NOW).hits.map((h) => h.name)

test('parseQuery extracts dates, categories and terms', () => {
  const p = parseQuery('that coffee place in summer 2018 with Dana', NOW)
  expect(p.ranges).toEqual([{ from: '2018-06-01', to: '2018-08-31' }])
  expect(p.categories).toContain('cafe')
  expect(p.terms).toContain('dana')
  expect(p.terms).not.toContain('with')
  expect(parseQuery('last year', NOW).ranges[0].from).toBe('2025-01-01')
  expect(parseQuery('about 5 years ago', NOW).ranges[0]).toEqual({ from: '2020-01-01', to: '2022-12-31' })
  expect(parseQuery('in march', NOW).months).toEqual([3])
  expect(parseQuery('the 2010s', NOW).ranges[0]).toEqual({ from: '2010-01-01', to: '2019-12-31' })
  expect(parseQuery('last summer', NOW).ranges[0]).toEqual({ from: '2026-06-01', to: '2026-08-31' })
})

test('finds by note words, companion, city, name', () => {
  expect(names('chicken')[0]).toBe('Zuni Café')
  expect(names('priya')[0]).toBe('Hotel Chelsea')
  expect(names('oakland')[0]).toBe('Blue Bottle Coffee')
  expect(names('zuni')[0]).toBe('Zuni Café')
})

test('vague: combines clues', () => {
  expect(names('dinner with dana san francisco')[0]).toBe('Zuni Café')
  expect(names('hotel new york years ago')[0]).toBe('Hotel Chelsea')
  expect(names('coffee morning')[0]).toBe('Blue Bottle Coffee')
})

test('typos and accents', () => {
  expect(names('zunni')[0]).toBe('Zuni Café')
  expect(names('cafe')).toContain('Zuni Café')
  expect(levenshtein('chelsea', 'chelsae', 2)).toBe(2)
  expect(termMatch('chelse', ['hotel', 'chelsea'], 'hotel chelsea')).toBeGreaterThan(0)
})

test('date-only search filters; dates with terms only boost', () => {
  expect(names('2019')).toEqual(['Tartine'])
  expect(names('san francisco 2019')[0]).toBe('Tartine') // both SF places match text; 2019 boosts Tartine
  expect(names('san francisco 2019')).toContain('Zuni Café') // wrong-year memory still found
})

test('nothing matched → empty', () => {
  expect(names('xylophone')).toEqual([])
  expect(names('   ')).toEqual([])
})

test('searches cuisine / diet tags', () => {
  expect(names('italian')[0]).toBe('Trattoria Roma')
  expect(names('vegetarian')[0]).toBe('Tartine')
  expect(names('italian dinner boston')[0]).toBe('Trattoria Roma')
})
