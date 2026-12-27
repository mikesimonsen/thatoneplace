import { expect, test } from 'vitest'
import { geoKey, nameSimilarity, parseCategory, parseCsv, parseDate, parseVisitsCsv } from './csvimport'

test('parseCsv handles quotes, commas, newlines, BOM, CRLF', () => {
  const rows = parseCsv('﻿name,note\r\n"Joe, Inc","he said ""hi""\nthen left"\r\nPlain,x\r\n')
  expect(rows).toEqual([['name', 'note'], ['Joe, Inc', 'he said "hi"\nthen left'], ['Plain', 'x']])
})

test('parseDate formats', () => {
  expect(parseDate('2019-03-04')?.iso).toBe('2019-03-04T12:00:00+00:00')
  expect(parseDate('3/4/2019')?.iso).toBe('2019-03-04T12:00:00+00:00')
  expect(parseDate('3/4/19')?.iso.slice(0, 10)).toBe('2019-03-04')
  expect(parseDate('Mar 4, 2019')?.iso.slice(0, 10)).toBe('2019-03-04')
  expect(parseDate('4 March 2019')?.iso.slice(0, 10)).toBe('2019-03-04')
  expect(parseDate('March 2019')).toMatchObject({ precision: 'month' })
  expect(parseDate('2019')).toMatchObject({ precision: 'year' })
  expect(parseDate('2019-03-04 19:30')?.iso).toBe('2019-03-04T19:30:00+00:00')
  expect(parseDate('2019-02-31')).toBeNull()
  expect(parseDate('yesterday')).toBeNull()
  expect(parseDate('')).toBeNull()
})

test('parseCategory', () => {
  expect(parseCategory('Coffee')).toBe('cafe')
  expect(parseCategory('bar_club')).toBe('bar_club')
  expect(parseCategory('???')).toBeUndefined()
})

test('parseVisitsCsv maps flexible headers and reports bad dates', () => {
  const r = parseVisitsCsv('Venue,Location,When,Shout,With\nState Bird,San Francisco,6/1/2018,great,"Ann, Bob"\nOops,NYC,someday,,\n')
  expect(r.rows).toHaveLength(2)
  expect(r.rows[0]).toMatchObject({ name: 'State Bird', city: 'San Francisco', note: 'great', companions: ['Ann', 'Bob'] })
  expect(r.rows[0].dateIso).toBe('2018-06-01T12:00:00+00:00')
  expect(r.rows[1].dateIso).toBeNull()
  expect(r.problems).toHaveLength(1)
})

test('missing name column is reported', () => {
  expect(parseVisitsCsv('foo,bar\n1,2\n').problems[0]).toMatch(/name/)
})

test('nameSimilarity', () => {
  expect(nameSimilarity("Joe's Pizza", 'Joes Pizza')).toBeGreaterThan(0.6)
  expect(nameSimilarity('Blue Bottle Coffee', 'Blue Bottle')).toBeGreaterThanOrEqual(0.85)
  expect(nameSimilarity('Zuni Cafe', 'Starbucks')).toBeLessThan(0.3)
  expect(geoKey('Zuni Café', 'San Francisco')).toBe(geoKey('zuni cafe', 'san francisco'))
})

test('neighborhood and country columns', () => {
  const r = parseVisitsCsv('name,city,neighborhood,country,date,tags\nSanteria,San Francisco,Castro,United States,2026-12-04,mexican\n')
  expect(r.rows[0]).toMatchObject({ neighborhood: 'Castro', country: 'United States', tags: ['mexican'] })
})
