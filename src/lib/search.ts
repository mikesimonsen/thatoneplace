import { CATEGORY_LABELS, type Category, type Place, type Visit } from './types'

const STOP = new Set(('a an the i we us you me my our was were is are am be been to of in on at by for with and or but that this those these there here ' +
  'one some any place places spot went go been when where what which who whom about near around from into out up it its they them he she her his ' +
  'remember think maybe something somewhere kinda sorta like really very just also ago').split(' '))

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const MONTH_ABBR: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 }

const CATEGORY_HINTS: Record<string, Category> = {
  restaurant: 'restaurant', dinner: 'restaurant', lunch: 'restaurant', brunch: 'restaurant', food: 'restaurant', eat: 'restaurant', ate: 'restaurant',
  cafe: 'cafe', coffee: 'cafe', bakery: 'cafe', breakfast: 'cafe',
  bar: 'bar_club', pub: 'bar_club', drinks: 'bar_club', cocktail: 'bar_club', cocktails: 'bar_club', club: 'bar_club', nightclub: 'bar_club', beer: 'bar_club', wine: 'bar_club',
  hotel: 'hotel', hostel: 'hotel', stayed: 'hotel', lodging: 'hotel', motel: 'hotel',
  museum: 'museum', gallery: 'museum', exhibit: 'museum',
  park: 'outdoors', beach: 'outdoors', hike: 'outdoors', hiking: 'outdoors', trail: 'outdoors', trailhead: 'outdoors', outdoors: 'outdoors', garden: 'outdoors',
  shop: 'shop', store: 'shop', shopping: 'shop', bookstore: 'shop',
}

export interface DateRange { from: string; to: string } // inclusive, 'YYYY-MM-DD'

export interface ParsedQuery {
  terms: string[]
  ranges: DateRange[]
  months: number[]
  categories: Category[]
  explain: string[]
}

const pad = (n: number) => String(n).padStart(2, '0')
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate()
const monthRange = (y: number, m: number): DateRange => ({ from: ymd(y, m, 1), to: ymd(y, m, lastDay(y, m)) })
const yearRange = (y: number): DateRange => ({ from: ymd(y, 1, 1), to: ymd(y, 12, 31) })

