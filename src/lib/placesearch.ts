import { haversineM } from './osm'
import { norm, termMatch } from './search'
import type { Place, PlaceCandidate, Visit } from './types'

/** How well `query` matches a place name: 0 = exact, 1 = starts with, 2 = a word starts with it, 3 = contains / close spelling, 9 = no match. */
export function nameTier(query: string, name: string): number {
  const q = norm(query), n = norm(name)
  if (!q || !n) return 9
  if (n === q) return 0
  if (n.startsWith(q)) return 1
  const words = n.split(' ')
  const qWords = q.split(' ')
  if (words.some((w) => w.startsWith(q)) || n.includes(' ' + q)) return 2
  if (n.includes(q)) return 3
  // every query word matches some name word (prefix or close spelling)
  if (qWords.every((t) => termMatch(t, words, n) >= 0.5)) return 3
  return 9
}

/** Sort remote candidates: better name match first, then nearest. Drops non-matches unless nothing matches. */
export function rankCandidates(query: string, cands: PlaceCandidate[]): PlaceCandidate[] {
  const scored = cands.map((c) => ({ c, tier: nameTier(query, c.name) }))
  const good = scored.filter((x) => x.tier < 9)
  const use = good.length ? good : scored
  return use.sort((a, b) => a.tier - b.tier || (a.c.distanceM ?? 1e9) - (b.c.distanceM ?? 1e9)).map((x) => x.c)
}

export function dedupeCandidates(cands: PlaceCandidate[]): PlaceCandidate[] {
  const out: PlaceCandidate[] = []
  for (const c of cands) {
    const dup = out.find((o) => (c.osmId && o.osmId === c.osmId) || (c.fsqId && o.fsqId === c.fsqId) || (norm(o.name) === norm(c.name) && haversineM(o.lat, o.lng, c.lat, c.lng) < 150))
    if (!dup) out.push(c)
    else if (!dup.tags?.length && c.tags?.length) dup.tags = c.tags
  }
  return out
}

/** Places already saved in the app that match the typed text (instant, offline). */
export function searchSaved(query: string, places: Place[], visits: Visit[], center?: { lat: number; lng: number }, limit = 8): PlaceCandidate[] {
  const stats = new Map<string, { n: number; last: string }>()
  for (const v of visits) {
    const s = stats.get(v.placeId)
    if (!s) stats.set(v.placeId, { n: 1, last: v.visitedAt })
    else { s.n++; if (v.visitedAt > s.last) s.last = v.visitedAt }
  }
  const out: { c: PlaceCandidate; tier: number }[] = []
  for (const p of places) {
    const tier = nameTier(query, p.name)
    if (tier >= 9) continue
    const st = stats.get(p.id)
    const located = !(p.lat === 0 && p.lng === 0)
    out.push({
      tier,
      c: {
        name: p.name, lat: p.lat, lng: p.lng, address: p.address, city: p.city, country: p.country, category: p.category, tags: p.tags,
        osmId: p.externalIds.osm,
        distanceM: center && located ? Math.round(haversineM(center.lat, center.lng, p.lat, p.lng)) : undefined,
        saved: { placeId: p.id, visits: st?.n ?? 0, last: st?.last ?? p.createdAt },
      },
    })
  }
  return out.sort((a, b) => a.tier - b.tier || (a.c.distanceM ?? 1e9) - (b.c.distanceM ?? 1e9) || b.c.saved!.visits - a.c.saved!.visits)
    .slice(0, limit).map((x) => x.c)
}

export interface CityCenter { city: string; lat: number; lng: number; visits: number; last: string }

/** Cities you've been to, most recently visited first, each with an approximate center. For "search near…". */
export function cityCenters(places: Place[], visits: Visit[], limit = 8): CityCenter[] {
  const byPlace = new Map<string, Visit[]>()
  for (const v of visits) byPlace.set(v.placeId, [...(byPlace.get(v.placeId) ?? []), v])
  const groups = new Map<string, { lats: number[]; lngs: number[]; visits: number; last: string; label: string }>()
  for (const p of places) {
    if (!p.city || (p.lat === 0 && p.lng === 0)) continue
    const key = norm(p.city)
    const g = groups.get(key) ?? { lats: [], lngs: [], visits: 0, last: '', label: p.city }
    g.lats.push(p.lat); g.lngs.push(p.lng)
    for (const v of byPlace.get(p.id) ?? []) { g.visits++; if (v.visitedAt > g.last) g.last = v.visitedAt }
    groups.set(key, g)
  }
  const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)] }
  return [...groups.values()]
    .map((g) => ({ city: g.label, lat: med(g.lats), lng: med(g.lngs), visits: g.visits, last: g.last }))
    .sort((a, b) => b.last.localeCompare(a.last))
    .slice(0, limit)
}
