import { expect, test } from 'vitest'
import { nameSimilarity } from './csvimport'
import { choose, cityAnchors, nameVariants, scoreCandidates, type Scored } from './placematch'
import type { PlaceCandidate } from './types'

const cand = (name: string, lat: number, lng: number, extra: Partial<PlaceCandidate> = {}): PlaceCandidate =>
  ({ name, lat, lng, category: 'restaurant', osmKey: 'amenity', ...extra })

test('generic words alone are not a match; real matches still are', () => {
  expect(nameSimilarity('Jandii Cafe', 'Zuni Café')).toBeLessThan(0.7)
  expect(nameSimilarity('R&G Lounge', 'Happy Lounge')).toBeLessThan(0.7)
  expect(nameSimilarity('NOVY Restaurant', 'Greens Restaurant')).toBeLessThan(0.7)
  expect(nameSimilarity('Summit Swirl', 'Summer Swirl')).toBeLessThan(0.7)
  expect(nameSimilarity('Almond and Oak', 'Almond & Oak')).toBe(1)
  expect(nameSimilarity('Tatte', 'Tatte Bakery & Cafe')).toBeGreaterThanOrEqual(0.7)
  expect(nameSimilarity('Delfina Restaurant', 'Delfina')).toBeGreaterThanOrEqual(0.7)
  expect(nameSimilarity("Philosopher's Club", 'Philosophers Club')).toBe(1)
})

test('nameVariants', () => {
  expect(nameVariants('Disco Donkey: Smash Burgers')).toEqual(['Disco Donkey: Smash Burgers', 'Disco Donkey'])
  expect(nameVariants('Rocker at The Village At Palisades Tahoe')).toContain('The Village At Palisades Tahoe')
  expect(nameVariants('Restaurante Yeji 叶记')).toContain('Restaurante Yeji')
  expect(nameVariants('Modi')).toEqual(['Modi'])
})

test('areas (neighborhoods, cities) are not venues', () => {
  const s = scoreCandidates('Bookshop West Portal', [cand('West Portal', 37.74, -122.46, { osmKey: 'place' })])
  expect(choose(s, 'San Francisco').match?.name).not.toBe('West Portal')
})

test('anchor: a match in the wrong city is rejected but offered unticked', () => {
  const sf = { lat: 37.77, lng: -122.42 }
  const all = scoreCandidates("Sam's Grill & Seafood Restaurant", [cand("Sam's Seafood & Grill", 30.4, -87.2, { city: 'Pensacola' })])
  const c = choose(all, 'San Francisco', sf)
  expect(c.use).toBe(false)
  expect(c.match?.name).toBe("Sam's Seafood & Grill")
  expect(c.note).toMatch(/far from/)
  expect(choose(all, 'San Francisco').use).toBe(true) // no anchor known: accepted as before
})

test('cityAnchors needs two confident matches', () => {
  const best = (lat: number, lng: number): Scored => ({ c: cand('x', lat, lng), sim: 1, variant: 'x' })
  const a = cityAnchors([{ cityKey: 'sf', best: best(37.7, -122.4) }, { cityKey: 'sf', best: best(37.8, -122.4) }, { cityKey: 'la', best: best(34, -118) }])
  expect(a.has('sf')).toBe(true)
  expect(a.has('la')).toBe(false)
})

test('right candidate nearest the anchor wins; weak guesses are unticked', () => {
  const sf = { lat: 37.77, lng: -122.42 }
  const all = scoreCandidates('Modi', [cand('Modi', 51.5, -0.1), cand('Modi', 37.788, -122.398)])
  expect(choose(all, 'San Francisco', sf)).toMatchObject({ use: true, match: { lat: 37.788 } })
  const weak = choose(scoreCandidates('Hacienda Norte', [cand('Hacienda Sur', 1, 1)]), '')
  expect(weak.use).toBe(false)
})