export const norm = (s: string) =>
  s.toLowerCase().replace(/['’`]/g, '').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim()

type Season = 'spring' | 'summer' | 'fall' | 'winter'
const SEASONS: Record<string, Season> = { spring: 'spring', summer: 'summer', fall: 'fall', autumn: 'fall', winter: 'winter' }

function seasonRange(s: Season, year: number): DateRange {
  switch (s) {
    case 'spring': return { from: ymd(year, 3, 1), to: ymd(year, 5, 31) }
    case 'summer': return { from: ymd(year, 6, 1), to: ymd(year, 8, 31) }
    case 'fall': return { from: ymd(year, 9, 1), to: ymd(year, 11, 30) }
    case 'winter': return { from: ymd(year - 1, 12, 1), to: ymd(year, 2, lastDay(year, 2)) }
  }
}

/** The most recent season that has already ended (or is in progress), as a year for seasonRange. */
function lastSeasonYear(s: Season, now: Date): number {
  const y = now.getFullYear(), m = now.getMonth() + 1
  const startMonth = { spring: 3, summer: 6, fall: 9, winter: 12 }[s]
  if (s === 'winter') return m >= 12 ? y + 1 : m <= 2 ? y : y
  return m >= startMonth ? y - (m > startMonth + 2 ? 0 : 1) : y - 1
}

export function parseQuery(q: string, now = new Date()): ParsedQuery {
  const out: ParsedQuery = { terms: [], ranges: [], months: [], categories: [], explain: [] }
  let s = ' ' + norm(q) + ' '
  const take = (re: RegExp, fn: (m: RegExpMatchArray) => void) => {
    const m = s.match(re)
    if (m) { fn(m); s = s.replace(re, ' ') }
  }
  const cy = now.getFullYear()

  take(/ (\d{1,2}) years? ago /, (m) => { const n = +m[1]; out.ranges.push({ from: ymd(cy - n - 1, 1, 1), to: ymd(cy - n + 1, 12, 31) }); out.explain.push(`~${n} years ago`) })
  take(/ (?:a )?long time ago /, () => { out.ranges.push({ from: '1990-01-01', to: ymd(cy - 3, 12, 31) }); out.explain.push('more than 3 years ago') })
  take(/ (?:a few|several|some) years ago /, () => { out.ranges.push({ from: ymd(cy - 6, 1, 1), to: ymd(cy - 2, 12, 31) }); out.explain.push('a few years ago') })
  take(/ last year /, () => { out.ranges.push(yearRange(cy - 1)); out.explain.push(String(cy - 1)) })
  take(/ this year /, () => { out.ranges.push(yearRange(cy)); out.explain.push(String(cy)) })
  take(/ last month /, () => {
    const d = new Date(cy, now.getMonth() - 1, 1)
    out.ranges.push(monthRange(d.getFullYear(), d.getMonth() + 1)); out.explain.push('last month')
  })
  take(/ last (spring|summer|fall|autumn|winter) /, (m) => {
    const se = SEASONS[m[1]]; const y = lastSeasonYear(se, now)
    out.ranges.push(seasonRange(se, y)); out.explain.push(`last ${m[1]}`)
  })
  take(/ ((?:19|20)\d0)s /, (m) => { const y = +m[1]; out.ranges.push({ from: ymd(y, 1, 1), to: ymd(y + 9, 12, 31) }); out.explain.push(`${y}s`) })

  // season + year, month + year
  s = s.replace(/ (spring|summer|fall|autumn|winter) (?:of )?((?:19|20)\d{2}) /g, (_x, se: string, y: string) => {
    out.ranges.push(seasonRange(SEASONS[se], +y)); out.explain.push(`${se} ${y}`); return ' '
  })
  s = s.replace(/ ([a-z]{3,9}) ((?:19|20)\d{2}) /g, (x, mo: string, y: string) => {
    const idx = MONTHS.indexOf(mo) >= 0 ? MONTHS.indexOf(mo) + 1 : MONTH_ABBR[mo]
    if (!idx) return x
    out.ranges.push(monthRange(+y, idx)); out.explain.push(`${MONTHS[idx - 1]} ${y}`); return ' '
  })
  s = s.replace(/ ((?:19|20)\d{2}) /g, (_x, y: string) => { out.ranges.push(yearRange(+y)); out.explain.push(y); return ' ' })
  s = s.replace(/ (spring|summer|fall|autumn|winter) /g, (_x, se: string) => {
    const months = { spring: [3, 4, 5], summer: [6, 7, 8], fall: [9, 10, 11], winter: [12, 1, 2] }[SEASONS[se]]
    out.months.push(...months); out.explain.push(se); return ' '
  })
  s = s.replace(/ (?:in |last |this )?(january|february|march|april|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec) /g, (_x, mo: string) => {
    const idx = MONTHS.indexOf(mo) >= 0 ? MONTHS.indexOf(mo) + 1 : MONTH_ABBR[mo]
    out.months.push(idx); out.explain.push(MONTHS[idx - 1]); return ' '
  })
  s = s.replace(/ (?:in|last|this) may /g, () => { out.months.push(5); out.explain.push('may'); return ' ' })

  for (const t of s.split(' ').filter(Boolean)) {
    if (STOP.has(t)) continue
    const cat = CATEGORY_HINTS[t]
    if (cat && !out.categories.includes(cat)) { out.categories.push(cat); out.explain.push(CATEGORY_LABELS[cat]) }
    out.terms.push(t)
  }
  return out
}

export function levenshtein(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    let rowMin = i
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      rowMin = Math.min(rowMin, cur[j])
    }
    if (rowMin > max) return max + 1
    prev = cur
  }
  return prev[b.length]
}

/** How well a query term matches a field's words: 1 exact, .8 prefix, .6 substring, .5 close spelling, else 0. */
export function termMatch(term: string, fieldWords: string[], fieldNorm: string): number {
  let best = 0
  for (const w of fieldWords) {
    if (w === term) return 1
    if (term.length >= 3 && w.startsWith(term)) best = Math.max(best, 0.8)
    else if (term.length >= 4 && w.includes(term)) best = Math.max(best, 0.6)
    else if (term.length >= 5) {
      const d = levenshtein(term, w, term.length >= 8 ? 2 : 1)
      if (d <= (term.length >= 8 ? 2 : 1)) best = Math.max(best, d === 1 ? 0.5 : 0.4)
    }
  }
  if (best === 0 && term.length >= 4 && fieldNorm.includes(term)) best = 0.5
  return best
}

