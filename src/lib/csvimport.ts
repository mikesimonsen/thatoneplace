import { CATEGORIES, type Category } from './types'

/** RFC 4180-ish CSV parser: quoted fields, escaped quotes, CRLF, embedded newlines. Strips a UTF-8 BOM. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], field = '', inQ = false
  const src = text.replace(/^﻿/, '')
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (inQ) {
      if (c === '"') { if (src[i + 1] === '"') { field += '"'; i++ } else inQ = false } else field += c
    } else if (c === '"') inQ = true
    else if (c === ',') { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++
      row.push(field); field = ''
      if (row.some((x) => x.trim() !== '')) rows.push(row)
      row = []
    } else field += c
  }
  row.push(field)
  if (row.some((x) => x.trim() !== '')) rows.push(row)
  return rows
}

const HEADER_ALIASES: Record<string, string[]> = {
  name: ['name', 'place', 'venue', 'venue name', 'place name'],
  city: ['city', 'location', 'town', 'area'],
  country: ['country'],
  neighborhood: ['neighborhood', 'neighbourhood', 'district'],
  date: ['date', 'when', 'visited', 'visited at', 'visited_at', 'checkin date', 'check-in date', 'created at', 'time'],
  category: ['category', 'type'],
  tags: ['tags', 'cuisine', 'tag', 'food', 'diet'],
  note: ['note', 'notes', 'shout', 'comment', 'comments'],
  companions: ['with', 'companions', 'who', 'who with'],
}

export type Column = keyof typeof HEADER_ALIASES

export function mapHeaders(header: string[]): Partial<Record<Column, number>> {
  const out: Partial<Record<Column, number>> = {}
  header.forEach((h, i) => {
    const k = h.trim().toLowerCase()
    for (const [col, names] of Object.entries(HEADER_ALIASES)) {
      if (names.includes(k) && out[col as Column] == null) out[col as Column] = i
    }
  })
  return out
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const pad = (n: number) => String(n).padStart(2, '0')
const iso = (y: number, m: number, d: number, time = '12:00:00') => `${y}-${pad(m)}-${pad(d)}T${time}+00:00`
const validYmd = (y: number, m: number, d: number) => {
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false
  const t = new Date(Date.UTC(y, m - 1, d))
  return t.getUTCMonth() === m - 1
}

/**
 * Parse a date from common formats into an ISO string (wall-clock, noon if no time given).
 * Year-only → July 1; year-month → the 1st. Ambiguous 1/2/2020 is read US-style (month first).
 */
export function parseDate(raw: string): { iso: string; precision: 'day' | 'month' | 'year' } | null {
  const s = raw.trim()
  if (!s) return null
  let m: RegExpMatchArray | null
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2}))?/))) {
    const [y, mo, d] = [+m[1], +m[2], +m[3]]
    if (!validYmd(y, mo, d)) return null
    return { iso: iso(y, mo, d, m[4] ? `${pad(+m[4])}:${m[5]}:00` : undefined), precision: 'day' }
  }
  if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/))) {
    let y = +m[3]; if (y < 100) y += y > 69 ? 1900 : 2000
    const [mo, d] = [+m[1], +m[2]]
    if (!validYmd(y, mo, d)) return null
    return { iso: iso(y, mo, d), precision: 'day' }
  }
  if ((m = s.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/))) {
    const mo = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1
    if (mo && validYmd(+m[3], mo, +m[2])) return { iso: iso(+m[3], mo, +m[2]), precision: 'day' }
    return null
  }
  if ((m = s.match(/^(\d{1,2})\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})$/))) {
    const mo = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1
    if (mo && validYmd(+m[3], mo, +m[1])) return { iso: iso(+m[3], mo, +m[1]), precision: 'day' }
    return null
  }
  if ((m = s.match(/^([A-Za-z]{3,9})\.?,?\s+(\d{4})$/))) {
    const mo = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1
    if (mo && validYmd(+m[2], mo, 1)) return { iso: iso(+m[2], mo, 1), precision: 'month' }
    return null
  }
  if ((m = s.match(/^(\d{4})-(\d{1,2})$/))) {
    if (validYmd(+m[1], +m[2], 1)) return { iso: iso(+m[1], +m[2], 1), precision: 'month' }
    return null
  }
  if ((m = s.match(/^(\d{4})$/))) {
    if (validYmd(+m[1], 7, 1)) return { iso: iso(+m[1], 7, 1), precision: 'year' }
  }
  return null
}

