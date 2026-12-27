import { expect, test } from 'vitest'
import { parseReverse } from './geo'

test('parseReverse includes street address', () => {
  expect(parseReverse([{ properties: { street: 'Market Street', housenumber: '2272', city: 'San Francisco' } }]).address).toBe('2272 Market Street')
})

test('parseReverse picks city, neighborhood, country', () => {
  expect(parseReverse([{ properties: { city: 'New York', district: 'Tribeca', country: 'United States' } }]))
    .toEqual({ city: 'New York', neighborhood: 'Tribeca', country: 'United States' })
  expect(parseReverse([{ properties: { county: 'Marin County', country: 'United States' } }]).city).toBe('Marin County')
  expect(parseReverse([])).toEqual({})
})
