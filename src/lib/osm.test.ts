import { describe, expect, test } from 'vitest'
import { categoryFromTags, haversineM, parseNominatim, parseOverpass, parsePhoton, photonLabel } from './osm'
import { localInputToIso, parseCompanions } from './visits'

describe('categoryFromTags', () => {
  test('maps common tags', () => {
    expect(categoryFromTags({ amenity: 'restaurant' })).toBe('restaurant')
    expect(categoryFromTags({ amenity: 'pub' })).toBe('bar_club')
    expect(categoryFromTags({ tourism: 'hotel' })).toBe('hotel')
    expect(categoryFromTags({ tourism: 'museum' })).toBe('museum')
    expect(categoryFromTags({ leisure: 'park' })).toBe('outdoors')
    expect(categoryFromTags({ natural: 'beach' })).toBe('outdoors')
    expect(categoryFromTags({ highway: 'trailhead' })).toBe('outdoors')
    expect(categoryFromTags({ tourism: 'attraction' })).toBe('attraction')
    expect(categoryFromTags({ shop: 'books' })).toBe('shop')
    expect(categoryFromTags({ foo: 'bar' })).toBe('other')
  })
})

describe('haversineM', () => {
  test('about 111km per degree latitude', () => {
    expect(Math.round(haversineM(0, 0, 1, 0) / 1000)).toBe(111)
  })
})

describe('parseOverpass', () => {
  test('drops unnamed, sorts by distance, uses center for ways', () => {
    const r = parseOverpass([
      { type: 'node', id: 1, lat: 40.001, lon: -74, tags: { name: 'Far', amenity: 'cafe' } },
      { type: 'node', id: 2, lat: 40, lon: -74, tags: { amenity: 'cafe' } },
      { type: 'way', id: 3, center: { lat: 40.0001, lon: -74 }, tags: { name: 'Near', amenity: 'bar', cuisine: 'pub_food;burger', 'addr:housenumber': '5', 'addr:street': 'Main St' } },
    ], 40, -74)
    expect(r.map((c) => c.name)).toEqual(['Near', 'Far'])
    expect(r[0].osmId).toBe('way/3')
    expect(r[0].address).toBe('5 Main St')
    expect(r[0].category).toBe('bar_club')
    expect(r[0].tags).toEqual(['pub food', 'burger'])
  })
})

describe('parsePhoton', () => {
  test('maps feature', () => {
    const r = parsePhoton([{ geometry: { coordinates: [-74, 40.7] }, properties: { name: 'Joe', osm_type: 'N', osm_id: 9, osm_key: 'amenity', osm_value: 'restaurant', city: 'NYC' } }])
    expect(r[0]).toMatchObject({ name: 'Joe', lat: 40.7, lng: -74, category: 'restaurant', osmId: 'node/9', city: 'NYC' })
  })
})

describe('helpers', () => {
  test('parseCompanions', () => expect(parseCompanions(' Ann, ,Bob ')).toEqual(['Ann', 'Bob']))
  test('localInputToIso keeps wall-clock time and adds an offset', () => {
    const iso = localInputToIso('2025-03-04T19:30')
    expect(iso.startsWith('2025-03-04T19:30:00')).toBe(true)
    expect(iso).toMatch(/[+-]\d\d:\d\d$/)
  })
})

test('photonLabel joins distinct parts', () => {
  expect(photonLabel({ name: 'Canela', street: 'Market Street', housenumber: '2272', city: 'San Francisco', country: 'United States' })).toBe('Canela, 2272 Market Street, San Francisco, United States')
  expect(photonLabel({ name: 'Paris', city: 'Paris', country: 'France' })).toBe('Paris, France')
})

test('parseNominatim maps a venue result', () => {
  const r = parseNominatim([{ lat: '37.7', lon: '-122.4', name: 'Zuni Café', class: 'amenity', type: 'restaurant', osm_type: 'node', osm_id: 5,
    address: { house_number: '1658', road: 'Market Street', city: 'San Francisco', country: 'United States' } }, { lat: '1', lon: '2' }])
  expect(r).toHaveLength(1)
  expect(r[0]).toMatchObject({ name: 'Zuni Café', lat: 37.7, lng: -122.4, category: 'restaurant', osmKey: 'amenity', osmId: 'node/5', city: 'San Francisco', address: '1658 Market Street' })
})