export interface SearchHit {
  placeId: string
  visitId: string
  name: string
  city?: string
  category: Category
  tags: string[]
  count: number
  bestDate: string
  note?: string
  companions: string[]
  score: number
}

const W = { name: 5, tags: 4.5, companions: 4, place: 3, category: 2, note: 2, address: 1.5 }

interface Fields { words: string[]; norm: string }
const mk = (s: string | undefined): Fields => { const n = norm(s ?? ''); return { words: n ? n.split(' ') : [], norm: n } }

export function search(q: string, places: Place[], visits: Visit[], now = new Date()): { hits: SearchHit[]; parsed: ParsedQuery } {
  const parsed = parseQuery(q, now)
  const byPlace = new Map<string, Visit[]>()
  for (const v of visits) byPlace.set(v.placeId, [...(byPlace.get(v.placeId) ?? []), v])
  const hasTerms = parsed.terms.length > 0
  const hasDate = parsed.ranges.length > 0 || parsed.months.length > 0
  if (!hasTerms && !hasDate) return { hits: [], parsed }

  const inRange = (d: string) => parsed.ranges.some((r) => d >= r.from && d <= r.to)
  const nearRange = (d: string) => parsed.ranges.some((r) => d >= shiftYear(r.from, -1) && d <= shiftYear(r.to, 1))
  const monthOk = (d: string) => parsed.months.includes(+d.slice(5, 7))

  const hits: SearchHit[] = []
  for (const p of places) {
    const vs = byPlace.get(p.id)
    if (!vs?.length) continue
    const name = mk(p.name)
    const placeF = mk([p.city, p.neighborhood, p.country].filter(Boolean).join(' '))
    const addr = mk(p.address)
    const cat = mk(CATEGORY_LABELS[p.category])
    const tagF = mk((p.tags ?? []).join(' '))

    let best: { v: Visit; score: number } | null = null
    for (const v of vs) {
      const comp = mk(v.companions.join(' '))
      const note = mk(v.note)
      let score = 0, matched = 0
      for (const t of parsed.terms) {
        const parts = [
          termMatch(t, name.words, name.norm) * W.name, termMatch(t, tagF.words, tagF.norm) * W.tags, termMatch(t, comp.words, comp.norm) * W.companions,
          termMatch(t, placeF.words, placeF.norm) * W.place, termMatch(t, cat.words, cat.norm) * W.category,
          termMatch(t, note.words, note.norm) * W.note, termMatch(t, addr.words, addr.norm) * W.address,
        ]
        const m = Math.max(...parts)
        if (m > 0) { matched++; score += m + (parts.filter((x) => x > 0).length - 1) * 0.3 }
      }
      if (hasTerms) {
        if (matched === 0) continue
        score += (matched / parsed.terms.length) * 3 // reward matching more of what was typed
      }
      const d = v.visitedAt.slice(0, 10)
      if (hasDate) {
        const dateOk = (!parsed.ranges.length || inRange(d)) && (!parsed.months.length || monthOk(d))
        if (dateOk) score += 4
        else if (!hasTerms) continue // date-only search: must match
        else if (parsed.ranges.length && nearRange(d)) score += 1.5 // memory is fuzzy: near misses still count a bit
      }
      if (parsed.categories.includes(p.category)) score += 3
      if (!best || score > best.score) best = { v, score }
    }
    if (best) {
      hits.push({
        placeId: p.id, visitId: best.v.id, name: p.name, city: p.city ?? p.neighborhood, category: p.category, tags: p.tags ?? [],
        count: vs.length, bestDate: best.v.visitedAt, note: best.v.note, companions: best.v.companions, score: best.score,
      })
    }
  }
  hits.sort((a, b) => b.score - a.score || b.bestDate.localeCompare(a.bestDate))
  return { hits, parsed }
}

function shiftYear(date: string, delta: number) { return `${+date.slice(0, 4) + delta}${date.slice(4)}` }