const CATEGORY_WORDS: Record<string, Category> = {
  restaurant: 'restaurant', food: 'restaurant', dining: 'restaurant', cafe: 'cafe', café: 'cafe', coffee: 'cafe', bakery: 'cafe',
  bar: 'bar_club', pub: 'bar_club', club: 'bar_club', nightclub: 'bar_club', 'bar / club': 'bar_club', bar_club: 'bar_club',
  hotel: 'hotel', lodging: 'hotel', museum: 'museum', gallery: 'museum', park: 'outdoors', beach: 'outdoors', trail: 'outdoors',
  trailhead: 'outdoors', outdoors: 'outdoors', attraction: 'attraction', landmark: 'attraction', sight: 'attraction',
  shop: 'shop', store: 'shop', other: 'other',
}

export function parseCategory(raw: string): Category | undefined {
  const k = raw.trim().toLowerCase()
  if (!k) return undefined
  if ((CATEGORIES as readonly string[]).includes(k)) return k as Category
  return CATEGORY_WORDS[k]
}

export interface CsvRow {
  line: number
  name: string
  city: string
  neighborhood: string
  country: string
  dateIso: string | null
  datePrecision?: 'day' | 'month' | 'year'
  category?: Category
  note: string
  companions: string[]
  tags: string[]
}

export interface ParsedCsv { rows: CsvRow[]; problems: string[] }

export function parseVisitsCsv(text: string): ParsedCsv {
  const all = parseCsv(text)
  if (all.length < 2) return { rows: [], problems: ['The file needs a header row and at least one data row.'] }
  const h = mapHeaders(all[0])
  if (h.name == null) return { rows: [], problems: ['No "name" column found. The header row should include: name, city, date (category, note, with are optional).'] }
  const get = (r: string[], c: Column) => (h[c] != null ? (r[h[c]!] ?? '').trim() : '')
  const rows: CsvRow[] = []
  const problems: string[] = []
  all.slice(1).forEach((r, i) => {
    const name = get(r, 'name')
    if (!name) return
    const d = parseDate(get(r, 'date'))
    if (!d) problems.push(`Row ${i + 2} (${name}): date "${get(r, 'date')}" not understood — skipped.`)
    rows.push({
      line: i + 2, name, city: get(r, 'city'), neighborhood: get(r, 'neighborhood'), country: get(r, 'country'),
      dateIso: d?.iso ?? null, datePrecision: d?.precision, category: parseCategory(get(r, 'category')),
      note: get(r, 'note'), companions: get(r, 'companions').split(/[;,]/).map((x) => x.trim()).filter(Boolean),
      tags: get(r, 'tags').split(/[;,]/).map((x) => x.trim()).filter(Boolean),
    })
  })
  return { rows, problems }
}

const norm = (s: string) => s.toLowerCase().replace(/['’`]/g, '').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim()

// Words that say what kind of place it is, not which place it is. Sharing only these is not a match.
const GENERIC = new Set(('the a an and of de la el le los las restaurant restaurante restaurants cafe coffee bar bistro hotel grill kitchen house club pub ' +
  'bakery shop store tavern lounge cantina taqueria pizzeria ristorante trattoria sushi market co inn at by').split(' '))

const distinctive = (tokens: string[]) => new Set(tokens.filter((t) => !GENERIC.has(t)))

/** 0..1 — how well a geocoder result name matches what we asked for. Generic words ("cafe", "bar") alone never make a match. */
export function nameSimilarity(a: string, b: string): number {
  const x = norm(a), y = norm(b)
  if (!x || !y) return 0
  if (x === y) return 1
  if (x.includes(y) || y.includes(x)) return 0.85
  const tx = x.split(' '), ty = y.split(' ')
  const dx = distinctive(tx), dy = distinctive(ty)
  if (dx.size && dy.size) {
    const inter = [...dx].filter((t) => dy.has(t)).length
    return inter / Math.max(dx.size, dy.size)
  }
  const sx = new Set(tx), sy = new Set(ty)
  return [...sx].filter((t) => sy.has(t)).length / Math.max(sx.size, sy.size)
}

export const MATCH_THRESHOLD = 0.7

export const geoKey = (name: string, city: string) => `${norm(name)}|${norm(city)}`

export const newBatchId = (d = new Date()) => `csv-${d.toISOString().slice(0, 19)}`
