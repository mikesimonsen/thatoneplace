import { expect, test } from 'vitest'
import { parseFsq } from './fsq'
import { classifyPlaceType } from './placetype'

test('classifyPlaceType', () => {
  expect(classifyPlaceType('French Restaurant')).toEqual({ category: 'restaurant', tags: ['french'] })
  expect(classifyPlaceType('New American Restaurant').tags).toEqual(['american'])
  expect(classifyPlaceType('Cocktail Bar')).toEqual({ category: 'bar_club', tags: ['cocktails'] })
  expect(classifyPlaceType('Sports Bar').category).toBe('bar_club')
  expect(classifyPlaceType('Art Museum')).toEqual({ category: 'museum', tags: ['art'] })
  expect(classifyPlaceType('Boutique Hotel').category).toBe('hotel')
  expect(classifyPlaceType('National Park').category).toBe('outdoors')
  expect(classifyPlaceType('Bookstore').category).toBe('shop')
  expect(classifyPlaceType('Dentist').category).toBe('other')
  expect(classifyPlaceType('').category).toBe('other')
})

test('parseFsq handles the current and the older response shapes', () => {
  const r = parseFsq([
    { fsq_place_id: 'a1', name: 'Zuni Café', latitude: 37.77, longitude: -122.42, categories: [{ name: 'American Restaurant' }], location: { address: '1658 Market St', locality: 'San Francisco', country: 'US' }, distance: 120 },
    { fsq_id: 'b2', name: 'Old Shape', geocodes: { main: { latitude: 1, longitude: 2 } }, categories: [{ label: 'Dining and Drinking > Café' }] },
    { name: 'No coords' },
  ])
  expect(r).toHaveLength(2)
  expect(r[0]).toMatchObject({ name: 'Zuni Café', fsqId: 'a1', category: 'restaurant', tags: ['american'], city: 'San Francisco', distanceM: 120 })
  expect(r[1]).toMatchObject({ fsqId: 'b2', lat: 1, lng: 2, category: 'cafe' })
})
